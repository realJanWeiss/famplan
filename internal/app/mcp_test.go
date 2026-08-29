package app

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestHandlerMCPPing(t *testing.T) {
	db := openTestDatabase(t, "famplan-mcp-test")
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
	defer func(body io.ReadCloser) {
		if err := body.Close(); err != nil {
			t.Errorf("close MCP response body: %v", err)
		}
	}(response.Body)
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

func TestHandlerAuthenticatedMCP(t *testing.T) {
	db := openTestDatabase(t, "famplan-auth-mcp-test")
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
