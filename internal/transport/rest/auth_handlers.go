package rest

import (
	"errors"
	"net/http"

	"famplan/internal/auth"
)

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

func userJSON(identity auth.Identity) userResponse {
	return userResponse{ID: identity.UserID, Username: identity.Username, DisplayName: identity.DisplayName}
}

func householdJSON(identity auth.Identity) householdResponse {
	return householdResponse{
		ID: identity.HouseholdID, Name: identity.HouseholdName, Timezone: identity.HouseholdTimezone,
		MemberID: identity.MemberID, Role: identity.Role,
	}
}
