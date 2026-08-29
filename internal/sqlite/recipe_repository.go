package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"famplan/internal/recipe"
)

type RecipeRepository struct {
	db *sql.DB
}

func NewRecipeRepository(db *sql.DB) *RecipeRepository {
	return &RecipeRepository{db: db}
}

func (r *RecipeRepository) ListRecipes(ctx context.Context, householdID int64) ([]recipe.Recipe, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id
		FROM recipes
		WHERE household_id = ?
		ORDER BY LOWER(name), id`, householdID)
	if err != nil {
		return nil, fmt.Errorf("query recipe ids: %w", err)
	}
	ids, err := collectRows(rows, "recipe id", func(rows *sql.Rows) (int64, error) {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return 0, err
		}
		return id, nil
	})
	if err != nil {
		return nil, err
	}
	items := make([]recipe.Recipe, 0, len(ids))
	for _, id := range ids {
		item, err := r.FindRecipe(ctx, householdID, id)
		if err != nil {
			return nil, fmt.Errorf("load listed recipe: %w", err)
		}
		items = append(items, item)
	}
	return items, nil
}

func (r *RecipeRepository) FindRecipe(ctx context.Context, householdID, recipeID int64) (recipe.Recipe, error) {
	item, err := r.findRecipe(ctx, `
		SELECT id, household_id, name, description, servings, created_by_member_id, created_at, updated_at
		FROM recipes
		WHERE household_id = ? AND id = ?`, householdID, recipeID)
	if err != nil {
		return recipe.Recipe{}, err
	}

	item.Ingredients, err = r.listIngredients(ctx, recipeID)
	if err != nil {
		return recipe.Recipe{}, err
	}
	item.Steps, err = r.listSteps(ctx, recipeID)
	if err != nil {
		return recipe.Recipe{}, err
	}
	item.Reviews, err = r.listReviews(ctx, recipeID)
	if err != nil {
		return recipe.Recipe{}, err
	}
	return item, nil
}

func (r *RecipeRepository) CreateRecipe(ctx context.Context, householdID, memberID int64, input recipe.Input, now time.Time) (recipe.Recipe, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("begin recipe create: %w", err)
	}
	if err := r.validateRecipeReferences(ctx, tx, householdID, input.Ingredients); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, err)
	}
	var createdBy any
	if memberID > 0 {
		var memberExists int
		if err := tx.QueryRowContext(ctx, `
			SELECT COUNT(*) FROM household_members WHERE household_id = ? AND id = ?`, householdID, memberID).Scan(&memberExists); err != nil {
			return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("check recipe creator: %w", err))
		}
		if memberExists == 0 {
			return recipe.Recipe{}, rollbackWithError(tx, recipe.ErrInvalidHousehold)
		}
		createdBy = memberID
	}
	result, err := tx.ExecContext(ctx, `
		INSERT INTO recipes (household_id, name, description, servings, created_by_member_id, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, householdID, input.Name, input.Description, input.Servings, createdBy, timestampValue(now), timestampValue(now))
	if err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("insert recipe: %w", err))
	}
	recipeID, err := result.LastInsertId()
	if err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("read created recipe id: %w", err))
	}
	if err := insertRecipeChildren(ctx, tx, recipeID, input); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, err)
	}
	if err := tx.Commit(); err != nil {
		return recipe.Recipe{}, fmt.Errorf("commit recipe create: %w", err)
	}
	return r.FindRecipe(ctx, householdID, recipeID)
}

func (r *RecipeRepository) UpdateRecipe(ctx context.Context, householdID, recipeID int64, input recipe.Input, now time.Time) (recipe.Recipe, error) {
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("begin recipe update: %w", err)
	}
	if _, err := findRecipeInTx(ctx, tx, householdID, recipeID); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, err)
	}
	if err := r.validateRecipeReferences(ctx, tx, householdID, input.Ingredients); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, err)
	}
	if _, err := tx.ExecContext(ctx, `
		UPDATE recipes
		SET name = ?, description = ?, servings = ?, updated_at = ?
		WHERE household_id = ? AND id = ?`, input.Name, input.Description, input.Servings, timestampValue(now), householdID, recipeID); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("update recipe row: %w", err))
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM recipe_ingredients WHERE recipe_id = ?", recipeID); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("replace recipe ingredients: %w", err))
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM recipe_steps WHERE recipe_id = ?", recipeID); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, fmt.Errorf("replace recipe steps: %w", err))
	}
	if err := insertRecipeChildren(ctx, tx, recipeID, input); err != nil {
		return recipe.Recipe{}, rollbackWithError(tx, err)
	}
	if err := tx.Commit(); err != nil {
		return recipe.Recipe{}, fmt.Errorf("commit recipe update: %w", err)
	}
	return r.FindRecipe(ctx, householdID, recipeID)
}

func (r *RecipeRepository) DeleteRecipe(ctx context.Context, householdID, recipeID int64) error {
	result, err := r.db.ExecContext(ctx, "DELETE FROM recipes WHERE household_id = ? AND id = ?", householdID, recipeID)
	if err != nil {
		return fmt.Errorf("delete recipe row: %w", err)
	}
	if affected, err := result.RowsAffected(); err != nil {
		return fmt.Errorf("check deleted recipe: %w", err)
	} else if affected == 0 {
		return recipe.ErrNotFound
	}
	return nil
}

func (r *RecipeRepository) UpsertReview(ctx context.Context, householdID, memberID, recipeID int64, input recipe.ReviewInput, now time.Time) (recipe.Review, error) {
	// The membership and recipe checks are deliberately part of the same
	// transaction as the upsert, so a member can never write into another
	// household through a guessed ID.
	tx, err := r.db.BeginTx(ctx, nil)
	if err != nil {
		return recipe.Review{}, fmt.Errorf("begin review save: %w", err)
	}
	var allowed int
	if err := tx.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM recipes r
		JOIN household_members hm ON hm.household_id = r.household_id AND hm.id = ?
		WHERE r.household_id = ? AND r.id = ?`, memberID, householdID, recipeID).Scan(&allowed); err != nil {
		return recipe.Review{}, rollbackWithError(tx, fmt.Errorf("check review membership: %w", err))
	}
	if allowed == 0 {
		return recipe.Review{}, rollbackWithError(tx, recipe.ErrNotFound)
	}
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO recipe_reviews (recipe_id, member_id, rating, comment, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT (recipe_id, member_id) DO UPDATE SET
			rating = excluded.rating,
			comment = excluded.comment,
			updated_at = excluded.updated_at`, recipeID, memberID, input.Rating, input.Comment, timestampValue(now), timestampValue(now)); err != nil {
		return recipe.Review{}, rollbackWithError(tx, fmt.Errorf("upsert review row: %w", err))
	}
	if err := tx.Commit(); err != nil {
		return recipe.Review{}, fmt.Errorf("commit review save: %w", err)
	}
	return r.findReview(ctx, recipeID, memberID)
}

func (r *RecipeRepository) DeleteReview(ctx context.Context, householdID, memberID, recipeID int64) error {
	result, err := r.db.ExecContext(ctx, `
		DELETE FROM recipe_reviews
		WHERE recipe_id = ? AND member_id = ?
		  AND EXISTS (
			SELECT 1 FROM recipes r
			JOIN household_members hm ON hm.household_id = r.household_id AND hm.id = ?
			WHERE r.id = ? AND r.household_id = ?
		  )`, recipeID, memberID, memberID, recipeID, householdID)
	if err != nil {
		return fmt.Errorf("delete review row: %w", err)
	}
	if affected, err := result.RowsAffected(); err != nil {
		return fmt.Errorf("check deleted review: %w", err)
	} else if affected == 0 {
		return recipe.ErrReviewNotFound
	}
	return nil
}

func (r *RecipeRepository) findRecipe(ctx context.Context, query string, args ...any) (recipe.Recipe, error) {
	row := r.db.QueryRowContext(ctx, query, args...)
	item, err := scanRecipeRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return recipe.Recipe{}, recipe.ErrNotFound
	}
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("query recipe: %w", err)
	}
	return item, nil
}

func findRecipeInTx(ctx context.Context, tx *sql.Tx, householdID, recipeID int64) (recipe.Recipe, error) {
	row := tx.QueryRowContext(ctx, `
		SELECT id, household_id, name, description, servings, created_by_member_id, created_at, updated_at
		FROM recipes WHERE household_id = ? AND id = ?`, householdID, recipeID)
	item, err := scanRecipeRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return recipe.Recipe{}, recipe.ErrNotFound
	}
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("query recipe for update: %w", err)
	}
	return item, nil
}

func (r *RecipeRepository) listIngredients(ctx context.Context, recipeID int64) ([]recipe.Ingredient, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT ri.id, ri.recipe_id, ri.product_id, p.name, ri.position,
		       ri.quantity_value, ri.unit_code, ri.optional, ri.note
		FROM recipe_ingredients ri
		JOIN products p ON p.id = ri.product_id
		WHERE ri.recipe_id = ?
		ORDER BY ri.position`, recipeID)
	if err != nil {
		return nil, fmt.Errorf("query recipe ingredients: %w", err)
	}
	items, err := collectRows(rows, "recipe ingredient", scanRecipeIngredient)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []recipe.Ingredient{}
	}
	return items, nil
}

func (r *RecipeRepository) listSteps(ctx context.Context, recipeID int64) ([]recipe.Step, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT id, recipe_id, position, instruction
		FROM recipe_steps
		WHERE recipe_id = ?
		ORDER BY position`, recipeID)
	if err != nil {
		return nil, fmt.Errorf("query recipe steps: %w", err)
	}
	items, err := collectRows(rows, "recipe step", func(rows *sql.Rows) (recipe.Step, error) {
		var item recipe.Step
		if err := rows.Scan(&item.ID, &item.RecipeID, &item.Position, &item.Instruction); err != nil {
			return recipe.Step{}, err
		}
		return item, nil
	})
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []recipe.Step{}
	}
	return items, nil
}

func (r *RecipeRepository) listReviews(ctx context.Context, recipeID int64) ([]recipe.Review, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT rr.id, rr.recipe_id, rr.member_id, u.display_name, rr.rating,
		       rr.comment, rr.created_at, rr.updated_at
		FROM recipe_reviews rr
		JOIN household_members hm ON hm.id = rr.member_id
		JOIN users u ON u.id = hm.user_id
		WHERE rr.recipe_id = ?
		ORDER BY rr.id`, recipeID)
	if err != nil {
		return nil, fmt.Errorf("query recipe reviews: %w", err)
	}
	items, err := collectRows(rows, "recipe review", scanRecipeReview)
	if err != nil {
		return nil, err
	}
	if items == nil {
		items = []recipe.Review{}
	}
	return items, nil
}

func (r *RecipeRepository) findReview(ctx context.Context, recipeID, memberID int64) (recipe.Review, error) {
	row := r.db.QueryRowContext(ctx, `
		SELECT rr.id, rr.recipe_id, rr.member_id, u.display_name, rr.rating,
		       rr.comment, rr.created_at, rr.updated_at
		FROM recipe_reviews rr
		JOIN household_members hm ON hm.id = rr.member_id
		JOIN users u ON u.id = hm.user_id
		WHERE rr.recipe_id = ? AND rr.member_id = ?`, recipeID, memberID)
	item, err := scanReview(row)
	if errors.Is(err, sql.ErrNoRows) {
		return recipe.Review{}, recipe.ErrReviewNotFound
	}
	if err != nil {
		return recipe.Review{}, fmt.Errorf("query saved review: %w", err)
	}
	return item, nil
}

func insertRecipeChildren(ctx context.Context, tx *sql.Tx, recipeID int64, input recipe.Input) error {
	for position, ingredient := range input.Ingredients {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO recipe_ingredients
				(recipe_id, product_id, position, quantity_value, unit_code, optional, note)
			VALUES (?, ?, ?, ?, ?, ?, ?)`, recipeID, ingredient.ProductID, position, ingredient.QuantityValue,
			ingredient.UnitCode, boolValue(ingredient.Optional), ingredient.Note); err != nil {
			return fmt.Errorf("insert recipe ingredient: %w", err)
		}
	}
	for position, step := range input.Steps {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO recipe_steps (recipe_id, position, instruction)
			VALUES (?, ?, ?)`, recipeID, position, step.Instruction); err != nil {
			return fmt.Errorf("insert recipe step: %w", err)
		}
	}
	return nil
}

func (r *RecipeRepository) validateRecipeReferences(ctx context.Context, tx *sql.Tx, householdID int64, ingredients []recipe.IngredientInput) error {
	for _, ingredient := range ingredients {
		var exists int
		if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM products WHERE household_id = ? AND id = ?", householdID, ingredient.ProductID).Scan(&exists); err != nil {
			return fmt.Errorf("check ingredient product: %w", err)
		}
		if exists == 0 {
			return recipe.ErrInvalidProduct
		}
		if ingredient.UnitCode != nil {
			if err := tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM units WHERE code = ?", *ingredient.UnitCode).Scan(&exists); err != nil {
				return fmt.Errorf("check ingredient unit: %w", err)
			}
			if exists == 0 {
				return recipe.ErrInvalidUnit
			}
		}
	}
	return nil
}

func boolValue(value bool) int {
	if value {
		return 1
	}
	return 0
}

func scanRecipeRow(row rowScanner) (recipe.Recipe, error) {
	var item recipe.Recipe
	var description sql.NullString
	var createdBy sql.NullInt64
	var createdAt, updatedAt string
	if err := row.Scan(&item.ID, &item.HouseholdID, &item.Name, &description, &item.Servings, &createdBy, &createdAt, &updatedAt); err != nil {
		return recipe.Recipe{}, err
	}
	if description.Valid {
		item.Description = &description.String
	}
	if createdBy.Valid {
		item.CreatedByMemberID = &createdBy.Int64
	}
	var err error
	item.CreatedAt, err = parseTimestamp(createdAt)
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("parse recipe created_at: %w", err)
	}
	item.UpdatedAt, err = parseTimestamp(updatedAt)
	if err != nil {
		return recipe.Recipe{}, fmt.Errorf("parse recipe updated_at: %w", err)
	}
	return item, nil
}

func scanIngredient(rows rowScanner) (recipe.Ingredient, error) {
	var item recipe.Ingredient
	var quantity sql.NullFloat64
	var unitCode, note sql.NullString
	var optional int
	if err := rows.Scan(&item.ID, &item.RecipeID, &item.ProductID, &item.ProductName, &item.Position, &quantity, &unitCode, &optional, &note); err != nil {
		return recipe.Ingredient{}, err
	}
	if quantity.Valid {
		item.QuantityValue = &quantity.Float64
	}
	if unitCode.Valid {
		item.UnitCode = &unitCode.String
	}
	item.Optional = optional != 0
	if note.Valid {
		item.Note = &note.String
	}
	return item, nil
}

func scanRecipeIngredient(rows *sql.Rows) (recipe.Ingredient, error) {
	return scanIngredient(rows)
}

func scanReview(rows rowScanner) (recipe.Review, error) {
	var item recipe.Review
	var comment, createdAt, updatedAt sql.NullString
	if err := rows.Scan(&item.ID, &item.RecipeID, &item.MemberID, &item.MemberName, &item.Rating, &comment, &createdAt, &updatedAt); err != nil {
		return recipe.Review{}, err
	}
	if comment.Valid {
		item.Comment = &comment.String
	}
	var err error
	item.CreatedAt, err = parseTimestamp(createdAt.String)
	if err != nil {
		return recipe.Review{}, fmt.Errorf("parse review created_at: %w", err)
	}
	item.UpdatedAt, err = parseTimestamp(updatedAt.String)
	if err != nil {
		return recipe.Review{}, fmt.Errorf("parse review updated_at: %w", err)
	}
	return item, nil
}

func scanRecipeReview(rows *sql.Rows) (recipe.Review, error) {
	return scanReview(rows)
}
