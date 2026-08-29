// Package product contains household product and unit behavior.
package product

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
)

var (
	ErrNotFound         = errors.New("product not found")
	ErrDuplicate        = errors.New("product already exists")
	ErrInvalidName      = errors.New("product name must not be empty")
	ErrUnitNotFound     = errors.New("unit not found")
	ErrInvalidHousehold = errors.New("household is required")
)

type Unit struct {
	Code           string  `json:"code"`
	Name           string  `json:"name"`
	Symbol         string  `json:"symbol"`
	Dimension      string  `json:"dimension"`
	BaseMultiplier float64 `json:"base_multiplier"`
}

type Product struct {
	ID              int64      `json:"id"`
	HouseholdID     int64      `json:"household_id"`
	Name            string     `json:"name"`
	NormalizedName  string     `json:"normalized_name"`
	DefaultUnitCode *string    `json:"default_unit_code"`
	ArchivedAt      *time.Time `json:"archived_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

type ProductInput struct {
	Name            string
	DefaultUnitCode string
}

// ProductPatch represents the fields accepted by an update. The boolean is
// needed because null clears the unit while an omitted field retains it.
type ProductPatch struct {
	Name               *string
	DefaultUnitCode    string
	DefaultUnitCodeSet bool
}

type Repository interface {
	ListUnits(context.Context) ([]Unit, error)
	FindUnit(context.Context, string) (Unit, error)
	ListProducts(context.Context, int64, bool) ([]Product, error)
	FindProduct(context.Context, int64, int64) (Product, error)
	CreateProduct(context.Context, int64, string, string, *string, time.Time) (Product, error)
	UpdateProduct(context.Context, int64, int64, string, string, *string, time.Time) (Product, error)
	ArchiveProduct(context.Context, int64, int64, time.Time) (Product, error)
}

type Service struct {
	repository Repository
	now        func() time.Time
}

func NewService(repository Repository) (*Service, error) {
	return NewServiceWithClock(repository, time.Now)
}

func NewServiceWithClock(repository Repository, now func() time.Time) (*Service, error) {
	if repository == nil {
		return nil, fmt.Errorf("product repository is required")
	}
	if now == nil {
		now = time.Now
	}
	return &Service{repository: repository, now: now}, nil
}

func (s *Service) Units(ctx context.Context) ([]Unit, error) {
	units, err := s.repository.ListUnits(ctx)
	if err != nil {
		return nil, fmt.Errorf("list units: %w", err)
	}
	if units == nil {
		units = []Unit{}
	}
	return units, nil
}

func (s *Service) List(ctx context.Context, householdID int64, includeArchived bool) ([]Product, error) {
	if householdID <= 0 {
		return nil, ErrInvalidHousehold
	}
	products, err := s.repository.ListProducts(ctx, householdID, includeArchived)
	if err != nil {
		return nil, fmt.Errorf("list products: %w", err)
	}
	if products == nil {
		products = []Product{}
	}
	return products, nil
}

func (s *Service) Get(ctx context.Context, householdID, productID int64) (Product, error) {
	if householdID <= 0 || productID <= 0 {
		return Product{}, ErrNotFound
	}
	result, err := s.repository.FindProduct(ctx, householdID, productID)
	if err != nil {
		return Product{}, fmt.Errorf("find product: %w", err)
	}
	return result, nil
}

func (s *Service) Create(ctx context.Context, householdID int64, input ProductInput) (Product, error) {
	if householdID <= 0 {
		return Product{}, ErrInvalidHousehold
	}
	name := cleanName(input.Name)
	if name == "" {
		return Product{}, ErrInvalidName
	}
	defaultUnitCode, err := s.validateUnit(ctx, input.DefaultUnitCode)
	if err != nil {
		return Product{}, err
	}
	result, err := s.repository.CreateProduct(ctx, householdID, name, NormalizeName(name), defaultUnitCode, s.now().UTC())
	if errors.Is(err, ErrDuplicate) {
		return Product{}, ErrDuplicate
	}
	if err != nil {
		return Product{}, fmt.Errorf("create product: %w", err)
	}
	return result, nil
}

// Update replaces the product fields supplied by callers that already have a
// complete ProductInput.
func (s *Service) Update(ctx context.Context, householdID, productID int64, input ProductInput) (Product, error) {
	return s.update(ctx, householdID, productID, input.Name, input.DefaultUnitCode)
}

// UpdatePatch merges an HTTP/MCP patch with the stored product before saving.
func (s *Service) UpdatePatch(ctx context.Context, householdID, productID int64, patch ProductPatch) (Product, error) {
	if householdID <= 0 {
		return Product{}, ErrInvalidHousehold
	}
	if productID <= 0 {
		return Product{}, ErrNotFound
	}
	current, err := s.Get(ctx, householdID, productID)
	if err != nil {
		return Product{}, err
	}
	name := current.Name
	if patch.Name != nil {
		name = *patch.Name
	}
	defaultUnitCode := ""
	if current.DefaultUnitCode != nil {
		defaultUnitCode = *current.DefaultUnitCode
	}
	if patch.DefaultUnitCodeSet {
		defaultUnitCode = patch.DefaultUnitCode
	}
	return s.update(ctx, householdID, productID, name, defaultUnitCode)
}

func (s *Service) update(ctx context.Context, householdID, productID int64, inputName, inputUnitCode string) (Product, error) {
	if householdID <= 0 {
		return Product{}, ErrInvalidHousehold
	}
	if productID <= 0 {
		return Product{}, ErrNotFound
	}
	name := cleanName(inputName)
	if name == "" {
		return Product{}, ErrInvalidName
	}
	validatedUnitCode, err := s.validateUnit(ctx, inputUnitCode)
	if err != nil {
		return Product{}, err
	}
	result, err := s.repository.UpdateProduct(ctx, householdID, productID, name, NormalizeName(name), validatedUnitCode, s.now().UTC())
	if errors.Is(err, ErrDuplicate) {
		return Product{}, ErrDuplicate
	}
	if err != nil {
		return Product{}, fmt.Errorf("update product: %w", err)
	}
	return result, nil
}

func (s *Service) Archive(ctx context.Context, householdID, productID int64) (Product, error) {
	if householdID <= 0 || productID <= 0 {
		return Product{}, ErrNotFound
	}
	result, err := s.repository.ArchiveProduct(ctx, householdID, productID, s.now().UTC())
	if err != nil {
		return Product{}, fmt.Errorf("archive product: %w", err)
	}
	return result, nil
}

func (s *Service) validateUnit(ctx context.Context, code string) (*string, error) {
	code = normalizeUnitCode(code)
	if code == "" {
		return nil, nil
	}
	if _, err := s.repository.FindUnit(ctx, code); err != nil {
		if errors.Is(err, ErrUnitNotFound) {
			return nil, ErrUnitNotFound
		}
		return nil, fmt.Errorf("find default unit: %w", err)
	}
	return &code, nil
}

func cleanName(name string) string {
	return strings.Join(strings.Fields(name), " ")
}

// NormalizeName returns the value used for household-scoped uniqueness. It is
// case-insensitive and treats runs of whitespace as a single space.
func NormalizeName(name string) string {
	return strings.ToLower(cleanName(name))
}

func normalizeUnitCode(code string) string {
	return strings.ToLower(strings.TrimSpace(code))
}
