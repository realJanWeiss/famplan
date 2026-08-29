// Package auth contains authentication models, password handling, JWTs, and
// the service used by both HTTP transports.
package auth

import (
	"context"
	"errors"
	"time"
)

var (
	ErrInvalidCredentials       = errors.New("invalid credentials")
	ErrInvalidToken             = errors.New("invalid token")
	ErrMembershipNotFound       = errors.New("household membership not found")
	ErrNoHousehold              = errors.New("user does not belong to a household")
	ErrHouseholdSelectionNeeded = errors.New("a household must be selected")
	ErrUserNotFound             = errors.New("user not found")
)

// User is the public representation of an account. Password hashes are kept
// on UserRecord and never leave the auth service.
type User struct {
	ID          int64
	Username    string
	DisplayName string
	DisabledAt  *time.Time
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

type UserRecord struct {
	User
	PasswordHash string
}

type Membership struct {
	ID                int64
	HouseholdID       int64
	UserID            int64
	Role              string
	HouseholdName     string
	HouseholdTimezone string
}

// Identity is the authenticated request principal. HouseholdID is always
// selected at login and is the scope used by household-owned features.
type Identity struct {
	UserID            int64
	MemberID          int64
	HouseholdID       int64
	Username          string
	DisplayName       string
	Role              string
	HouseholdName     string
	HouseholdTimezone string
}

type Repository interface {
	FindUserByUsername(context.Context, string) (UserRecord, error)
	FindUserByID(context.Context, int64) (UserRecord, error)
	ListMemberships(context.Context, int64) ([]Membership, error)
	FindMembership(context.Context, int64, int64) (Membership, error)
}

type PasswordVerifier interface {
	Verify(string, string) bool
}

type PasswordHasher interface {
	PasswordVerifier
	Hash(string) (string, error)
}
