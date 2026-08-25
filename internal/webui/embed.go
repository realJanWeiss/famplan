package webui

import (
	"bytes"
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"
)

//go:embed dist/*
var embedded embed.FS

var assets = mustSubFS(embedded, "dist")

// Handler serves the production SPA shell and static assets. Unknown browser
// routes fall back to index.html so client-side routing continues to work.
func Handler() http.Handler {
	fileServer := http.FileServer(http.FS(assets))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		requested := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if requested != "" && requested != "." {
			if file, err := assets.Open(requested); err == nil {
				file.Close()
				fileServer.ServeHTTP(w, r)
				return
			}
		}

		serveIndex(w, r)
	})
}

func serveIndex(w http.ResponseWriter, r *http.Request) {
	contents, err := fs.ReadFile(assets, "index.html")
	if err != nil {
		http.Error(w, "SPA shell unavailable", http.StatusInternalServerError)
		return
	}
	http.ServeContent(w, r, "index.html", time.Time{}, bytes.NewReader(contents))
}

func mustSubFS(filesystem fs.FS, directory string) fs.FS {
	subtree, err := fs.Sub(filesystem, directory)
	if err != nil {
		panic(err)
	}
	return subtree
}
