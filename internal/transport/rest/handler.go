package rest

import (
	"context"
	"net/http"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
	"famplan/internal/recipe"
)

type pinger interface {
	PingContext(context.Context) error
}

type Dependencies struct {
	DB        pinger
	Auth      *auth.Service
	Household *household.Service
	Product   *product.Service
	Recipe    *recipe.Service
}

// NewHandler retains the health-only constructor for callers that do not need
// the authenticated feature routes.
func NewHandler(db pinger) http.Handler {
	return NewHandlerWithDependencies(Dependencies{DB: db})
}

func NewHandlerWithDependencies(deps Dependencies) http.Handler {
	protectedMux := http.NewServeMux()
	protectedMux.Handle("GET /me", withIdentity(serveMe))
	protectedMux.Handle("GET /household", withService(deps.Household, serveHousehold))
	protectedMux.Handle("GET /household/members", withService(deps.Household, serveHouseholdMembers))
	protectedMux.HandleFunc("GET /units", func(w http.ResponseWriter, r *http.Request) { serveUnits(w, r, deps.Product) })
	protectedMux.Handle("GET /products", withService(deps.Product, serveProductList))
	protectedMux.Handle("POST /products", withService(deps.Product, serveProductCreate))
	protectedMux.Handle("GET /products/{id}", withService(deps.Product, serveProductGet))
	protectedMux.Handle("PUT /products/{id}", withService(deps.Product, serveProductUpdate))
	protectedMux.Handle("PATCH /products/{id}", withService(deps.Product, serveProductUpdate))
	protectedMux.Handle("DELETE /products/{id}", withService(deps.Product, serveProductDelete))
	protectedMux.Handle("POST /products/{id}/archive", withService(deps.Product, serveProductArchive))
	protectedMux.Handle("GET /recipes", withService(deps.Recipe, serveRecipeList))
	protectedMux.Handle("POST /recipes", withService(deps.Recipe, serveRecipeCreate))
	protectedMux.Handle("GET /recipes/{id}", withService(deps.Recipe, serveRecipeGet))
	protectedMux.Handle("PUT /recipes/{id}", withService(deps.Recipe, serveRecipeUpdate))
	protectedMux.Handle("PATCH /recipes/{id}", withService(deps.Recipe, serveRecipeUpdate))
	protectedMux.Handle("DELETE /recipes/{id}", withService(deps.Recipe, serveRecipeDelete))
	protectedMux.Handle("POST /recipes/{id}/reviews", withService(deps.Recipe, serveRecipeReview))
	protectedMux.Handle("PUT /recipes/{id}/reviews", withService(deps.Recipe, serveRecipeReview))
	protectedMux.Handle("PATCH /recipes/{id}/reviews", withService(deps.Recipe, serveRecipeReview))
	protectedMux.Handle("DELETE /recipes/{id}/reviews", withService(deps.Recipe, serveRecipeReviewDelete))
	protected := auth.Require(deps.Auth, protectedMux)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) { serveHealth(w, r, deps.DB) })
	mux.HandleFunc("POST /auth/login", func(w http.ResponseWriter, r *http.Request) { serveLogin(w, r, deps.Auth) })
	mux.HandleFunc("POST /login", func(w http.ResponseWriter, r *http.Request) { serveLogin(w, r, deps.Auth) })
	for _, pattern := range []string{"/me", "/household", "/household/members", "/units", "/products", "/products/", "/recipes", "/recipes/"} {
		mux.Handle(pattern, protected)
	}
	return mux
}

func withIdentity(next func(http.ResponseWriter, *http.Request, auth.Identity)) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		identity, ok := auth.IdentityFromContext(r.Context())
		if !ok {
			auth.Unauthorized(w)
			return
		}
		next(w, r, identity)
	})
}

func withService[T any](service T, next func(http.ResponseWriter, *http.Request, T, auth.Identity)) http.Handler {
	return withIdentity(func(w http.ResponseWriter, r *http.Request, identity auth.Identity) {
		next(w, r, service, identity)
	})
}

func serveHealth(w http.ResponseWriter, r *http.Request, db pinger) {
	if db != nil {
		if err := db.PingContext(r.Context()); err != nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]string{"status": "unhealthy"})
			return
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func serveMe(w http.ResponseWriter, r *http.Request, identity auth.Identity) {
	writeJSON(w, http.StatusOK, meResponse{
		User: userJSON(identity), Household: householdJSON(identity),
		Membership: membershipResponse{ID: identity.MemberID, Role: identity.Role},
	})
}
