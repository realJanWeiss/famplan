package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"

	"famplan/internal/auth"
)

type AuthRepository struct {
	db *sql.DB
}

func NewAuthRepository(db *sql.DB) *AuthRepository {
	return &AuthRepository{db: db}
}

func (r *AuthRepository) FindUserByUsername(ctx context.Context, username string) (auth.UserRecord, error) {
	return r.findUser(ctx, `
		SELECT id, username, display_name, password_hash, disabled_at, created_at, updated_at
		FROM users WHERE username = ?`, username)
}

func (r *AuthRepository) FindUserByID(ctx context.Context, userID int64) (auth.UserRecord, error) {
	return r.findUser(ctx, `
		SELECT id, username, display_name, password_hash, disabled_at, created_at, updated_at
		FROM users WHERE id = ?`, userID)
}

func (r *AuthRepository) findUser(ctx context.Context, query string, args ...any) (auth.UserRecord, error) {
	var record auth.UserRecord
	var disabledAt sql.NullString
	var createdAt, updatedAt string
	err := r.db.QueryRowContext(ctx, query, args...).Scan(
		&record.ID, &record.Username, &record.DisplayName, &record.PasswordHash,
		&disabledAt, &createdAt, &updatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.UserRecord{}, auth.ErrUserNotFound
	}
	if err != nil {
		return auth.UserRecord{}, fmt.Errorf("query user: %w", err)
	}
	record.DisabledAt, err = nullableTimestamp(disabledAt)
	if err != nil {
		return auth.UserRecord{}, fmt.Errorf("parse user disabled_at: %w", err)
	}
	record.CreatedAt, err = parseTimestamp(createdAt)
	if err != nil {
		return auth.UserRecord{}, fmt.Errorf("parse user created_at: %w", err)
	}
	record.UpdatedAt, err = parseTimestamp(updatedAt)
	if err != nil {
		return auth.UserRecord{}, fmt.Errorf("parse user updated_at: %w", err)
	}
	return record, nil
}

func (r *AuthRepository) ListMemberships(ctx context.Context, userID int64) ([]auth.Membership, error) {
	rows, err := r.db.QueryContext(ctx, `
		SELECT hm.id, hm.household_id, hm.user_id, hm.role, h.name, h.timezone
		FROM household_members hm
		JOIN households h ON h.id = hm.household_id
		WHERE hm.user_id = ?
		ORDER BY hm.household_id`, userID)
	if err != nil {
		return nil, fmt.Errorf("query memberships: %w", err)
	}
	return collectRows(rows, "membership", func(rows *sql.Rows) (auth.Membership, error) {
		var membership auth.Membership
		if err := rows.Scan(&membership.ID, &membership.HouseholdID, &membership.UserID, &membership.Role, &membership.HouseholdName, &membership.HouseholdTimezone); err != nil {
			return auth.Membership{}, err
		}
		return membership, nil
	})
}

func (r *AuthRepository) FindMembership(ctx context.Context, userID, householdID int64) (auth.Membership, error) {
	var membership auth.Membership
	err := r.db.QueryRowContext(ctx, `
		SELECT hm.id, hm.household_id, hm.user_id, hm.role, h.name, h.timezone
		FROM household_members hm
		JOIN households h ON h.id = hm.household_id
		WHERE hm.user_id = ? AND hm.household_id = ?`, userID, householdID).Scan(
		&membership.ID, &membership.HouseholdID, &membership.UserID, &membership.Role,
		&membership.HouseholdName, &membership.HouseholdTimezone,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.Membership{}, auth.ErrMembershipNotFound
	}
	if err != nil {
		return auth.Membership{}, fmt.Errorf("query membership: %w", err)
	}
	return membership, nil
}
