package app

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"famplan/internal/auth"
	"famplan/internal/sqlite"
)

func TestHandlerServesHealth(t *testing.T) {
	db, err := sqlite.Open(context.Background(), "file:famplan-app-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	defer db.Close()

	handler := NewHandler(db)

	request := httptest.NewRequest(http.MethodGet, "/api/health", nil)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response := recorder.Result()
	defer response.Body.Close()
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

func TestHandlerMCPPing(t *testing.T) {
	db, err := sqlite.Open(context.Background(), "file:famplan-mcp-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	defer db.Close()
	seedAuthFixtures(t, db)
	token := loginToken(t, NewHandler(db), "alice", "alice-password")

	handler := NewHandler(db)

	request, err := http.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{
		"jsonrpc": "2.0",
		"id": 1,
		"method": "ping",
		"params": {}
	}`))
	if err != nil {
		t.Fatalf("create MCP request: %v", err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json, text/event-stream")
	request.Header.Set("Authorization", "Bearer "+token)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response := recorder.Result()
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(response.Body)
		t.Fatalf("POST /mcp ping status = %d, body = %s", response.StatusCode, body)
	}
	var message struct {
		Result json.RawMessage `json:"result"`
		Error  json.RawMessage `json:"error"`
	}
	if err := json.NewDecoder(response.Body).Decode(&message); err != nil {
		t.Fatalf("decode MCP ping response: %v", err)
	}
	if len(message.Result) == 0 || string(message.Result) == "null" {
		t.Fatalf("MCP ping result = %s, error = %s", message.Result, message.Error)
	}
}

func TestHandlerAuthAndHouseholdIsolation(t *testing.T) {
	db, err := sqlite.Open(context.Background(), "file:famplan-auth-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	defer db.Close()
	seedAuthFixtures(t, db)
	handler := NewHandler(db)

	aliceToken := loginToken(t, handler, "alice", "alice-password")
	bobToken := loginToken(t, handler, "bob", "bob-password")
	if aliceToken == bobToken {
		t.Fatal("two users received the same JWT")
	}

	alice := getMe(t, handler, aliceToken)
	if alice.User.Username != "alice" || alice.Household.ID != 1 || alice.Household.Name != "Alice household" {
		t.Fatalf("Alice /me = %+v", alice)
	}
	bob := getMe(t, handler, bobToken)
	if bob.User.Username != "bob" || bob.Household.ID != 2 || bob.Household.Name != "Bob household" {
		t.Fatalf("Bob /me = %+v", bob)
	}

	request := httptest.NewRequest(http.MethodGet, "/api/me", nil)
	request.Header.Set("Authorization", "Bearer not-a-valid-token")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("invalid token status = %d, want %d", recorder.Code, http.StatusUnauthorized)
	}

	request = httptest.NewRequest(http.MethodGet, "/api/household", nil)
	request.Header.Set("Authorization", "Bearer "+bobToken)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	var bobHousehold struct {
		ID int64 `json:"id"`
	}
	if recorder.Code != http.StatusOK || json.NewDecoder(recorder.Body).Decode(&bobHousehold) != nil || bobHousehold.ID != 2 {
		t.Fatalf("Bob household response: status=%d body=%s", recorder.Code, recorder.Body.String())
	}
}

func TestHandlerAuthenticatedMCP(t *testing.T) {
	db, err := sqlite.Open(context.Background(), "file:famplan-auth-mcp-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	defer db.Close()
	seedAuthFixtures(t, db)
	handler := NewHandler(db)
	token := loginToken(t, handler, "alice", "alice-password")

	request := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json, text/event-stream")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated MCP tools/list status = %d, want %d", recorder.Code, http.StatusUnauthorized)
	}

	request = httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"ping","params":{}}`))
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Accept", "application/json, text/event-stream")
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK {
		t.Fatalf("authenticated MCP ping status = %d, body = %s", recorder.Code, recorder.Body.String())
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
