package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"famplan/internal/auth"
)

func TestHandlerAuthAndHouseholdIsolation(t *testing.T) {
	db := openTestDatabase(t, "famplan-auth-test")
	seedAuthFixtures(t, db)
	handler := NewHandler(db)

	aliceToken := loginToken(t, handler, "alice", "alice-password")
	bobToken := loginToken(t, handler, "bob", "bob-password")
	if aliceToken == bobToken {
		t.Fatal("two users received the same JWT")
	}

	assertIdentity(t, handler, aliceToken, "alice", 1, "Alice household")
	assertIdentity(t, handler, bobToken, "bob", 2, "Bob household")
	assertUnauthorized(t, handler)
	assertHouseholdAccess(t, handler, bobToken, 2)
}

func assertIdentity(t *testing.T, handler http.Handler, token, username string, householdID int64, householdName string) {
	t.Helper()
	identity := getMe(t, handler, token)
	if identity.User.Username != username || identity.Household.ID != householdID || identity.Household.Name != householdName {
		t.Fatalf("%s /me = %+v", username, identity)
	}
}

func assertUnauthorized(t *testing.T, handler http.Handler) {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	request.Header.Set("Authorization", "Bearer not-a-valid-token")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("invalid token status = %d, want %d", recorder.Code, http.StatusUnauthorized)
	}
}

func assertHouseholdAccess(t *testing.T, handler http.Handler, token string, wantID int64) {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/api/household", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("household status = %d, want %d; body=%s", recorder.Code, http.StatusOK, recorder.Body.String())
	}
	var household struct {
		ID int64 `json:"id"`
	}
	if err := json.NewDecoder(recorder.Body).Decode(&household); err != nil {
		t.Fatalf("decode household response: %v", err)
	}
	if household.ID != wantID {
		t.Fatalf("household ID = %d, want %d", household.ID, wantID)
	}
}

type testMeResponse struct {
	User struct {
		Username string `json:"username"`
	} `json:"user"`
	Household struct {
		ID   int64  `json:"id"`
		Name string `json:"name"`
	} `json:"household"`
}

func getMe(t *testing.T, handler http.Handler, token string) testMeResponse {
	t.Helper()
	request := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("GET /api/me status = %d, body = %s", recorder.Code, recorder.Body.String())
	}
	var result testMeResponse
	if err := json.NewDecoder(recorder.Body).Decode(&result); err != nil {
		t.Fatalf("decode /api/me response: %v", err)
	}
	return result
}

func loginToken(t *testing.T, handler http.Handler, username, password string) string {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(`{"username":"`+username+`","password":"`+password+`"}`))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("login %s status = %d, body = %s", username, recorder.Code, recorder.Body.String())
	}
	var result struct {
		Token string `json:"token"`
	}
	if err := json.NewDecoder(recorder.Body).Decode(&result); err != nil {
		t.Fatalf("decode login response: %v", err)
	}
	if result.Token == "" {
		t.Fatalf("login %s returned an empty token", username)
	}
	return result.Token
}

func seedAuthFixtures(t *testing.T, db interface {
	ExecContext(context.Context, string, ...any) (sql.Result, error)
}) {
	t.Helper()
	aliceHash, err := auth.DefaultArgon2idPasswordHasher.Hash("alice-password")
	if err != nil {
		t.Fatalf("hash Alice password: %v", err)
	}
	bobHash, err := auth.DefaultArgon2idPasswordHasher.Hash("bob-password")
	if err != nil {
		t.Fatalf("hash Bob password: %v", err)
	}
	statements := []struct {
		query string
		args  []any
	}{
		{"INSERT INTO households (id, name, timezone, created_at) VALUES (?, ?, ?, ?)", []any{1, "Alice household", "Europe/Vienna", "2026-08-25T00:00:00Z"}},
		{"INSERT INTO households (id, name, timezone, created_at) VALUES (?, ?, ?, ?)", []any{2, "Bob household", "Europe/Berlin", "2026-08-25T00:00:00Z"}},
		{"INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", []any{1, "alice", "Alice", aliceHash, "2026-08-25T00:00:00Z", "2026-08-25T00:00:00Z"}},
		{"INSERT INTO users (id, username, display_name, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", []any{2, "bob", "Bob", bobHash, "2026-08-25T00:00:00Z", "2026-08-25T00:00:00Z"}},
		{"INSERT INTO household_members (id, household_id, user_id, role) VALUES (?, ?, ?, ?)", []any{1, 1, 1, "admin"}},
		{"INSERT INTO household_members (id, household_id, user_id, role) VALUES (?, ?, ?, ?)", []any{2, 2, 2, "member"}},
	}
	for _, statement := range statements {
		if _, err := db.ExecContext(context.Background(), statement.query, statement.args...); err != nil {
			t.Fatalf("seed auth fixture: %v", err)
		}
	}
}
