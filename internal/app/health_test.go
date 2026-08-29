package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHandlerServesHealth(t *testing.T) {
	db := openTestDatabase(t, "famplan-app-test")
	handler := NewHandler(db)

	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response := recorder.Result()
	defer func(body io.ReadCloser) {
		if err := body.Close(); err != nil {
			t.Errorf("close health response body: %v", err)
		}
	}(response.Body)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("GET /api/health status = %d, want %d", response.StatusCode, http.StatusOK)
	}
	var health map[string]string
	if err := json.NewDecoder(response.Body).Decode(&health); err != nil {
		t.Fatalf("decode health response: %v", err)
	}
	if health["status"] != "ok" {
		t.Fatalf("health status = %q, want ok", health["status"])
	}
}
