package webui

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

func TestHandlerServesSPAFromProvidedAssets(t *testing.T) {
	filesystem := fstest.MapFS{
		"index.html":    &fstest.MapFile{Data: []byte("<html><body><div id=\"root\"></div></body></html>")},
		"assets/app.js": &fstest.MapFile{Data: []byte("console.log('Famplan')")},
	}
	handler := newHandler(filesystem)

	request := httptest.NewRequest(http.MethodGet, "/household/calendar", nil)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response := recorder.Result()
	defer func(body io.ReadCloser) {
		if err := body.Close(); err != nil {
			t.Errorf("close SPA response body: %v", err)
		}
	}(response.Body)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("GET SPA route status = %d, want %d", response.StatusCode, http.StatusOK)
	}
	body, err := io.ReadAll(response.Body)
	if err != nil {
		t.Fatalf("read SPA response: %v", err)
	}
	if !strings.Contains(string(body), "id=\"root\"") {
		t.Fatalf("SPA response does not contain the root mount point")
	}

	request = httptest.NewRequest(http.MethodGet, "/assets/app.js", nil)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	response = recorder.Result()
	defer func(body io.ReadCloser) {
		if err := body.Close(); err != nil {
			t.Errorf("close asset response body: %v", err)
		}
	}(response.Body)
	if response.StatusCode != http.StatusOK {
		t.Fatalf("GET asset status = %d, want %d", response.StatusCode, http.StatusOK)
	}
}
