package sqlite

import (
	"context"
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"strings"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql seed.sql
var schema embed.FS

const schemaFile = "schema.sql"
const seedFile = "seed.sql"

// Open opens the application database and ensures the current schema exists.
// When reset is true, all application data is removed before the schema is
// recreated. This is the intentionally destructive MVP schema policy.
func Open(ctx context.Context, path string, reset bool) (*sql.DB, error) {
	if strings.TrimSpace(path) == "" {
		return nil, fmt.Errorf("database path must not be empty")
	}

	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite database: %w", err)
	}
	// SQLite is file-backed and the MVP repositories do not need a pool. A
	// single connection also makes :memory: databases useful in tests.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)

	if err := configure(ctx, db); err != nil {
		return nil, closeDatabaseWithError(db, err)
	}

	if reset {
		if err := Reset(ctx, db); err != nil {
			return nil, closeDatabaseWithError(db, err)
		}
	} else if err := EnsureSchema(ctx, db); err != nil {
		return nil, closeDatabaseWithError(db, err)
	}

	return db, nil
}

// EnsureSchema creates the current schema without modifying existing data.
func EnsureSchema(ctx context.Context, db *sql.DB) error {
	contents, err := schema.ReadFile(schemaFile)
	if err != nil {
		return fmt.Errorf("read embedded schema: %w", err)
	}
	if _, err := db.ExecContext(ctx, string(contents)); err != nil {
		return fmt.Errorf("create sqlite schema: %w", err)
	}
	return nil
}

// Seed inserts the built-in development household and its members. It is safe
// to call after every application startup because the script is idempotent.
func Seed(ctx context.Context, db *sql.DB) error {
	contents, err := schema.ReadFile(seedFile)
	if err != nil {
		return fmt.Errorf("read embedded seed: %w", err)
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin sqlite seed: %w", err)
	}
	if _, err := tx.ExecContext(ctx, string(contents)); err != nil {
		return fmt.Errorf("run sqlite seed: %w", rollbackWithError(tx, err))
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sqlite seed: %w", err)
	}
	return nil
}

// Reset removes all current application tables and recreates the schema.
func Reset(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin sqlite reset: %w", err)
	}

	// Drop children before parents so this remains valid with foreign keys
	// enabled. The list is deliberately explicit: a schema change should make
	// the reset operation fail loudly until this list is reviewed.
	for _, table := range []string{
		"meal_plan_items",
		"todos",
		"todo_recurrences",
		"inventory_items",
		"shopping_list_items",
		"shopping_lists",
		"recipe_reviews",
		"recipe_steps",
		"recipe_ingredients",
		"recipes",
		"products",
		"units",
		"household_members",
		"users",
		"households",
	} {
		if _, err := tx.ExecContext(ctx, "DROP TABLE IF EXISTS "+table); err != nil {
			return fmt.Errorf("drop sqlite table %s: %w", table, rollbackWithError(tx, err))
		}
	}

	contents, err := schema.ReadFile(schemaFile)
	if err != nil {
		return fmt.Errorf("read embedded schema: %w", rollbackWithError(tx, err))
	}
	if _, err := tx.ExecContext(ctx, string(contents)); err != nil {
		return fmt.Errorf("recreate sqlite schema: %w", rollbackWithError(tx, err))
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit sqlite reset: %w", err)
	}
	return nil
}

func configure(ctx context.Context, db *sql.DB) error {
	for _, statement := range []string{
		"PRAGMA foreign_keys = ON",
		"PRAGMA busy_timeout = 5000",
	} {
		if _, err := db.ExecContext(ctx, statement); err != nil {
			return fmt.Errorf("configure sqlite (%s): %w", statement, err)
		}
	}
	return nil
}

func closeDatabaseWithError(db *sql.DB, cause error) error {
	if err := db.Close(); err != nil {
		return errors.Join(cause, fmt.Errorf("close sqlite database: %w", err))
	}
	return cause
}

func rollbackWithError(tx *sql.Tx, cause error) error {
	if err := tx.Rollback(); err != nil {
		return errors.Join(cause, fmt.Errorf("rollback sqlite transaction: %w", err))
	}
	return cause
}
