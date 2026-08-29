package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"time"

	"famplan/internal/auth"
	"famplan/internal/household"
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

func collectRows[T any](rows *sql.Rows, itemName string, scan func(*sql.Rows) (T, error)) (items []T, err error) {
	defer func() {
		if closeErr := rows.Close(); closeErr != nil && err == nil {
			err = fmt.Errorf("close %s rows: %w", itemName, closeErr)
		}
	}()

	for rows.Next() {
		item, scanErr := scan(rows)
		if scanErr != nil {
			return nil, fmt.Errorf("scan %s: %w", itemName, scanErr)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate %s rows: %w", itemName, err)
	}
	return items, nil
}

func parseTimestamp(value string) (time.Time, error) {
	parsed, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return time.Time{}, err
	}
	return parsed, nil
}

func nullableTimestamp(value sql.NullString) (*time.Time, error) {
	if !value.Valid || value.String == "" {
		return nil, nil
	}
	parsed, err := parseTimestamp(value.String)
	if err != nil {
		return nil, err
	}
	return &parsed, nil
}
