package mcptransport

import (
	"context"

	"famplan/internal/auth"
	"famplan/internal/product"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func productIdentity(ctx context.Context, service *product.Service) (auth.Identity, error) {
	identity, ok := auth.IdentityFromContext(ctx)
	if !ok || service == nil {
		return auth.Identity{}, &authenticationError{}
	}
	return identity, nil
}

func registerListUnitsTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "list_units", Description: "List the seeded units available for products, recipes, inventory, and shopping.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
		if _, err := productIdentity(ctx, productService); err != nil {
			return nil, nil, err
		}
		units, err := productService.Units(ctx)
		if err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"units": units}, nil
	})
}

func registerListProductsTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "list_products", Description: "List products in the authenticated household. Archived products are hidden unless requested.",
		InputSchema: listProductsSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input listProductsInput) (*mcp.CallToolResult, any, error) {
		identity, err := productIdentity(ctx, productService)
		if err != nil {
			return nil, nil, err
		}
		products, err := productService.List(ctx, identity.HouseholdID, input.IncludeArchived)
		if err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"products": products}, nil
	})
}

func registerGetProductTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "get_product", Description: "Get one product from the authenticated household by ID.", InputSchema: productIDSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input productIDInput) (*mcp.CallToolResult, product.Product, error) {
		identity, err := productIdentity(ctx, productService)
		if err != nil {
			return nil, product.Product{}, err
		}
		item, err := productService.Get(ctx, identity.HouseholdID, input.id())
		return nil, item, err
	})
}

func registerCreateProductTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "create_product", Description: "Create a household product with an optional seeded default unit.", InputSchema: createProductSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input createProductInput) (*mcp.CallToolResult, product.Product, error) {
		identity, err := productIdentity(ctx, productService)
		if err != nil {
			return nil, product.Product{}, err
		}
		item, err := productService.Create(ctx, identity.HouseholdID, product.ProductInput{
			Name: input.Name, DefaultUnitCode: valueOrEmpty(input.DefaultUnitCode),
		})
		return nil, item, err
	})
}

func registerUpdateProductTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "update_product", Description: "Update a household product's name or default unit.", InputSchema: updateProductSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input updateProductInput) (*mcp.CallToolResult, product.Product, error) {
		identity, err := productIdentity(ctx, productService)
		if err != nil {
			return nil, product.Product{}, err
		}
		defaultUnitCode, err := requestedMCPUnitCode(input.DefaultUnitCode, "")
		if err != nil {
			return nil, product.Product{}, err
		}
		item, err := productService.UpdatePatch(ctx, identity.HouseholdID, input.id(), product.ProductPatch{
			Name: input.Name, DefaultUnitCode: defaultUnitCode, DefaultUnitCodeSet: len(input.DefaultUnitCode) > 0,
		})
		return nil, item, err
	})
}

func registerArchiveProductTool(server *mcp.Server, productService *product.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "archive_product", Description: "Archive a household product so it is hidden from the active product list.", InputSchema: productIDSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input productIDInput) (*mcp.CallToolResult, product.Product, error) {
		identity, err := productIdentity(ctx, productService)
		if err != nil {
			return nil, product.Product{}, err
		}
		item, err := productService.Archive(ctx, identity.HouseholdID, input.id())
		return nil, item, err
	})
}
