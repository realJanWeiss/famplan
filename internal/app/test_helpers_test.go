package app

import (
	"context"
	"database/sql"
	"testing"

	"famplan/internal/sqlite"
)

func openTestDatabase(t *testing.T, name string) *sql.DB {
	t.Helper()
	db, err := sqlite.Open(context.Background(), "file:"+name+"?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Errorf("close test database: %v", err)
		}
	})
	return db
}
