package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"famplan/internal/product"
)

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
