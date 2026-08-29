package sqlite

import (
	"context"
	"errors"
	"testing"
	"time"

	"famplan/internal/product"
)

func TestProductServicePersistsNormalizedProductsAndArchives(t *testing.T) {
	ctx := context.Background()
	service := newProductService(t, ctx)
	created := createTestProduct(t, ctx, service)
	assertNormalizedProduct(t, created)
	assertDuplicateProduct(t, ctx, service)
	assertCrossHouseholdProductIsHidden(t, ctx, service, created.ID)
	archiveTestProduct(t, ctx, service, created.ID)
	assertArchivedProductIsHiddenFromActiveList(t, ctx, service)
}

func newProductService(t *testing.T, ctx context.Context) *product.Service {
	t.Helper()
	db, err := Open(ctx, "file:famplan-products-test?mode=memory&cache=shared", true)
	if err != nil {
		t.Fatalf("Open() error = %v", err)
	}
	t.Cleanup(func() {
		if err := db.Close(); err != nil {
			t.Errorf("close test database: %v", err)
		}
	})
	if err := Seed(ctx, db); err != nil {
		t.Fatalf("Seed() error = %v", err)
	}

	now := time.Date(2026, 8, 29, 12, 0, 0, 0, time.UTC)
	service, err := product.NewServiceWithClock(NewProductRepository(db), func() time.Time { return now })
	if err != nil {
		t.Fatalf("NewService() error = %v", err)
	}
	return service
}

func createTestProduct(t *testing.T, ctx context.Context, service *product.Service) product.Product {
	t.Helper()
	created, err := service.Create(ctx, 1, product.ProductInput{Name: "  Olive   Oil ", DefaultUnitCode: " KG "})
	if err != nil {
		t.Fatalf("Create() error = %v", err)
	}
	return created
}

func assertNormalizedProduct(t *testing.T, created product.Product) {
	t.Helper()
	if created.Name != "Olive Oil" || created.NormalizedName != "olive oil" || created.DefaultUnitCode == nil || *created.DefaultUnitCode != "kg" {
		t.Fatalf("created product = %+v", created)
	}
}

func assertDuplicateProduct(t *testing.T, ctx context.Context, service *product.Service) {
	t.Helper()
	if _, err := service.Create(ctx, 1, product.ProductInput{Name: "olive oil"}); !errors.Is(err, product.ErrDuplicate) {
		t.Fatalf("duplicate Create() error = %v, want ErrDuplicate", err)
	}
}

func assertCrossHouseholdProductIsHidden(t *testing.T, ctx context.Context, service *product.Service, productID int64) {
	t.Helper()
	if _, err := service.Get(ctx, 99, productID); !errors.Is(err, product.ErrNotFound) {
		t.Fatalf("cross-household Get() error = %v, want ErrNotFound", err)
	}
}

func archiveTestProduct(t *testing.T, ctx context.Context, service *product.Service, productID int64) {
	t.Helper()
	if _, err := service.Archive(ctx, 1, productID); err != nil {
		t.Fatalf("Archive() error = %v", err)
	}
}

func assertArchivedProductIsHiddenFromActiveList(t *testing.T, ctx context.Context, service *product.Service) {
	t.Helper()
	active, err := service.List(ctx, 1, false)
	if err != nil {
		t.Fatalf("List(active) error = %v", err)
	}
	if len(active) != 0 {
		t.Fatalf("active products after archive = %d, want 0", len(active))
	}
	allProducts, err := service.List(ctx, 1, true)
	if err != nil {
		t.Fatalf("List(all) error = %v", err)
	}
	if len(allProducts) != 1 || allProducts[0].ArchivedAt == nil {
		t.Fatalf("all products after archive = %+v", allProducts)
	}
}
