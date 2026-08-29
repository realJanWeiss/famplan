package mcptransport

import (
	"context"
	"encoding/json"

	"famplan/internal/auth"
	"famplan/internal/household"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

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
