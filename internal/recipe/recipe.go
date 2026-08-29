// Package recipe contains household recipe behavior.
package recipe

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
)

var (
	ErrNotFound          = errors.New("recipe not found")
	ErrInvalidHousehold  = errors.New("household is required")
	ErrInvalidName       = errors.New("recipe name must not be empty")
	ErrInvalidServings   = errors.New("recipe servings must be greater than zero")
	ErrInvalidIngredient = errors.New("ingredient quantity and unit must be provided together")
	ErrInvalidProduct    = errors.New("ingredient product not found")
	ErrInvalidUnit       = errors.New("ingredient unit not found")
	ErrInvalidStep       = errors.New("recipe step must not be empty")
	ErrInvalidRating     = errors.New("recipe rating must be between 1 and 5")
	ErrReviewNotFound    = errors.New("recipe review not found")
)

type Ingredient struct {
	ID            int64    `json:"id"`
	RecipeID      int64    `json:"recipe_id"`
	ProductID     int64    `json:"product_id"`
	ProductName   string   `json:"product_name"`
	Position      int      `json:"position"`
	QuantityValue *float64 `json:"quantity_value"`
	UnitCode      *string  `json:"unit_code"`
	Optional      bool     `json:"optional"`
	Note          *string  `json:"note"`
}

type Step struct {
	ID          int64  `json:"id"`
	RecipeID    int64  `json:"recipe_id"`
	Position    int    `json:"position"`
	Instruction string `json:"instruction"`
}

type Review struct {
	ID         int64     `json:"id"`
	RecipeID   int64     `json:"recipe_id"`
	MemberID   int64     `json:"member_id"`
	MemberName string    `json:"member_name"`
	Rating     int       `json:"rating"`
	Comment    *string   `json:"comment"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type Recipe struct {
	ID                int64        `json:"id"`
	HouseholdID       int64        `json:"household_id"`
	Name              string       `json:"name"`
	Description       *string      `json:"description"`
	Servings          float64      `json:"servings"`
	CreatedByMemberID *int64       `json:"created_by_member_id"`
	Ingredients       []Ingredient `json:"ingredients"`
	Steps             []Step       `json:"steps"`
	Reviews           []Review     `json:"reviews"`
	CreatedAt         time.Time    `json:"created_at"`
	UpdatedAt         time.Time    `json:"updated_at"`
}

type IngredientInput struct {
	ProductID     int64
	QuantityValue *float64
	UnitCode      *string
	Optional      bool
	Note          *string
}

type StepInput struct {
	Instruction string
}

type Input struct {
	Name        string
	Description *string
	Servings    float64
	Ingredients []IngredientInput
	Steps       []StepInput
}

// Patch represents fields supplied by a partial update. Collection flags are
// separate because an omitted collection retains its current contents while
// an explicitly empty collection clears it.
type Patch struct {
	Name           *string
	Description    *string
	DescriptionSet bool
	Servings       *float64
	Ingredients    []IngredientInput
	IngredientsSet bool
	Steps          []StepInput
	StepsSet       bool
}

type ReviewInput struct {
	Rating  int
	Comment *string
}

type Repository interface {
	ListRecipes(context.Context, int64) ([]Recipe, error)
	FindRecipe(context.Context, int64, int64) (Recipe, error)
	CreateRecipe(context.Context, int64, int64, Input, time.Time) (Recipe, error)
	UpdateRecipe(context.Context, int64, int64, Input, time.Time) (Recipe, error)
	DeleteRecipe(context.Context, int64, int64) error
	UpsertReview(context.Context, int64, int64, int64, ReviewInput, time.Time) (Review, error)
	DeleteReview(context.Context, int64, int64, int64) error
}

type Service struct {
	repository Repository
	now        func() time.Time
}

func NewService(repository Repository) (*Service, error) {
	return NewServiceWithClock(repository, time.Now)
}

func NewServiceWithClock(repository Repository, now func() time.Time) (*Service, error) {
	if repository == nil {
		return nil, fmt.Errorf("recipe repository is required")
	}
	if now == nil {
		now = time.Now
	}
	return &Service{repository: repository, now: now}, nil
}

func (s *Service) List(ctx context.Context, householdID int64) ([]Recipe, error) {
	if householdID <= 0 {
		return nil, ErrInvalidHousehold
	}
	items, err := s.repository.ListRecipes(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("list recipes: %w", err)
	}
	if items == nil {
		items = []Recipe{}
	}
	return items, nil
}

func (s *Service) Get(ctx context.Context, householdID, recipeID int64) (Recipe, error) {
	if householdID <= 0 || recipeID <= 0 {
		return Recipe{}, ErrNotFound
	}
	item, err := s.repository.FindRecipe(ctx, householdID, recipeID)
	if err != nil {
		return Recipe{}, fmt.Errorf("find recipe: %w", err)
	}
	return item, nil
}

func (s *Service) Create(ctx context.Context, householdID, memberID int64, input Input) (Recipe, error) {
	if householdID <= 0 {
		return Recipe{}, ErrInvalidHousehold
	}
	input, err := normalizeInput(input)
	if err != nil {
		return Recipe{}, err
	}
	item, err := s.repository.CreateRecipe(ctx, householdID, memberID, input, s.now().UTC())
	if err != nil {
		return Recipe{}, fmt.Errorf("create recipe: %w", err)
	}
	return item, nil
}

func (s *Service) Update(ctx context.Context, householdID, recipeID int64, input Input) (Recipe, error) {
	if householdID <= 0 {
		return Recipe{}, ErrInvalidHousehold
	}
	if recipeID <= 0 {
		return Recipe{}, ErrNotFound
	}
	input, err := normalizeInput(input)
	if err != nil {
		return Recipe{}, err
	}
	item, err := s.repository.UpdateRecipe(ctx, householdID, recipeID, input, s.now().UTC())
	if err != nil {
		return Recipe{}, fmt.Errorf("update recipe: %w", err)
	}
	return item, nil
}

func (s *Service) UpdatePatch(ctx context.Context, householdID, recipeID int64, patch Patch) (Recipe, error) {
	if householdID <= 0 {
		return Recipe{}, ErrInvalidHousehold
	}
	if recipeID <= 0 {
		return Recipe{}, ErrNotFound
	}
	current, err := s.Get(ctx, householdID, recipeID)
	if err != nil {
		return Recipe{}, err
	}
	input := Input{
		Name:        current.Name,
		Description: current.Description,
		Servings:    current.Servings,
		Ingredients: make([]IngredientInput, len(current.Ingredients)),
		Steps:       make([]StepInput, len(current.Steps)),
	}
	for index, ingredient := range current.Ingredients {
		input.Ingredients[index] = IngredientInput{
			ProductID: ingredient.ProductID, QuantityValue: ingredient.QuantityValue,
			UnitCode: ingredient.UnitCode, Optional: ingredient.Optional, Note: ingredient.Note,
		}
	}
	for index, step := range current.Steps {
		input.Steps[index] = StepInput{Instruction: step.Instruction}
	}
	if patch.Name != nil {
		input.Name = *patch.Name
	}
	if patch.DescriptionSet {
		input.Description = patch.Description
	}
	if patch.Servings != nil {
		input.Servings = *patch.Servings
	}
	if patch.IngredientsSet {
		input.Ingredients = patch.Ingredients
	}
	if patch.StepsSet {
		input.Steps = patch.Steps
	}
	return s.Update(ctx, householdID, recipeID, input)
}

func (s *Service) Delete(ctx context.Context, householdID, recipeID int64) error {
	if householdID <= 0 {
		return ErrInvalidHousehold
	}
	if recipeID <= 0 {
		return ErrNotFound
	}
	if err := s.repository.DeleteRecipe(ctx, householdID, recipeID); err != nil {
		return fmt.Errorf("delete recipe: %w", err)
	}
	return nil
}

func (s *Service) Review(ctx context.Context, householdID, memberID, recipeID int64, input ReviewInput) (Review, error) {
	if householdID <= 0 {
		return Review{}, ErrInvalidHousehold
	}
	if memberID <= 0 || recipeID <= 0 {
		return Review{}, ErrNotFound
	}
	if input.Rating < 1 || input.Rating > 5 {
		return Review{}, ErrInvalidRating
	}
	input.Comment = cleanOptional(input.Comment)
	item, err := s.repository.UpsertReview(ctx, householdID, memberID, recipeID, input, s.now().UTC())
	if err != nil {
		return Review{}, fmt.Errorf("save recipe review: %w", err)
	}
	return item, nil
}

func (s *Service) DeleteReview(ctx context.Context, householdID, memberID, recipeID int64) error {
	if householdID <= 0 {
		return ErrInvalidHousehold
	}
	if memberID <= 0 || recipeID <= 0 {
		return ErrReviewNotFound
	}
	if err := s.repository.DeleteReview(ctx, householdID, memberID, recipeID); err != nil {
		return fmt.Errorf("delete recipe review: %w", err)
	}
	return nil
}

func normalizeInput(input Input) (Input, error) {
	input.Name = cleanName(input.Name)
	if input.Name == "" {
		return Input{}, ErrInvalidName
	}
	if input.Servings <= 0 || math.IsNaN(input.Servings) || math.IsInf(input.Servings, 0) {
		return Input{}, ErrInvalidServings
	}
	input.Description = cleanOptional(input.Description)

	ingredients, err := normalizeIngredients(input.Ingredients)
	if err != nil {
		return Input{}, err
	}
	steps, err := normalizeSteps(input.Steps)
	if err != nil {
		return Input{}, err
	}
	input.Ingredients = ingredients
	input.Steps = steps
	return input, nil
}

func normalizeIngredients(items []IngredientInput) ([]IngredientInput, error) {
	for index := range items {
		if err := normalizeIngredient(&items[index]); err != nil {
			return nil, err
		}
	}
	return items, nil
}

func normalizeIngredient(ingredient *IngredientInput) error {
	if ingredient.ProductID <= 0 {
		return ErrInvalidProduct
	}
	if ingredient.QuantityValue == nil && ingredient.UnitCode == nil {
		ingredient.Note = cleanOptional(ingredient.Note)
		return nil
	}
	if ingredient.QuantityValue == nil || ingredient.UnitCode == nil || strings.TrimSpace(*ingredient.UnitCode) == "" {
		return ErrInvalidIngredient
	}
	if *ingredient.QuantityValue < 0 || math.IsNaN(*ingredient.QuantityValue) || math.IsInf(*ingredient.QuantityValue, 0) {
		return ErrInvalidIngredient
	}
	unitCode := strings.ToLower(strings.TrimSpace(*ingredient.UnitCode))
	ingredient.UnitCode = &unitCode
	ingredient.Note = cleanOptional(ingredient.Note)
	return nil
}

func normalizeSteps(steps []StepInput) ([]StepInput, error) {
	for index := range steps {
		steps[index].Instruction = strings.TrimSpace(steps[index].Instruction)
		if steps[index].Instruction == "" {
			return nil, ErrInvalidStep
		}
	}
	return steps, nil
}

func cleanName(value string) string {
	return strings.Join(strings.Fields(value), " ")
}

func cleanOptional(value *string) *string {
	if value == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*value)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}
