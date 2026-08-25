package app

import (
	"database/sql"
	"net/http"
	"strings"

	mcptransport "famplan/internal/transport/mcp"
	"famplan/internal/transport/rest"
	"famplan/internal/webui"
)

// NewHandler composes the three public surfaces of the application. The
// transport prefixes are handled before the SPA, so browser fallback can
// never swallow an API or MCP request.
func NewHandler(db *sql.DB) http.Handler {
	api := rest.NewHandler(db)
	mcp := mcptransport.NewHandler()
	spa := webui.Handler()

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/"):
			r2 := r.Clone(r.Context())
			r2.URL.Path = strings.TrimPrefix(r.URL.Path, "/api")
			if r2.URL.Path == "" {
				r2.URL.Path = "/"
			}
			api.ServeHTTP(w, r2)
		case r.URL.Path == "/mcp" || strings.HasPrefix(r.URL.Path, "/mcp/"):
			mcp.ServeHTTP(w, r)
		default:
			spa.ServeHTTP(w, r)
		}
	})
}
