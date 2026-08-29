package app

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
	"famplan/internal/recipe"
	"famplan/internal/sqlite"
	mcptransport "famplan/internal/transport/mcp"
	"famplan/internal/transport/rest"
	"famplan/internal/webui"
)

const DefaultJWTSecret = "famplan-development-secret-change-me"

type Config struct {
	JWTSecret string
	JWTTTL    time.Duration
}

// NewHandler composes the three public surfaces of the application. The
// transport prefixes are handled before the SPA, so browser fallback can
// never swallow an API or MCP request.
func NewHandler(db *sql.DB) http.Handler {
	handler, err := NewHandlerWithConfig(db, Config{JWTSecret: DefaultJWTSecret, JWTTTL: 24 * time.Hour})
	if err != nil {
		panic(err)
	}
	return handler
}

func NewHandlerWithConfig(db *sql.DB, config Config) (http.Handler, error) {
	config = withConfigDefaults(config)
	tokens, err := auth.NewTokenManager(config.JWTSecret, config.JWTTTL)
	if err != nil {
		return nil, err
	}
	authService, err := auth.NewService(sqlite.NewAuthRepository(db), auth.DefaultArgon2idPasswordHasher, tokens)
	if err != nil {
		return nil, err
	}
	householdService, err := household.NewService(sqlite.NewHouseholdRepository(db))
	if err != nil {
		return nil, err
	}
	productService, err := product.NewService(sqlite.NewProductRepository(db))
	if err != nil {
		return nil, err
	}
	recipeService := newRecipeService(db)
	api := rest.NewHandlerWithDependencies(rest.Dependencies{
		DB: db, Auth: authService, Household: householdService, Product: productService, Recipe: recipeService,
	})
	mcp := mcptransport.NewHandlerWithAllServices(authService, householdService, productService, recipeService)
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
	}), nil
}

func withConfigDefaults(config Config) Config {
	if config.JWTSecret == "" {
		config.JWTSecret = DefaultJWTSecret
	}
	if config.JWTTTL <= 0 {
		config.JWTTTL = 24 * time.Hour
	}
	return config
}

func newRecipeService(db *sql.DB) *recipe.Service {
	service, err := recipe.NewService(sqlite.NewRecipeRepository(db))
	if err != nil {
		panic(err)
	}
	return service
}
