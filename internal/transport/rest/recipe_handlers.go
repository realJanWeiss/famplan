package rest

import (
	"encoding/json"
	"errors"
	"net/http"
	"strconv"

	"famplan/internal/auth"
	"famplan/internal/recipe"
)

type recipeRequest struct {
	Name        *string         `json:"name"`
	Description json.RawMessage `json:"description"`
	Servings    *float64        `json:"servings"`
	Ingredients json.RawMessage `json:"ingredients"`
	Steps       json.RawMessage `json:"steps"`
}

type recipeIngredientRequest struct {
	ProductID     int64           `json:"product_id"`
	QuantityValue *float64        `json:"quantity_value"`
	Quantity      *float64        `json:"quantity"`
	UnitCode      json.RawMessage `json:"unit_code"`
	Unit          json.RawMessage `json:"unit"`
	Optional      bool            `json:"optional"`
	Note          json.RawMessage `json:"note"`
}

type recipeStepRequest struct {
	Instruction string `json:"instruction"`
}

func (s *recipeStepRequest) UnmarshalJSON(data []byte) error {
	if len(data) > 0 && data[0] == '"' {
		return json.Unmarshal(data, &s.Instruction)
	}
	type step recipeStepRequest
	var value step
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	s.Instruction = value.Instruction
	return nil
}

type recipeReviewRequest struct {
	Rating  *int            `json:"rating"`
	Comment json.RawMessage `json:"comment"`
}

func ensureRecipeService(w http.ResponseWriter, service *recipe.Service) bool {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "recipe service unavailable"})
		return false
	}
	return true
}

func serveRecipeList(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	items, err := service.List(r.Context(), identity.HouseholdID)
	if err != nil {
		writeRecipeError(w, err, "load recipes failed")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"recipes": items})
}

func serveRecipeCreate(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	var request recipeRequest
	if err := decodeJSON(w, r, &request); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	input, err := parseRecipeInput(request, true)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	item, err := service.Create(r.Context(), identity.HouseholdID, identity.MemberID, input)
	if err != nil {
		writeRecipeError(w, err, "create recipe failed")
		return
	}
	writeJSON(w, http.StatusCreated, item)
}

func serveRecipeGet(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	recipeID, ok := parseRecipeID(w, r)
	if !ok {
		return
	}
	item, err := service.Get(r.Context(), identity.HouseholdID, recipeID)
	if err != nil {
		writeRecipeError(w, err, "load recipe failed")
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func serveRecipeUpdate(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	recipeID, ok := parseRecipeID(w, r)
	if !ok {
		return
	}
	var request recipeRequest
	if err := decodeJSON(w, r, &request); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	patch, err := parseRecipePatch(request)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}
	if request.Name == nil && len(request.Description) == 0 && request.Servings == nil && len(request.Ingredients) == 0 && len(request.Steps) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "at least one recipe field is required"})
		return
	}
	item, err := service.UpdatePatch(r.Context(), identity.HouseholdID, recipeID, patch)
	if err != nil {
		writeRecipeError(w, err, "update recipe failed")
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func serveRecipeDelete(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	recipeID, ok := parseRecipeID(w, r)
	if !ok {
		return
	}
	if err := service.Delete(r.Context(), identity.HouseholdID, recipeID); err != nil {
		writeRecipeError(w, err, "delete recipe failed")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func serveRecipeReview(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	recipeID, ok := parseRecipeID(w, r)
	if !ok {
		return
	}
	var request recipeReviewRequest
	if err := decodeJSON(w, r, &request); err != nil || request.Rating == nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "rating is required"})
		return
	}
	comment, err := requestedOptionalString(request.Comment)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "comment must be a string or null"})
		return
	}
	item, err := service.Review(r.Context(), identity.HouseholdID, identity.MemberID, recipeID, recipe.ReviewInput{
		Rating: *request.Rating, Comment: comment,
	})
	if err != nil {
		writeRecipeError(w, err, "save recipe review failed")
		return
	}
	writeJSON(w, http.StatusOK, item)
}

func serveRecipeReviewDelete(w http.ResponseWriter, r *http.Request, service *recipe.Service, identity auth.Identity) {
	if !ensureRecipeService(w, service) {
		return
	}
	recipeID, ok := parseRecipeID(w, r)
	if !ok {
		return
	}
	if err := service.DeleteReview(r.Context(), identity.HouseholdID, identity.MemberID, recipeID); err != nil {
		writeRecipeError(w, err, "delete recipe review failed")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func parseRecipeID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	recipeID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || recipeID <= 0 {
		http.NotFound(w, r)
		return 0, false
	}
	return recipeID, true
}

func parseRecipeInput(request recipeRequest, requireCore bool) (recipe.Input, error) {
	if requireCore && request.Name == nil {
		return recipe.Input{}, errors.New("name is required")
	}
	if requireCore && request.Servings == nil {
		return recipe.Input{}, errors.New("servings is required")
	}
	description, err := requestedOptionalString(request.Description)
	if err != nil {
		return recipe.Input{}, errors.New("description must be a string or null")
	}
	ingredients, _, err := parseRecipeIngredients(request.Ingredients)
	if err != nil {
		return recipe.Input{}, err
	}
	steps, _, err := parseRecipeSteps(request.Steps)
	if err != nil {
		return recipe.Input{}, err
	}
	var name string
	if request.Name != nil {
		name = *request.Name
	}
	var servings float64
	if request.Servings != nil {
		servings = *request.Servings
	}
	return recipe.Input{Name: name, Description: description, Servings: servings, Ingredients: ingredients, Steps: steps}, nil
}

func parseRecipePatch(request recipeRequest) (recipe.Patch, error) {
	description, err := requestedOptionalString(request.Description)
	if err != nil {
		return recipe.Patch{}, errors.New("description must be a string or null")
	}
	ingredients, ingredientsSet, err := parseRecipeIngredients(request.Ingredients)
	if err != nil {
		return recipe.Patch{}, err
	}
	steps, stepsSet, err := parseRecipeSteps(request.Steps)
	if err != nil {
		return recipe.Patch{}, err
	}
	return recipe.Patch{
		Name: request.Name, Description: description, DescriptionSet: len(request.Description) > 0,
		Servings: request.Servings, Ingredients: ingredients, IngredientsSet: ingredientsSet,
		Steps: steps, StepsSet: stepsSet,
	}, nil
}

func parseRecipeIngredients(raw json.RawMessage) ([]recipe.IngredientInput, bool, error) {
	if len(raw) == 0 {
		return nil, false, nil
	}
	if string(raw) == "null" {
		return []recipe.IngredientInput{}, true, nil
	}
	var requests []recipeIngredientRequest
	if err := json.Unmarshal(raw, &requests); err != nil {
		return nil, false, errors.New("ingredients must be an array")
	}
	items := make([]recipe.IngredientInput, 0, len(requests))
	for _, request := range requests {
		if request.QuantityValue != nil && request.Quantity != nil {
			return nil, false, errors.New("ingredient cannot contain both quantity_value and quantity")
		}
		quantity := request.QuantityValue
		if quantity == nil {
			quantity = request.Quantity
		}
		unitRaw := request.UnitCode
		if len(unitRaw) == 0 {
			unitRaw = request.Unit
		}
		unitCode, err := requestedOptionalString(unitRaw)
		if err != nil {
			return nil, false, errors.New("ingredient unit_code must be a string or null")
		}
		note, err := requestedOptionalString(request.Note)
		if err != nil {
			return nil, false, errors.New("ingredient note must be a string or null")
		}
		items = append(items, recipe.IngredientInput{
			ProductID: request.ProductID, QuantityValue: quantity, UnitCode: unitCode,
			Optional: request.Optional, Note: note,
		})
	}
	return items, true, nil
}

func parseRecipeSteps(raw json.RawMessage) ([]recipe.StepInput, bool, error) {
	if len(raw) == 0 {
		return nil, false, nil
	}
	if string(raw) == "null" {
		return []recipe.StepInput{}, true, nil
	}
	var requests []recipeStepRequest
	if err := json.Unmarshal(raw, &requests); err != nil {
		return nil, false, errors.New("steps must be an array")
	}
	items := make([]recipe.StepInput, 0, len(requests))
	for _, request := range requests {
		items = append(items, recipe.StepInput{Instruction: request.Instruction})
	}
	return items, true, nil
}

func requestedOptionalString(raw json.RawMessage) (*string, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil, err
	}
	return &value, nil
}

func writeRecipeError(w http.ResponseWriter, err error, internalMessage string) {
	switch {
	case errors.Is(err, recipe.ErrInvalidHousehold), errors.Is(err, recipe.ErrInvalidName),
		errors.Is(err, recipe.ErrInvalidServings), errors.Is(err, recipe.ErrInvalidIngredient),
		errors.Is(err, recipe.ErrInvalidProduct), errors.Is(err, recipe.ErrInvalidUnit),
		errors.Is(err, recipe.ErrInvalidStep), errors.Is(err, recipe.ErrInvalidRating):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
	case errors.Is(err, recipe.ErrNotFound), errors.Is(err, recipe.ErrReviewNotFound):
		writeJSON(w, http.StatusNotFound, map[string]string{"error": err.Error()})
	default:
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": internalMessage})
	}
}
