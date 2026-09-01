import {
  addProduct,
  archiveProductByID,
  editProduct,
  getProducts,
  getUnits,
} from "../features/products/server";
import {
  addRecipe,
  editRecipe,
  getRecipeByID,
  getRecipes,
  removeRecipe,
  removeRecipeReview,
  saveRecipeReview,
} from "../features/recipes/server";
import type { Product, Unit } from "../features/products/service";
import type { Recipe, RecipeInput } from "../features/recipes/service";
import { getMe } from "../features/auth/server";

export type User = {
  id: string;
  username: string;
  display_name: string;
};

export type Household = {
  id: number;
  name: string;
  timezone: string;
  member_id?: number;
  role?: string;
};

export type Membership = {
  id: number;
  role: string;
};

export type MeResponse = {
  user: User;
  household: Household;
  membership: Membership;
};

export type { Product, Recipe, RecipeInput, Unit };

// Keep the old feature function signatures while the UI migrates. The token
// argument is ignored: Better Auth now owns an HttpOnly session cookie.
export function currentUser(_token?: string) {
  return getMe();
}

export function listUnits(_token?: string) {
  return getUnits();
}

export function listProducts(_token: string | undefined, includeArchived = false) {
  return getProducts({ data: { includeArchived } });
}

export function createProduct(
  _token: string | undefined,
  input: { name: string; default_unit_code: string | null },
) {
  return addProduct({ data: input });
}

export function updateProduct(
  _token: string | undefined,
  productID: number,
  input: { name: string; default_unit_code: string | null },
) {
  return editProduct({ data: { productID, ...input } });
}

export function archiveProduct(_token: string | undefined, productID: number) {
  return archiveProductByID({ data: { productID } });
}

export function listRecipes(_token?: string) {
  return getRecipes();
}

export function getRecipe(_token: string | undefined, recipeID: number) {
  return getRecipeByID({ data: { recipeID } });
}

export function createRecipe(_token: string | undefined, input: RecipeInput) {
  return addRecipe({ data: input });
}

export function updateRecipe(_token: string | undefined, recipeID: number, input: RecipeInput) {
  return editRecipe({ data: { recipeID, ...input } });
}

export function deleteRecipe(_token: string | undefined, recipeID: number) {
  return removeRecipe({ data: { recipeID } }).then(() => undefined);
}

export function reviewRecipe(
  _token: string | undefined,
  recipeID: number,
  input: { rating: number; comment: string | null },
) {
  return saveRecipeReview({ data: { recipeID, ...input } });
}

export function deleteRecipeReview(_token: string | undefined, recipeID: number) {
  return removeRecipeReview({ data: { recipeID } }).then(() => undefined);
}

export type { Product as ProductModel, Recipe as RecipeModel, Unit as UnitModel };
