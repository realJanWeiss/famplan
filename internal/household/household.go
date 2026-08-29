// Package household contains household and membership behavior.
package household

import (
	"context"
	"errors"
	"fmt"
)

var ErrNotFound = errors.New("household not found")

type Household struct {
	ID       int64
	Name     string
	Timezone string
}

type Member struct {
	ID          int64
	HouseholdID int64
	UserID      int64
	Username    string
	DisplayName string
	Role        string
}

type Repository interface {
	FindByID(context.Context, int64) (Household, error)
	ListMembers(context.Context, int64) ([]Member, error)
}

type Service struct {
	repository Repository
}

func NewService(repository Repository) (*Service, error) {
	if repository == nil {
		return nil, fmt.Errorf("household repository is required")
	}
	return &Service{repository: repository}, nil
}

func (s *Service) Get(ctx context.Context, householdID int64) (Household, error) {
	if householdID <= 0 {
		return Household{}, ErrNotFound
	}
	household, err := s.repository.FindByID(ctx, householdID)
	if err != nil {
		return Household{}, fmt.Errorf("find household: %w", err)
	}
	return household, nil
}

func (s *Service) Members(ctx context.Context, householdID int64) ([]Member, error) {
	if householdID <= 0 {
		return nil, ErrNotFound
	}
	members, err := s.repository.ListMembers(ctx, householdID)
	if err != nil {
		return nil, fmt.Errorf("list household members: %w", err)
	}
	return members, nil
}
