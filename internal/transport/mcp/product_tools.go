package mcptransport

import (
	"context"

	"famplan/internal/auth"
	"famplan/internal/product"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func registerListUnitsTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "list_units",
		Description: "List the seeded units available for products, recipes, inventory, and shopping.",
		InputSchema: emptyObjectSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		if _, ok := auth.IdentityFromContext(ctx); !ok || productService == nil {
			return nil, &authenticationError{}
		}
		units, err := productService.Units(ctx)
		if err != nil {
			return productToolError(err)
		}
		response := make([]mcpUnit, 0, len(units))
		for _, unit := range units {
			response = append(response, mcpUnit{
				Code: unit.Code, Name: unit.Name, Symbol: unit.Symbol, Dimension: unit.Dimension,
				BaseMultiplier: unit.BaseMultiplier,
			})
		}
		return jsonToolResult(map[string]any{"units": response})
	})
}

func registerListProductsTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "list_products",
		Description: "List products in the authenticated household. Archived products are hidden unless requested.",
		InputSchema: listProductsSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input listProductsInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		products, err := productService.List(ctx, identity.HouseholdID, input.IncludeArchived)
		if err != nil {
			return productToolError(err)
		}
		response := make([]mcpProduct, 0, len(products))
		for _, item := range products {
			response = append(response, mcpProductJSON(item))
		}
		return jsonToolResult(map[string]any{"products": response})
	})
}

func registerGetProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "get_product",
		Description: "Get one product from the authenticated household by ID.",
		InputSchema: productIDSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input productIDInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Get(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerCreateProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "create_product",
		Description: "Create a household product with an optional seeded default unit.",
		InputSchema: createProductSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input createProductInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Create(ctx, identity.HouseholdID, product.ProductInput{
			Name: input.Name, DefaultUnitCode: valueOrEmpty(input.DefaultUnitCode),
		})
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerUpdateProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "update_product",
		Description: "Update a household product's name or default unit.",
		InputSchema: updateProductSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input updateProductInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		current, err := productService.Get(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		name := current.Name
		if input.Name != nil {
			name = *input.Name
		}
		defaultUnitCode := ""
		if current.DefaultUnitCode != nil {
			defaultUnitCode = *current.DefaultUnitCode
		}
		defaultUnitCode, err = requestedMCPUnitCode(input.DefaultUnitCode, defaultUnitCode)
		if err != nil {
			return productToolError(err)
		}
		item, err := productService.Update(ctx, identity.HouseholdID, input.id(), product.ProductInput{
			Name: name, DefaultUnitCode: defaultUnitCode,
		})
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}

func registerArchiveProductTool(server *mcp.Server, productService *product.Service) {
	server.AddTool(&mcp.Tool{
		Name:        "archive_product",
		Description: "Archive a household product so it is hidden from the active product list.",
		InputSchema: productIDSchema,
	}, func(ctx context.Context, request *mcp.CallToolRequest) (*mcp.CallToolResult, error) {
		identity, ok := auth.IdentityFromContext(ctx)
		if !ok || productService == nil {
			return nil, &authenticationError{}
		}
		var input productIDInput
		if err := decodeArguments(request, &input); err != nil {
			return productToolError(err)
		}
		item, err := productService.Archive(ctx, identity.HouseholdID, input.id())
		if err != nil {
			return productToolError(err)
		}
		return jsonToolResult(mcpProductJSON(item))
	})
}
