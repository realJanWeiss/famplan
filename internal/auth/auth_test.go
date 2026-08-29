package auth

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestArgon2idPasswordHasher(t *testing.T) {
	hasher := Argon2idPasswordHasher{Memory: 8 * 1024, Iterations: 1, Parallelism: 1, SaltLength: 16, KeyLength: 32}
	hash, err := hasher.Hash("correct horse battery staple")
	if err != nil {
		t.Fatalf("Hash() error = %v", err)
	}
	if len(hash) == 0 || hash[:9] != "$argon2id" {
		t.Fatalf("Hash() = %q, want an Argon2id PHC string", hash)
	}
	if !hasher.Verify("correct horse battery staple", hash) {
		t.Fatal("Verify() rejected the original password")
	}
	if hasher.Verify("wrong password", hash) {
		t.Fatal("Verify() accepted the wrong password")
	}
	if hasher.Verify("correct horse battery staple", "not a PHC string") {
		t.Fatal("Verify() accepted a malformed hash")
	}
}

func TestTokenManagerIssueAndExpiry(t *testing.T) {
	now := time.Date(2026, 8, 29, 12, 0, 0, 0, time.UTC)
	manager, err := NewTokenManagerWithClock("test-secret", time.Hour, func() time.Time { return now })
	if err != nil {
		t.Fatalf("NewTokenManagerWithClock() error = %v", err)
	}
	token, err := manager.Issue(Claims{UserID: 7, MemberID: 8, HouseholdID: 9})
	if err != nil {
		t.Fatalf("Issue() error = %v", err)
	}
	claims, err := manager.Parse(token)
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}
	if claims.UserID != 7 || claims.MemberID != 8 || claims.HouseholdID != 9 || !claims.ExpiresAt.Equal(now.Add(time.Hour)) {
		t.Fatalf("Parse() claims = %+v", claims)
	}
	now = now.Add(time.Hour)
	if _, err := manager.Parse(token); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("expired token error = %v, want ErrInvalidToken", err)
	}
	if _, err := manager.Parse(token + "tampered"); !errors.Is(err, ErrInvalidToken) {
		t.Fatalf("tampered token error = %v, want ErrInvalidToken", err)
	}
}

type fakeRepository struct {
	user        UserRecord
	membership  Membership
	findByIDErr error
}

func (r fakeRepository) FindUserByUsername(context.Context, string) (UserRecord, error) {
	return r.user, nil
}

func (r fakeRepository) FindUserByID(context.Context, int64) (UserRecord, error) {
	if r.findByIDErr != nil {
		return UserRecord{}, r.findByIDErr
	}
	return r.user, nil
}

func (r fakeRepository) ListMemberships(context.Context, int64) ([]Membership, error) {
	return []Membership{r.membership}, nil
}

func (r fakeRepository) FindMembership(context.Context, int64, int64) (Membership, error) {
	return r.membership, nil
}

func TestServiceLoginAndAuthenticate(t *testing.T) {
	hasher := Argon2idPasswordHasher{Memory: 8 * 1024, Iterations: 1, Parallelism: 1, SaltLength: 16, KeyLength: 32}
	hash, err := hasher.Hash("secret")
	if err != nil {
		t.Fatalf("Hash() error = %v", err)
	}
	repository := fakeRepository{
		user:       UserRecord{User: User{ID: 1, Username: "alice", DisplayName: "Alice"}, PasswordHash: hash},
		membership: Membership{ID: 2, UserID: 1, HouseholdID: 3, Role: "admin", HouseholdName: "Home", HouseholdTimezone: "Europe/Vienna"},
	}
	manager, err := NewTokenManager("test-secret", time.Hour)
	if err != nil {
		t.Fatalf("NewTokenManager() error = %v", err)
	}
	service, err := NewService(repository, hasher, manager)
	if err != nil {
		t.Fatalf("NewService() error = %v", err)
	}
	result, err := service.Login(context.Background(), LoginInput{Username: " alice ", Password: "secret"})
	if err != nil {
		t.Fatalf("Login() error = %v", err)
	}
	if result.Identity.UserID != 1 || result.Identity.HouseholdID != 3 {
		t.Fatalf("Login() identity = %+v", result.Identity)
	}
	identity, err := service.Authenticate(context.Background(), result.Token)
	if err != nil {
		t.Fatalf("Authenticate() error = %v", err)
	}
	if identity.Username != "alice" || identity.MemberID != 2 {
		t.Fatalf("Authenticate() identity = %+v", identity)
	}
	if _, err := service.Login(context.Background(), LoginInput{Username: "alice", Password: "wrong"}); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("wrong password error = %v, want ErrInvalidCredentials", err)
	}
}
