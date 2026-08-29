package auth

import (
	"context"
	"errors"
	"fmt"
	"strings"
)

type LoginInput struct {
	Username    string
	Password    string
	HouseholdID *int64
}

type LoginResult struct {
	Token    string
	Identity Identity
}

type Service struct {
	repository Repository
	passwords  PasswordVerifier
	tokens     *TokenManager
}

func NewService(repository Repository, passwords PasswordVerifier, tokens *TokenManager) (*Service, error) {
	if repository == nil {
		return nil, fmt.Errorf("auth repository is required")
	}
	if passwords == nil {
		return nil, fmt.Errorf("password hasher is required")
	}
	if tokens == nil {
		return nil, fmt.Errorf("JWT manager is required")
	}
	return &Service{repository: repository, passwords: passwords, tokens: tokens}, nil
}

func (s *Service) Login(ctx context.Context, input LoginInput) (LoginResult, error) {
	username := strings.TrimSpace(input.Username)
	if username == "" || input.Password == "" {
		return LoginResult{}, ErrInvalidCredentials
	}
	user, err := s.repository.FindUserByUsername(ctx, username)
	if err != nil {
		if errors.Is(err, ErrUserNotFound) {
			return LoginResult{}, ErrInvalidCredentials
		}
		return LoginResult{}, fmt.Errorf("find user: %w", err)
	}
	if user.DisabledAt != nil || !s.passwords.Verify(input.Password, user.PasswordHash) {
		return LoginResult{}, ErrInvalidCredentials
	}
	memberships, err := s.repository.ListMemberships(ctx, user.ID)
	if err != nil {
		return LoginResult{}, fmt.Errorf("list memberships: %w", err)
	}
	if len(memberships) == 0 {
		return LoginResult{}, ErrNoHousehold
	}
	membership, err := chooseMembership(memberships, input.HouseholdID)
	if err != nil {
		return LoginResult{}, err
	}
	identity := identityFor(user.User, membership)
	token, err := s.tokens.Issue(Claims{UserID: identity.UserID, MemberID: identity.MemberID, HouseholdID: identity.HouseholdID})
	if err != nil {
		return LoginResult{}, fmt.Errorf("issue JWT: %w", err)
	}
	return LoginResult{Token: token, Identity: identity}, nil
}

func (s *Service) Authenticate(ctx context.Context, token string) (Identity, error) {
	claims, err := s.tokens.Parse(strings.TrimSpace(token))
	if err != nil {
		return Identity{}, ErrInvalidToken
	}
	user, err := s.repository.FindUserByID(ctx, claims.UserID)
	if err != nil {
		return Identity{}, ErrInvalidToken
	}
	if user.DisabledAt != nil {
		return Identity{}, ErrInvalidToken
	}
	membership, err := s.repository.FindMembership(ctx, claims.UserID, claims.HouseholdID)
	if err != nil || membership.ID != claims.MemberID {
		return Identity{}, ErrInvalidToken
	}
	return identityFor(user.User, membership), nil
}

func chooseMembership(memberships []Membership, householdID *int64) (Membership, error) {
	if householdID != nil {
		for _, membership := range memberships {
			if membership.HouseholdID == *householdID {
				return membership, nil
			}
		}
		return Membership{}, ErrMembershipNotFound
	}
	if len(memberships) != 1 {
		return Membership{}, ErrHouseholdSelectionNeeded
	}
	return memberships[0], nil
}

func identityFor(user User, membership Membership) Identity {
	return Identity{
		UserID:            user.ID,
		MemberID:          membership.ID,
		HouseholdID:       membership.HouseholdID,
		Username:          user.Username,
		DisplayName:       user.DisplayName,
		Role:              membership.Role,
		HouseholdName:     membership.HouseholdName,
		HouseholdTimezone: membership.HouseholdTimezone,
	}
}
