package sqlite

import (
	"context"
	"errors"
	"testing"
	"time"

	"famplan/internal/product"
	"famplan/internal/recipe"
)

//nolint:gocyclo // This integration test intentionally covers the complete recipe lifecycle.
func TestRecipeServicePersistsOrderedContentsReviewsAndPermanentCascade(t *testing.T) {
	ctx := context.Background()
	db, err := Open(ctx, "file:famplan-recipes-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	if err := Seed(ctx, db); err != nil {
		t.Fatalf("Seed() error = %v", err)
	}

	productService, err := product.NewService(NewProductRepository(db))
	if err != nil {
		t.Fatalf("new product service: %v", err)
	}
	tomatoes, err := productService.Create(ctx, 1, product.ProductInput{Name: "Tomatoes"})
	if err != nil {
		t.Fatalf("create tomatoes: %v", err)
	}
	pasta, err := productService.Create(ctx, 1, product.ProductInput{Name: "Pasta"})
	if err != nil {
		t.Fatalf("create pasta: %v", err)
	}

	now := time.Date(2026, 8, 29, 12, 0, 0, 0, time.UTC)
	service, err := recipe.NewServiceWithClock(NewRecipeRepository(db), func() time.Time { return now })
	if err != nil {
		t.Fatalf("new recipe service: %v", err)
	}
	quantity := 400.0
	unit := "g"
	note := "ripe"
	created, err := service.Create(ctx, 1, 1, recipe.Input{
		Name: "  Tomato  Pasta ", Servings: 4,
		Ingredients: []recipe.IngredientInput{
			{ProductID: tomatoes.ID, QuantityValue: &quantity, UnitCode: &unit, Note: &note},
			{ProductID: pasta.ID, Optional: true},
		},
		Steps: []recipe.StepInput{{Instruction: "Boil the pasta."}, {Instruction: "Toss everything together."}},
	})
	if err != nil {
		t.Fatalf("Create() error = %v", err)
	}
	if created.Name != "Tomato Pasta" || len(created.Ingredients) != 2 || len(created.Steps) != 2 || created.CreatedByMemberID == nil || *created.CreatedByMemberID != 1 {
		t.Fatalf("created recipe = %+v", created)
	}
	if created.Ingredients[0].Position != 0 || created.Ingredients[1].Position != 1 || created.Ingredients[1].QuantityValue != nil || !created.Ingredients[1].Optional {
		t.Fatalf("created ingredients = %+v", created.Ingredients)
	}

	janReview, err := service.Review(ctx, 1, 1, created.ID, recipe.ReviewInput{Rating: 5})
	if err != nil {
		t.Fatalf("Jan Review() error = %v", err)
	}
	if janReview.MemberName != "Jan" {
		t.Fatalf("Jan review = %+v", janReview)
	}
	if _, err := service.Review(ctx, 1, 2, created.ID, recipe.ReviewInput{Rating: 4}); err != nil {
		t.Fatalf("Lena Review() error = %v", err)
	}
	withReviews, err := service.Get(ctx, 1, created.ID)
	if err != nil || len(withReviews.Reviews) != 2 {
		t.Fatalf("Get() with reviews = %+v, error = %v", withReviews, err)
	}

	if _, err := service.Update(ctx, 1, created.ID, recipe.Input{
		Name: "Tomato Pasta Updated", Servings: 2,
		Ingredients: []recipe.IngredientInput{{ProductID: pasta.ID, Optional: true}},
		Steps:       []recipe.StepInput{{Instruction: "Cook."}},
	}); err != nil {
		t.Fatalf("Update() error = %v", err)
	}
	updated, err := service.Get(ctx, 1, created.ID)
	if err != nil || len(updated.Ingredients) != 1 || len(updated.Steps) != 1 || len(updated.Reviews) != 2 {
		t.Fatalf("updated recipe = %+v, error = %v", updated, err)
	}

	if _, err := db.ExecContext(ctx, `
		INSERT INTO meal_plan_items
			(household_id, planned_date, meal_slot, recipe_id, servings, created_by_member_id, created_at, updated_at)
		VALUES (1, '2026-08-30', 'dinner', ?, 2, 1, ?, ?)`, created.ID, timestampValue(now), timestampValue(now)); err != nil {
		t.Fatalf("insert meal plan fixture: %v", err)
	}
	if err := service.Delete(ctx, 1, created.ID); err != nil {
		t.Fatalf("Delete() error = %v", err)
	}
	if _, err := service.Get(ctx, 1, created.ID); !errors.Is(err, recipe.ErrNotFound) {
		t.Fatalf("Get() after Delete() error = %v, want ErrNotFound", err)
	}
	for _, table := range []string{"recipe_ingredients", "recipe_steps", "recipe_reviews", "meal_plan_items"} {
		if count := countRows(t, db, "SELECT COUNT(*) FROM "+table, table+" after recipe delete"); count != 0 {
			t.Fatalf("%s rows after recipe delete = %d, want 0", table, count)
		}
	}
}
