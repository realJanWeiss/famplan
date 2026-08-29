package rest

import (
	"context"
	"net/http"
	"strings"

	"famplan/internal/auth"
	"famplan/internal/household"
	"famplan/internal/product"
)

type pinger interface {
	PingContext(context.Context) error
}

type Dependencies struct {
	DB        pinger
	Auth      *auth.Service
	Household *household.Service
	Product   *product.Service
}

// NewHandler keeps the Step 0 constructor available for callers that only
// need the health endpoint. The application uses NewHandlerWithDependencies
// to enable the feature routes.
func NewHandler(db pinger) http.Handler {
	return NewHandlerWithDependencies(Dependencies{DB: db})
}

func NewHandlerWithDependencies(deps Dependencies) http.Handler {
	protected := auth.Require(deps.Auth, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		serveProtected(w, r, deps)
	}))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/health":
			serveHealth(w, r, deps.DB)
		case r.Method == http.MethodPost && (r.URL.Path == "/auth/login" || r.URL.Path == "/login"):
			serveLogin(w, r, deps.Auth)
		case r.URL.Path == "/me" || r.URL.Path == "/household" || r.URL.Path == "/household/members" ||
			r.URL.Path == "/units" || r.URL.Path == "/products" || strings.HasPrefix(r.URL.Path, "/products/"):
			protected.ServeHTTP(w, r)
		default:
			http.NotFound(w, r)
		}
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

func serveProtected(w http.ResponseWriter, r *http.Request, deps Dependencies) {
	identity, ok := auth.IdentityFromContext(r.Context())
	if !ok {
		auth.Unauthorized(w)
		return
	}
	switch r.URL.Path {
	case "/me":
		writeJSON(w, http.StatusOK, meResponse{
			User:       userJSON(identity),
			Household:  householdJSON(identity),
			Membership: membershipResponse{ID: identity.MemberID, Role: identity.Role},
		})
	case "/household":
		serveHousehold(w, r, deps.Household, identity)
	case "/household/members":
		serveHouseholdMembers(w, r, deps.Household, identity)
	case "/units":
		serveUnits(w, r, deps.Product)
	case "/products":
		serveProducts(w, r, deps.Product)
	default:
		if strings.HasPrefix(r.URL.Path, "/products/") {
			serveProduct(w, r, deps.Product)
			return
		}
		http.NotFound(w, r)
	}
}
