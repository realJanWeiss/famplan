package mcptransport

import (
	"encoding/json"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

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
