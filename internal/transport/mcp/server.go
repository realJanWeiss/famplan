package mcptransport

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"

	"famplan/internal/auth"
	"famplan/internal/household"
	mcpauth "github.com/modelcontextprotocol/go-sdk/auth"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// NewHandler retains the protocol-only constructor used by the walking
// skeleton. Feature-enabled applications should use NewHandlerWithServices.
func NewHandler() http.Handler {
	return NewHandlerWithServices(nil, nil)
}

func NewHandlerWithServices(authService *auth.Service, householdService *household.Service) http.Handler {
	server := mcp.NewServer(&mcp.Implementation{
		Name:    "famplan",
		Version: "0.1.0",
	}, nil)
	registerTools(server, householdService)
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

func registerTools(server *mcp.Server, householdService *household.Service) {
	inputSchema := json.RawMessage(`{"type":"object","additionalProperties":false}`)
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

type authenticationError struct{}

func (*authenticationError) Error() string { return "authentication required" }

func jsonToolResult(value any) (*mcp.CallToolResult, error) {
	contents, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(contents)}}}, nil
}
