package mcptransport

import (
	"encoding/json"
	"time"

	"famplan/internal/product"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

var emptyObjectSchema = json.RawMessage(`{"type":"object","additionalProperties":false}`)

var listProductsSchema = json.RawMessage(`{"type":"object","properties":{"include_archived":{"type":"boolean"}},"additionalProperties":false}`)

var productIDSchema = json.RawMessage(`{"type":"object","properties":{"product_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1}},"additionalProperties":false}`)

var createProductSchema = json.RawMessage(`{"type":"object","properties":{"name":{"type":"string"},"default_unit_code":{"type":["string","null"]}},"required":["name"],"additionalProperties":false}`)

var updateProductSchema = json.RawMessage(`{"type":"object","properties":{"product_id":{"type":"integer","minimum":1},"id":{"type":"integer","minimum":1},"name":{"type":"string"},"default_unit_code":{"type":["string","null"]}},"additionalProperties":false}`)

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

func decodeArguments(request *mcp.CallToolRequest, destination any) error {
	if request == nil || request.Params == nil || len(request.Params.Arguments) == 0 {
		return nil
	}
	return json.Unmarshal(request.Params.Arguments, destination)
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

type mcpUnit struct {
	Code           string  `json:"code"`
	Name           string  `json:"name"`
	Symbol         string  `json:"symbol"`
	Dimension      string  `json:"dimension"`
	BaseMultiplier float64 `json:"base_multiplier"`
}

type mcpProduct struct {
	ID              int64      `json:"id"`
	HouseholdID     int64      `json:"household_id"`
	Name            string     `json:"name"`
	NormalizedName  string     `json:"normalized_name"`
	DefaultUnitCode *string    `json:"default_unit_code"`
	ArchivedAt      *time.Time `json:"archived_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

func mcpProductJSON(item product.Product) mcpProduct {
	return mcpProduct{
		ID: item.ID, HouseholdID: item.HouseholdID, Name: item.Name, NormalizedName: item.NormalizedName,
		DefaultUnitCode: item.DefaultUnitCode, ArchivedAt: item.ArchivedAt,
		CreatedAt: item.CreatedAt, UpdatedAt: item.UpdatedAt,
	}
}
