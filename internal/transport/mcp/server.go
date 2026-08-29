package mcptransport

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
	mcpauth "github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// NewHandler retains the protocol-only constructor used by the walking
// skeleton. Feature-enabled applications should use NewHandlerWithServices.
func NewHandler() http.Handler {
	return NewHandlerWithServices(nil, nil)
}

func NewHandlerWithServices(authService *auth.Service, householdService *household.Service, productServices ...*product.Service) http.Handler {
	server := mcp.NewServer(&mcp.Implementation{
		Name:    "famplan",
		Version: "0.1.0",
	}, nil)
	var productService *product.Service
	if len(productServices) > 0 {
		productService = productServices[0]
	}
	registerTools(server, householdService, productService)
	protocol := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return server
	}, &mcp.StreamableHTTPOptions{JSONResponse: true})

	if authService == nil {
		return protocol
	}
	verifier := func(ctx context.Context, token string, _ *http.Request) (*mcpauth.TokenInfo, error) {
		identity, err := authService.Authenticate(ctx, token)
		if err != nil {
			return nil, fmt.Errorf("%w: %v", mcpauth.ErrInvalidToken, err)
		}
		return &mcpauth.TokenInfo{
			UserID: strconv.FormatInt(identity.UserID, 10),
			Extra:  map[string]any{"famplan_identity": identity},
		}, nil
	}
	protected := mcpauth.RequireBearerToken(verifier, &mcpauth.RequireBearerTokenOptions{
		AllowMissingExpiration: true,
	})(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		info := mcpauth.TokenInfoFromContext(r.Context())
		identity, ok := info.Extra["famplan_identity"].(auth.Identity)
		if !ok {
			auth.Unauthorized(w)
			return
		}
		protocol.ServeHTTP(w, r.WithContext(auth.WithIdentity(r.Context(), identity)))
	}))
	return protected
}

func registerTools(server *mcp.Server, householdService *household.Service, productService *product.Service) {
	inputSchema := json.RawMessage(`{"type":"object","additionalProperties":false}`)
	registerMeTool(server, inputSchema)
	registerHouseholdTool(server, inputSchema, householdService)
	registerListUnitsTool(server, productService)
	registerListProductsTool(server, productService)
	registerGetProductTool(server, productService)
	registerCreateProductTool(server, productService)
	registerUpdateProductTool(server, productService)
	registerArchiveProductTool(server, productService)
}

func registerMeTool(server *mcp.Server, inputSchema json.RawMessage) {
	server.AddTool(&mcp.Tool{
		Name:        "me",
		Description: "Return the authenticated Famplan user and current household.",
		InputSchema: inputSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok {
			return nil, &authenticationError{}
		}
		return jsonToolResult(map[string]any{
			"user":       map[string]any{"id": identity.UserID, "username": identity.Username, "display_name": identity.DisplayName},
			"household":  map[string]any{"id": identity.HouseholdID, "name": identity.HouseholdName, "timezone": identity.HouseholdTimezone},
			"membership": map[string]any{"id": identity.MemberID, "role": identity.Role},
		})
	})
}

func registerHouseholdTool(server *mcp.Server, inputSchema json.RawMessage, householdService *household.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "household",
		Description: "Return the authenticated household and its members.",
		InputSchema: inputSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || householdService == nil {
			return nil, &authenticationError{}
		}
		result, err := householdService.Get(ctx, identity.HouseholdID)
		if err != nil {
			return nil, err
		}
		members, err := householdService.Members(ctx, identity.HouseholdID)
		if err != nil {
			return nil, err
		}
		return jsonToolResult(map[string]any{
			"household": result,
			"members":   members,
		})
	})
}

func registerListUnitsTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "list_units",
		Description: "List the seeded units available for products, recipes, inventory, and shopping.",
		InputSchema: emptyObjectSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		if _, ok := auth.IdentityFromContext(ctx); !ok || productService == nil {
			return nil, &authenticationError{}
		}
		units, err := productService.Units(ctx)
		if err != nil {
			return productToolError(err)
		}
		response := make([]mcpUnit, 0, len(units))
		for _, unit := range units {
			response = append(response, mcpUnit{
				Code: unit.Code, Name: unit.Name, Symbol: unit.Symbol, Dimension: unit.Dimension,
				BaseMultiplier: unit.BaseMultiplier,
			})
		}
		return jsonToolResult(map[string]any{"units": response})
	})
}

func registerListProductsTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "list_products",
		Description: "List products in the authenticated household. Archived products are hidden unless requested.",
		InputSchema: listProductsSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input listProductsInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		products, err := productService.List(ctx, identity.HouseholdID, input.IncludeArchived)
		if err != nil {
			return productToolError(err)
		}
		response := make([]mcpProduct, 0, len(products))
		for _, item := range products {
			response = append(response, mcpProductJSON(item))
		}
		return jsonToolResult(map[string]any{"products": response})
	})
}

func registerGetProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "get_product",
		Description: "Get one product from the authenticated household by ID.",
		InputSchema: productIDSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input productIDInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Get(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerCreateProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "create_product",
		Description: "Create a household product with an optional seeded default unit.",
		InputSchema: createProductSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input createProductInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Create(ctx, identity.HouseholdID, product.ProductInput{
			Name: input.Name, DefaultUnitCode: valueOrEmpty(input.DefaultUnitCode),
		})
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerUpdateProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "update_product",
		Description: "Update a household product's name or default unit.",
		InputSchema: updateProductSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input updateProductInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		current, err := productService.Get(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		name := current.Name
		if input.Name != nil {
			name = *input.Name
		}
		defaultUnitCode := ""
		if current.DefaultUnitCode != nil {
			defaultUnitCode = *current.DefaultUnitCode
		}
		defaultUnitCode, err = requestedMCPUnitCode(input.DefaultUnitCode, defaultUnitCode)
		if err != nil {
			return productToolError(err)
		}
		item, err := productService.Update(ctx, identity.HouseholdID, input.id(), product.ProductInput{
			Name: name, DefaultUnitCode: defaultUnitCode,
		})
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerArchiveProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "archive_product",
		Description: "Archive a household product so it is hidden from the active product list.",
		InputSchema: productIDSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input productIDInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Archive(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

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

type authenticationError struct{}

func (*authenticationError) Error() string { return "authentication required" }

func jsonToolResult(value any) (*mcp.CallToolResult, error) {
	contents, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(contents)}}}, nil
}

func productToolError(err error) (*mcp.CallToolResult, error) {
	var result mcp.CallToolResult
	result.SetError(err)
	return &result, nil
}
