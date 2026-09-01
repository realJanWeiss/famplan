export type User = {
  id: number;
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

export type LoginResponse = {
  token: string;
  access_token: string;
  token_type: string;
  user: User;
  household: Household;
};

export type Unit = {
  code: string;
  name: string;
  symbol: string;
  dimension: "mass" | "volume" | "count";
  base_multiplier: number;
};

export type Product = {
  id: number;
  household_id: number;
  name: string;
  normalized_name: string;
  default_unit_code: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
};

export type RecipeIngredient = {
  id: number;
  recipe_id: number;
  product_id: number;
  product_name: string;
  position: number;
  quantity_value: number | null;
  unit_code: string | null;
  optional: boolean;
  note: string | null;
};

export type RecipeStep = {
  id: number;
  recipe_id: number;
  position: number;
  instruction: string;
};

export type RecipeReview = {
  id: number;
  recipe_id: number;
  member_id: number;
  member_name: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
};

export type Recipe = {
  id: number;
  household_id: number;
  name: string;
  description: string | null;
  servings: number;
  created_by_member_id: number | null;
  ingredients: RecipeIngredient[];
  steps: RecipeStep[];
  reviews: RecipeReview[];
  created_at: string;
  updated_at: string;
};

export type RecipeIngredientInput = {
  product_id: number;
  quantity_value: number | null;
  unit_code: string | null;
  optional: boolean;
  note: string | null;
};

export type RecipeStepInput = {
  instruction: string;
};

export type RecipeInput = {
  name: string;
  description: string | null;
  servings: number;
  ingredients: RecipeIngredientInput[];
  steps: RecipeStepInput[];
};

const tokenStorageKey = "famplan.jwt";

export function storedToken(): string | null {
  return window.localStorage.getItem(tokenStorageKey);
}

export function storeToken(token: string) {
  window.localStorage.setItem(tokenStorageKey, token);
}

export function removeStoredToken() {
  window.localStorage.removeItem(tokenStorageKey);
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`/api${path}`, { ...init, headers });
  if (!response.ok) {
    let message = `Request failed with ${response.status}`;
    try {
      const error = (await response.json()) as { error?: string };
      if (error.error) {
        message = error.error;
      }
    } catch {
      // Keep the status-based message when the server did not return JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return response.json() as Promise<T>;
}

export function login(username: string, password: string) {
  return request<LoginResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function currentUser(token: string) {
  return request<MeResponse>("/me", {}, token);
}

export function listUnits(token: string) {
  return request<{ units: Unit[] }>("/units", {}, token);
}

export function listProducts(token: string, includeArchived = false) {
  const query = includeArchived ? "?include_archived=true" : "";
  return request<{ products: Product[] }>(`/products${query}`, {}, token);
}

export function createProduct(
  token: string,
  input: { name: string; default_unit_code: string | null },
) {
  return request<Product>(
    "/products",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function updateProduct(
  token: string,
  productID: number,
  input: { name: string; default_unit_code: string | null },
) {
  return request<Product>(
    `/products/${productID}`,
    {
      method: "PUT",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function archiveProduct(token: string, productID: number) {
  return request<Product>(`/products/${productID}/archive`, { method: "POST" }, token);
}

export function listRecipes(token: string) {
  return request<{ recipes: Recipe[] }>("/recipes", {}, token);
}

export function getRecipe(token: string, recipeID: number) {
  return request<Recipe>(`/recipes/${recipeID}`, {}, token);
}

export function createRecipe(token: string, input: RecipeInput) {
  return request<Recipe>(
    "/recipes",
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function updateRecipe(token: string, recipeID: number, input: Partial<RecipeInput>) {
  return request<Recipe>(
    `/recipes/${recipeID}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function deleteRecipe(token: string, recipeID: number) {
  return request<void>(`/recipes/${recipeID}`, { method: "DELETE" }, token);
}

export function reviewRecipe(
  token: string,
  recipeID: number,
  input: { rating: number; comment: string | null },
) {
  return request<RecipeReview>(
    `/recipes/${recipeID}/reviews`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
    token,
  );
}

export function deleteRecipeReview(token: string, recipeID: number) {
  return request<void>(`/recipes/${recipeID}/reviews`, { method: "DELETE" }, token);
}
