package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"famplan/internal/product"
)

type ProductRepository struct {
	db *sql.DB
}

func NewProductRepository(db *sql.DB) *ProductRepository {
	return &ProductRepository{db: db}
}

func (r *ProductRepository) ListUnits(ctx context.Context) ([]product.Unit, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT code, name, symbol, dimension, base_multiplier
		FROM units
		ORDER BY code`)
	if err != nil {
		return nil, fmt.Errorf("query units: %w", err)
	}
	return collectRows(rows, "unit", func(rows *sql.Rows) (product.Unit, error) {
		var unit product.Unit
		if err := rows.Scan(&unit.Code, &unit.Name, &unit.Symbol, &unit.Dimension, &unit.BaseMultiplier); err != nil {
			return product.Unit{}, err
		}
		return unit, nil
	})
}

func (r *ProductRepository) FindUnit(ctx context.Context, code string) (product.Unit, error) {
	var unit product.Unit
	err := r.db.QueryRowContext(ctx, `
		SELECT code, name, symbol, dimension, base_multiplier
		FROM units WHERE code = ?`, code).Scan(
		&unit.Code, &unit.Name, &unit.Symbol, &unit.Dimension, &unit.BaseMultiplier,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return product.Unit{}, product.ErrUnitNotFound
	}
	if err != nil {
		return product.Unit{}, fmt.Errorf("query unit: %w", err)
	}
	return unit, nil
}

func (r *ProductRepository) ListProducts(ctx context.Context, householdID int64, includeArchived bool) ([]product.Product, error) {
	query := `
		SELECT id, household_id, name, normalized_name, default_unit_code, archived_at, created_at, updated_at
		FROM products
		WHERE household_id = ?`
	args := []any{householdID}
	if !includeArchived {
		query += ` AND archived_at IS NULL`
	}
	query += ` ORDER BY archived_at IS NOT NULL, LOWER(name), id`

	rows, err := r.db.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, fmt.Errorf("query products: %w", err)
	}
	return collectRows(rows, "product", scanProduct)
}

func (r *ProductRepository) FindProduct(ctx context.Context, householdID, productID int64) (product.Product, error) {
	return r.findProduct(ctx, `
		SELECT id, household_id, name, normalized_name, default_unit_code, archived_at, created_at, updated_at
		FROM products WHERE household_id = ? AND id = ?`, householdID, productID)
}

func (r *ProductRepository) CreateProduct(ctx context.Context, householdID int64, name, normalizedName string, defaultUnitCode *string, now time.Time) (product.Product, error) {
	result, err := r.db.ExecContext(ctx, `
		INSERT INTO products (household_id, name, normalized_name, default_unit_code, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)`, householdID, name, normalizedName, defaultUnitCode, timestampValue(now), timestampValue(now))
	if err != nil {
		return product.Product{}, mapProductWriteError(err)
	}
	id, err := result.LastInsertId()
	if err != nil {
		return product.Product{}, fmt.Errorf("read created product id: %w", err)
	}
	return r.FindProduct(ctx, householdID, id)
}

func (r *ProductRepository) UpdateProduct(ctx context.Context, householdID, productID int64, name, normalizedName string, defaultUnitCode *string, now time.Time) (product.Product, error) {
	_, err := r.db.ExecContext(ctx, `
		UPDATE products
		SET name = ?, normalized_name = ?, default_unit_code = ?, updated_at = ?
		WHERE household_id = ? AND id = ?`, name, normalizedName, defaultUnitCode, timestampValue(now), householdID, productID)
	if err != nil {
		return product.Product{}, mapProductWriteError(err)
	}
	// Read the row back instead of relying on RowsAffected: SQLite may report
	// zero when an update writes values that are already present.
	return r.FindProduct(ctx, householdID, productID)
}

func (r *ProductRepository) ArchiveProduct(ctx context.Context, householdID, productID int64, archivedAt time.Time) (product.Product, error) {
	_, err := r.db.ExecContext(ctx, `
		UPDATE products
		SET archived_at = ?, updated_at = ?
		WHERE household_id = ? AND id = ? AND archived_at IS NULL`,
		timestampValue(archivedAt), timestampValue(archivedAt), householdID, productID)
	if err != nil {
		return product.Product{}, fmt.Errorf("archive product row: %w", err)
	}
	// The operation is intentionally idempotent. An already archived product is
	// still returned, while a product from another household remains invisible.
	return r.FindProduct(ctx, householdID, productID)
}

func (r *ProductRepository) findProduct(ctx context.Context, query string, args ...any) (product.Product, error) {
	row := r.db.QueryRowContext(ctx, query, args...)
	result, err := scanProductRow(row)
	if errors.Is(err, sql.ErrNoRows) {
		return product.Product{}, product.ErrNotFound
	}
	if err != nil {
		return product.Product{}, fmt.Errorf("query product: %w", err)
	}
	return result, nil
}

type rowScanner interface {
	Scan(...any) error
}

func scanProduct(rows *sql.Rows) (product.Product, error) {
	return scanProductRow(rows)
}

func scanProductRow(row rowScanner) (product.Product, error) {
	var result product.Product
	var defaultUnitCode, archivedAt sql.NullString
	var createdAt, updatedAt string
	if err := row.Scan(
		&result.ID, &result.HouseholdID, &result.Name, &result.NormalizedName,
		&defaultUnitCode, &archivedAt, &createdAt, &updatedAt,
	); err != nil {
		return product.Product{}, err
	}
	if defaultUnitCode.Valid && defaultUnitCode.String != "" {
		result.DefaultUnitCode = &defaultUnitCode.String
	}
	var err error
	result.ArchivedAt, err = nullableTimestamp(archivedAt)
	if err != nil {
		return product.Product{}, fmt.Errorf("parse product archived_at: %w", err)
	}
	result.CreatedAt, err = parseTimestamp(createdAt)
	if err != nil {
		return product.Product{}, fmt.Errorf("parse product created_at: %w", err)
	}
	result.UpdatedAt, err = parseTimestamp(updatedAt)
	if err != nil {
		return product.Product{}, fmt.Errorf("parse product updated_at: %w", err)
	}
	return result, nil
}

func timestampValue(value time.Time) string {
	return value.UTC().Format(time.RFC3339Nano)
}

func mapProductWriteError(err error) error {
	lower := strings.ToLower(err.Error())
	if strings.Contains(lower, "unique constraint failed: products.household_id, products.normalized_name") {
		return product.ErrDuplicate
	}
	return err
}
