package mcptransport

import (
	"context"

	"famplan/internal/auth"
	"famplan/internal/household"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func registerMeTool(server *mcp.Server) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "me", Description: "Return the authenticated Famplan user and current household.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok {
			return nil, nil, &authenticationError{}
		}
		return nil, map[string]any{
			"user":       map[string]any{"id": identity.UserID, "username": identity.Username, "display_name": identity.DisplayName},
			"household":  map[string]any{"id": identity.HouseholdID, "name": identity.HouseholdName, "timezone": identity.HouseholdTimezone},
			"membership": map[string]any{"id": identity.MemberID, "role": identity.Role},
		}, nil
	})
}

func registerHouseholdTool(server *mcp.Server, householdService *household.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "household", Description: "Return the authenticated household and its members.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || householdService == nil {
			return nil, nil, &authenticationError{}
		}
		result, err := householdService.Get(ctx, identity.HouseholdID)
		if err != nil {
			return nil, nil, err
		}
		members, err := householdService.Members(ctx, identity.HouseholdID)
		if err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"household": result, "members": members}, nil
	})
}
