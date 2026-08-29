package sqlite

import (
	"context"
	"testing"

	"famplan/internal/auth"
)

func TestOpenCreatesAndResetsCurrentSchema(t *testing.T) {
	ctx := context.Background()
	db, err := Open(ctx, "file:famplan-schema-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	defer db.Close()

	if _, err := db.ExecContext(ctx, `
		INSERT INTO households (name, timezone, created_at)
		VALUES ('Test household', 'Europe/Vienna', '2026-08-25T00:00:00Z')
	`); err != nil {
		t.Fatalf("insert before reset: %v", err)
	}

	if err := Reset(ctx, db); err != nil {
		t.Fatalf("Reset() error = %v", err)
	}

	var households int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM households").Scan(&households); err != nil {
		t.Fatalf("count households after reset: %v", err)
	}
	if households != 0 {
		t.Fatalf("households after reset = %d, want 0", households)
	}

	var tableCount int
	if err := db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM sqlite_master
		WHERE type = 'table' AND name IN (
			'households', 'users', 'products', 'recipes', 'inventory_items',
			'shopping_lists', 'todos', 'meal_plan_items'
		)
	`).Scan(&tableCount); err != nil {
		t.Fatalf("count current tables: %v", err)
	}
	if tableCount != 8 {
		t.Fatalf("current tables = %d, want 8", tableCount)
	}
}

func TestOpenRejectsEmptyPath(t *testing.T) {
	if _, err := Open(context.Background(), "", false); err == nil {
		t.Fatal("Open() with an empty path returned nil error")
	}
}

func TestSeedCreatesDevelopmentHouseholdIdempotently(t *testing.T) {
	ctx := context.Background()
	db, err := Open(ctx, "file:famplan-seed-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	defer db.Close()

	if err := Seed(ctx, db); err != nil {
		t.Fatalf("Seed() error = %v", err)
	}
	for _, username := range []string{"jan", "lena", "mathilda"} {
		var passwordHash string
		if err := db.QueryRowContext(ctx, "SELECT password_hash FROM users WHERE username = ?", username).Scan(&passwordHash); err != nil {
			t.Fatalf("find seeded user %s: %v", username, err)
		}
		if !auth.DefaultArgon2idPasswordHasher.Verify(username+"-password", passwordHash) {
			t.Fatalf("seeded password for %s did not verify", username)
		}
	}
	var members, households int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM household_members").Scan(&members); err != nil {
		t.Fatalf("count seeded members: %v", err)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM households WHERE name = 'Famplan Family'").Scan(&households); err != nil {
		t.Fatalf("count seeded households: %v", err)
	}
	if members != 3 || households != 1 {
		t.Fatalf("seeded members = %d, households = %d; want 3 and 1", members, households)
	}
	if err := Seed(ctx, db); err != nil {
		t.Fatalf("second Seed() error = %v", err)
	}
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM household_members").Scan(&members); err != nil {
		t.Fatalf("count members after second seed: %v", err)
	}
	if members != 3 {
		t.Fatalf("members after second seed = %d, want 3", members)
	}
}
