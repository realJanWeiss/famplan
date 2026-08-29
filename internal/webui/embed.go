package webui

import (
	"bytes"
	"io/fs"
	"net/http"
	"path"
	"strings"
	"time"
)

// assets is populated by the generated embed source during a production
// build. Keeping the variable here lets ordinary Go tests compile without
// requiring frontend build artifacts in the repository.
var assets fs.FS

// Handler serves the production SPA shell and static assets. Unknown browser
// routes fall back to index.html so client-side routing continues to work.
func Handler() http.Handler {
	return newHandler(assets)
}

func newHandler(filesystem fs.FS) http.Handler {
	var fileServer http.Handler
	if filesystem != nil {
		fileServer = http.FileServer(http.FS(filesystem))
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		if filesystem == nil {
			http.Error(w, "SPA assets unavailable; run scripts/build.sh", http.StatusInternalServerError)
			return
		}

		requested := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		if requested != "" && requested != "." {
			if file, err := filesystem.Open(requested); err == nil {
				file.Close()
				fileServer.ServeHTTP(w, r)
				return
			}
		}

		serveIndex(w, r, filesystem)
	})
}

func serveIndex(w http.ResponseWriter, r *http.Request, filesystem fs.FS) {
	contents, err := fs.ReadFile(filesystem, "index.html")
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
