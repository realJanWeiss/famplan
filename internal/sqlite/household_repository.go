package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"famplan/internal/household"
)

type HouseholdRepository struct {
	db *sql.DB
}

func NewHouseholdRepository(db *sql.DB) *HouseholdRepository {
	return &HouseholdRepository{db: db}
}

func (r *HouseholdRepository) FindByID(ctx context.Context, householdID int64) (household.Household, error) {
	var result household.Household
	err := r.db.QueryRowContext(ctx, `SELECT id, name, timezone FROM households WHERE id = ?`, householdID).Scan(
		&result.ID, &result.Name, &result.Timezone,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return household.Household{}, household.ErrNotFound
	}
	if err != nil {
		return household.Household{}, fmt.Errorf("query household: %w", err)
	}
	return result, nil
}

func (r *HouseholdRepository) ListMembers(ctx context.Context, householdID int64) ([]household.Member, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT hm.id, hm.household_id, hm.user_id, u.username, u.display_name, hm.role
		FROM household_members hm
		JOIN users u ON u.id = hm.user_id
		WHERE hm.household_id = ?
		ORDER BY hm.id`, householdID)
	if err != nil {
		return nil, fmt.Errorf("query household members: %w", err)
	}
	return collectRows(rows, "household member", func(rows *sql.Rows) (household.Member, error) {
		var member household.Member
		if err := rows.Scan(&member.ID, &member.HouseholdID, &member.UserID, &member.Username, &member.DisplayName, &member.Role); err != nil {
			return household.Member{}, err
		}
		return member, nil
	})
}
