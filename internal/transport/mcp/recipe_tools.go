package mcptransport

import (
	"context"
	"encoding/json"
	"errors"

	"famplan/internal/auth"
	"famplan/internal/recipe"
	"github.com/modelcontextprotocol/go-sdk/mcp"
)

func recipeIdentity(ctx context.Context, service *recipe.Service) (auth.Identity, error) {
	identity, ok := auth.IdentityFromContext(ctx)
	if !ok || service == nil {
		return auth.Identity{}, &authenticationError{}
	}
	return identity, nil
}

func registerListRecipesTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "list_recipes", Description: "List the recipes in the authenticated household.",
	}, func(ctx context.Context, _ *mcp.CallToolRequest, _ struct{}) (*mcp.CallToolResult, any, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, nil, err
		}
		items, err := service.List(ctx, identity.HouseholdID)
		if err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"recipes": items}, nil
	})
}

func registerGetRecipeTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "get_recipe", Description: "Get a recipe, its ordered ingredients and steps, and member reviews.", InputSchema: recipeIDSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input recipeIDInput) (*mcp.CallToolResult, recipe.Recipe, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, recipe.Recipe{}, err
		}
		item, err := service.Get(ctx, identity.HouseholdID, input.id())
		return nil, item, err
	})
}

func registerCreateRecipeTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "create_recipe", Description: "Create a household recipe with ordered ingredients and preparation steps.", InputSchema: createRecipeSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input createRecipeInput) (*mcp.CallToolResult, recipe.Recipe, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, recipe.Recipe{}, err
		}
		item, err := service.Create(ctx, identity.HouseholdID, identity.MemberID, recipe.Input{
			Name: input.Name, Description: input.Description, Servings: input.Servings,
			Ingredients: convertIngredients(input.Ingredients), Steps: convertSteps(input.Steps),
		})
		return nil, item, err
	})
}

func registerUpdateRecipeTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "update_recipe", Description: "Update supplied fields of a household recipe; collections replace their ordered contents.", InputSchema: updateRecipeSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input updateRecipeInput) (*mcp.CallToolResult, recipe.Recipe, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, recipe.Recipe{}, err
		}
		patch, err := parseMCPRecipePatch(input)
		if err != nil {
			return nil, recipe.Recipe{}, err
		}
		item, err := service.UpdatePatch(ctx, identity.HouseholdID, input.id(), patch)
		return nil, item, err
	})
}

func registerDeleteRecipeTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "delete_recipe", Description: "Permanently delete a recipe, including its ingredients, steps, reviews, and meal plan items.", InputSchema: recipeIDSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input recipeIDInput) (*mcp.CallToolResult, any, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, nil, err
		}
		if err := service.Delete(ctx, identity.HouseholdID, input.id()); err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"deleted": true, "recipe_id": input.id()}, nil
	})
}

func registerReviewRecipeTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "review_recipe", Description: "Add or update the authenticated member's 1-to-5 star review for a recipe.", InputSchema: reviewRecipeSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input reviewRecipeInput) (*mcp.CallToolResult, recipe.Review, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, recipe.Review{}, err
		}
		item, err := service.Review(ctx, identity.HouseholdID, identity.MemberID, input.id(), recipe.ReviewInput{
			Rating: input.Rating, Comment: input.Comment,
		})
		return nil, item, err
	})
}

func registerDeleteRecipeReviewTool(server *mcp.Server, service *recipe.Service) {
	mcp.AddTool(server, &mcp.Tool{
		Name: "delete_recipe_review", Description: "Delete the authenticated member's review for a recipe.", InputSchema: recipeIDSchema,
	}, func(ctx context.Context, _ *mcp.CallToolRequest, input recipeIDInput) (*mcp.CallToolResult, any, error) {
		identity, err := recipeIdentity(ctx, service)
		if err != nil {
			return nil, nil, err
		}
		if err := service.DeleteReview(ctx, identity.HouseholdID, identity.MemberID, input.id()); err != nil {
			return nil, nil, err
		}
		return nil, map[string]any{"deleted": true, "recipe_id": input.id()}, nil
	})
}

func convertIngredients(inputs []recipeIngredientInput) []recipe.IngredientInput {
	items := make([]recipe.IngredientInput, 0, len(inputs))
	for _, input := range inputs {
		quantity := input.QuantityValue
		if quantity == nil {
			quantity = input.Quantity
		}
		unitCode := input.UnitCode
		if unitCode == nil {
			unitCode = input.Unit
		}
		items = append(items, recipe.IngredientInput{
			ProductID: input.ProductID, QuantityValue: quantity, UnitCode: unitCode,
			Optional: input.Optional, Note: input.Note,
		})
	}
	return items
}

func convertSteps(inputs []recipeStepInput) []recipe.StepInput {
	items := make([]recipe.StepInput, 0, len(inputs))
	for _, input := range inputs {
		items = append(items, recipe.StepInput{Instruction: input.Instruction})
	}
	return items
}

func parseMCPRecipePatch(input updateRecipeInput) (recipe.Patch, error) {
	var description *string
	var err error
	if len(input.Description) > 0 {
		description, err = requestedMCPOptionalString(input.Description)
		if err != nil {
			return recipe.Patch{}, errors.New("description must be a string or null")
		}
	}
	patch := recipe.Patch{
		Name: input.Name, Description: description, DescriptionSet: len(input.Description) > 0,
		Servings: input.Servings,
	}
	if len(input.Ingredients) > 0 {
		patch.IngredientsSet = true
		if string(input.Ingredients) == "null" {
			patch.Ingredients = []recipe.IngredientInput{}
		} else {
			var ingredients []recipeIngredientInput
			if err := json.Unmarshal(input.Ingredients, &ingredients); err != nil {
				return recipe.Patch{}, errors.New("ingredients must be an array")
			}
			patch.Ingredients = convertIngredients(ingredients)
		}
	}
	if len(input.Steps) > 0 {
		patch.StepsSet = true
		if string(input.Steps) == "null" {
			patch.Steps = []recipe.StepInput{}
		} else {
			var steps []recipeStepInput
			if err := json.Unmarshal(input.Steps, &steps); err != nil {
				return recipe.Patch{}, errors.New("steps must be an array")
			}
			patch.Steps = convertSteps(steps)
		}
	}
	return patch, nil
}

func requestedMCPOptionalString(raw json.RawMessage) (*string, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return nil, err
	}
	return &value, nil
}
