package mcptransport

import "encoding/json"

var listProductsSchema = json.RawMessage(`{"type":"object","properties":{"include_archived":{"type":"boolean"}},"additionalProperties":false}`)

var productIDSchema = json.RawMessage(`{"type":"object","properties":{"product_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1}},"additionalProperties":false}`)

var createProductSchema = json.RawMessage(`{"type":"object","properties":{"name":{"type":"string"},"default_unit_code":{"type":["string","null"]}},"required":["name"],"additionalProperties":false}`)

var updateProductSchema = json.RawMessage(`{"type":"object","properties":{"product_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1},"name":{"type":"string"},"default_unit_code":{"type":["string","null"]}},"additionalProperties":false}`)

var recipeIDSchema = json.RawMessage(`{"type":"object","properties":{"recipe_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1}},"additionalProperties":false}`)

var recipeIngredientSchema = `{"type":"object","properties":{"product_id":{"type":"integer","minimum":1},"quantity_value":{"type":["number","null"],"minimum":0},"quantity":{"type":["number","null"],"minimum":0},"unit_code":{"type":["string","null"]},"unit":{"type":["string","null"]},"optional":{"type":"boolean"},"note":{"type":["string","null"]}},"required":["product_id"],"additionalProperties":false}`

var recipeStepSchema = `{"type":"object","properties":{"instruction":{"type":"string"}},"required":["instruction"],"additionalProperties":false}`

var createRecipeSchema = json.RawMessage(`{"type":"object","properties":{"name":{"type":"string"},"description":{"type":["string","null"]},"servings":{"type":"number","exclusiveMinimum":0},"ingredients":{"type":"array","items":` + recipeIngredientSchema + `},"steps":{"type":"array","items":` + recipeStepSchema + `}},"required":["name","servings"],"additionalProperties":false}`)

var updateRecipeSchema = json.RawMessage(`{"type":"object","properties":{"recipe_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1},"name":{"type":"string"},"description":{"type":["string","null"]},"servings":{"type":"number","exclusiveMinimum":0},"ingredients":{"type":["array","null"],"items":` + recipeIngredientSchema + `},"steps":{"type":["array","null"],"items":` + recipeStepSchema + `}},"additionalProperties":false}`)

var reviewRecipeSchema = json.RawMessage(`{"type":"object","properties":{"recipe_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1},"rating":{"type":"integer","minimum":1,"maximum":5},"comment":{"type":["string","null"]}},"required":["rating"],"additionalProperties":false}`)

type listProductsInput struct {
	IncludeArchived bool `json:"include_archived"`
}

type productIDInput struct {
	ProductID int64 `json:"product_id"`
	ID        int64 `json:"id"`
}

func (input productIDInput) id() int64 {
	if input.ProductID != 0 {
		return input.ProductID
	}
	return input.ID
}

type createProductInput struct {
	Name            string  `json:"name"`
	DefaultUnitCode *string `json:"default_unit_code"`
}

type updateProductInput struct {
	productIDInput
	Name            *string         `json:"name"`
	DefaultUnitCode json.RawMessage `json:"default_unit_code"`
}

type recipeIDInput struct {
	RecipeID int64 `json:"recipe_id"`
	ID       int64 `json:"id"`
}

func (input recipeIDInput) id() int64 {
	if input.RecipeID != 0 {
		return input.RecipeID
	}
	return input.ID
}

type recipeIngredientInput struct {
	ProductID     int64    `json:"product_id"`
	QuantityValue *float64 `json:"quantity_value"`
	Quantity      *float64 `json:"quantity"`
	UnitCode      *string  `json:"unit_code"`
	Unit          *string  `json:"unit"`
	Optional      bool     `json:"optional"`
	Note          *string  `json:"note"`
}

type recipeStepInput struct {
	Instruction string `json:"instruction"`
}

type createRecipeInput struct {
	Name        string                  `json:"name"`
	Description *string                 `json:"description"`
	Servings    float64                 `json:"servings"`
	Ingredients []recipeIngredientInput `json:"ingredients"`
	Steps       []recipeStepInput       `json:"steps"`
}

type updateRecipeInput struct {
	recipeIDInput
	Name        *string         `json:"name"`
	Description json.RawMessage `json:"description"`
	Servings    *float64        `json:"servings"`
	Ingredients json.RawMessage `json:"ingredients"`
	Steps       json.RawMessage `json:"steps"`
}

type reviewRecipeInput struct {
	recipeIDInput
	Rating  int     `json:"rating"`
	Comment *string `json:"comment"`
}

func valueOrEmpty(value *string) string {
	if value == nil {
		return ""
	}
	return *value
}

func requestedMCPUnitCode(raw json.RawMessage, fallback string) (string, error) {
	if len(raw) == 0 {
		return fallback, nil
	}
	if string(raw) == "null" {
		return "", nil
	}
	var code string
	if err := json.Unmarshal(raw, &code); err != nil {
		return "", err
	}
	return code, nil
}
