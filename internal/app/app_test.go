package app

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"famplan/internal/sqlite"
)

func TestHandlerServesHealthAndEmbeddedSPA(t *testing.T) {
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

	request = httptest.NewRequest(http.MethodGet, "/household/calendar", nil)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response = recorder.Result()
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		t.Fatalf("GET SPA route status = %d, want %d", response.StatusCode, http.StatusOK)
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read SPA response: %v", err)
	}
	if !strings.Contains(string(body), "Famplan") {
		t.Fatalf("SPA response does not contain Famplan")
	}
}

func TestHandlerMCPPing(t *testing.T) {
	db, err := sqlite.Open(context.Background(), "file:famplan-mcp-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	defer db.Close()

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
