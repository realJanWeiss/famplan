package mcptransport

import (
	"context"
	"fmt"
	"net/http"
	"strconv"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
	"famplan/internal/recipe"
	mcpauth "github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// NewHandler retains the protocol-only constructor used by the walking
// skeleton. Feature-enabled applications should use NewHandlerWithServices.
func NewHandler() http.Handler {
	return NewHandlerWithServices(nil, nil)
}

func NewHandlerWithServices(authService *auth.Service, householdService *household.Service, productServices ...*product.Service) http.Handler {
	var productService *product.Service
	if len(productServices) > 0 {
		productService = productServices[0]
	}
	return newHandlerWithServices(authService, householdService, productService, nil)
}

// NewHandlerWithAllServices is the feature-enabled constructor. The older
// NewHandlerWithServices signature remains available for callers that only
// wire the walking-skeleton/product features.
func NewHandlerWithAllServices(authService *auth.Service, householdService *household.Service, productService *product.Service, recipeService *recipe.Service) http.Handler {
	return newHandlerWithServices(authService, householdService, productService, recipeService)
}

func newHandlerWithServices(authService *auth.Service, householdService *household.Service, productService *product.Service, recipeService *recipe.Service) http.Handler {
	server := mcp.NewServer(&mcp.Implementation{
		Name:    "famplan",
		Version: "0.1.0",
	}, nil)
	registerTools(server, householdService, productService, recipeService)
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

func registerTools(server *mcp.Server, householdService *household.Service, productService *product.Service, recipeService *recipe.Service) {
	registerMeTool(server)
	registerHouseholdTool(server, householdService)
	registerListUnitsTool(server, productService)
	registerListProductsTool(server, productService)
	registerGetProductTool(server, productService)
	registerCreateProductTool(server, productService)
	registerUpdateProductTool(server, productService)
	registerArchiveProductTool(server, productService)
	registerListRecipesTool(server, recipeService)
	registerGetRecipeTool(server, recipeService)
	registerCreateRecipeTool(server, recipeService)
	registerUpdateRecipeTool(server, recipeService)
	registerDeleteRecipeTool(server, recipeService)
	registerReviewRecipeTool(server, recipeService)
	registerDeleteRecipeReviewTool(server, recipeService)
}
