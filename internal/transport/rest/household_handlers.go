package rest

import (
	"errors"
	"net/http"

	"famplan/internal/auth"
	"famplan/internal/household"
)

func serveHousehold(w http.ResponseWriter, r *http.Request, service *household.Service, identity auth.Identity) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
		return
	}
	result, err := service.Get(r.Context(), identity.HouseholdID)
	if err != nil {
		if errors.Is(err, household.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, householdResponse{ID: result.ID, Name: result.Name, Timezone: result.Timezone, MemberID: identity.MemberID, Role: identity.Role})
}

func serveHouseholdMembers(w http.ResponseWriter, r *http.Request, service *household.Service, identity auth.Identity) {
	if service == nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "household service unavailable"})
		return
	}
	members, err := service.Members(r.Context(), identity.HouseholdID)
	if err != nil {
		if errors.Is(err, household.ErrNotFound) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "household not found"})
		} else {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "load household members failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"members": members})
}
