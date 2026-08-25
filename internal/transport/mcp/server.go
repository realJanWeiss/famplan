package mcptransport

import (
	"net/http"

	"github.com/modelcontextprotocol/go-sdk/mcp"
)

// NewHandler creates the MCP transport. MCP's built-in protocol methods,
// including ping, are available before feature tools are registered.
func NewHandler() http.Handler {
	server := mcp.NewServer(&mcp.Implementation{
		Name:    "famplan",
		Version: "0.1.0",
	}, nil)

	return mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return server
	}, &mcp.StreamableHTTPOptions{JSONResponse: true})
}
