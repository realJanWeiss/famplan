package rest

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"famplan/internal/auth"
	"famplan/internal/household"
)

type pinger interface {
	PingContext(context.Context) error
}

type Dependencies struct {
	DB        pinger
	Auth      *auth.Service
	Household *household.Service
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
		case r.URL.Path == "/me" || r.URL.Path == "/household" || r.URL.Path == "/household/members":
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

type loginRequest struct {
	Username    string `json:"username"`
	Password    string `json:"password"`
	HouseholdID *int64 `json:"household_id"`
}

type userResponse struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	DisplayName string `json:"display_name"`
}

type householdResponse struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	Timezone string `json:"timezone"`
	MemberID int64  `json:"member_id,omitempty"`
	Role     string `json:"role,omitempty"`
}

type meResponse struct {
	User       userResponse       `json:"user"`
	Household  householdResponse  `json:"household"`
	Membership membershipResponse `json:"membership"`
}

type membershipResponse struct {
	ID   int64  `json:"id"`
	Role string `json:"role"`
}

type loginResponse struct {
	Token       string            `json:"token"`
	AccessToken string            `json:"access_token"`
	TokenType   string            `json:"token_type"`
	User        userResponse      `json:"user"`
	Household   householdResponse `json:"household"`
}

func serveLogin(w http.ResponseWriter, r *http.Request, service *auth.Service) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "authentication unavailable"})
		return
	}
	var input loginRequest
	if err := decodeJSON(w, r, &input); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request body"})
		return
	}
	result, err := service.Login(r.Context(), auth.LoginInput{
		Username: input.Username, Password: input.Password, HouseholdID: input.HouseholdID,
	})
	if err != nil {
		switch {
		case errors.Is(err, auth.ErrInvalidCredentials):
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "invalid credentials"})
		case errors.Is(err, auth.ErrHouseholdSelectionNeeded), errors.Is(err, auth.ErrMembershipNotFound):
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		case errors.Is(err, auth.ErrNoHousehold):
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "user has no household membership"})
		default:
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "login failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, loginResponse{
		Token: result.Token, AccessToken: result.Token, TokenType: "Bearer",
		User: userJSON(result.Identity), Household: householdJSON(result.Identity),
	})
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
		if deps.Household == nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
			return
		}
		result, err := deps.Household.Get(r.Context(), identity.HouseholdID)
		if err != nil {
			if errors.Is(err, household.ErrNotFound) {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
			} else {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household failed"})
			}
			return
		}
		writeJSON(w, http.StatusOK, householdResponse{ID: result.ID, Name: result.Name, Timezone: result.Timezone, MemberID: identity.MemberID, Role: identity.Role})
	case "/household/members":
		if deps.Household == nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
			return
		}
		members, err := deps.Household.Members(r.Context(), identity.HouseholdID)
		if err != nil {
			if errors.Is(err, household.ErrNotFound) {
				writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
			} else {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household members failed"})
			}
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"members": members})
	default:
		http.NotFound(w, r)
	}
}

func userJSON(identity auth.Identity) userResponse {
	return userResponse{ID: identity.UserID, Username: identity.Username, DisplayName: identity.DisplayName}
}

func householdJSON(identity auth.Identity) householdResponse {
	return householdResponse{
		ID: identity.HouseholdID, Name: identity.HouseholdName, Timezone: identity.HouseholdTimezone,
		MemberID: identity.MemberID, Role: identity.Role,
	}
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20))
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("request body contains more than one JSON value")
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
