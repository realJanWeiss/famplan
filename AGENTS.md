Write unit tests only when they really add value.

When running Go tooling in this workspace, use writable cache directories. The
default host Go and golangci-lint caches may contain stale entries and may not
be writable, which can cause golangci-lint to report that there are no Go files
to analyze.

Use:

```sh
GOCACHE=/private/tmp/famplan-go-cache \
GOLANGCI_LINT_CACHE=/private/tmp/famplan-golangci-cache \
golangci-lint run ./...
```
