import { z } from "zod";
import type { AppContext } from "../../server/context";
import { normalizeIsoDate } from "../../server/validation";
import { householdToday } from "../../lib/dates";
import { getHouseholdRecipe } from "./service";
import { listInventory } from "../inventory/service";
import { listHouseholdProducts, listUnits } from "../products/service";
import { ingredientAvailability } from "../products/quantity";
export const recipeAvailabilityInputSchema = z.object({
  recipe_id: z.number().int().positive(),
  servings: z.number().positive().optional(),
  date: z.string().optional(),
  include_optional: z.boolean().default(false),
});
export async function getRecipeAvailability(
  ctx: AppContext,
  rawInput: z.input<typeof recipeAvailabilityInputSchema>,
) {
  const input = recipeAvailabilityInputSchema.parse(rawInput);
  const date = input.date
    ? normalizeIsoDate(input.date, "meal date")
    : householdToday(ctx.identity.householdTimezone);
  const [recipe, inventory, catalogue, products] = await Promise.all([
    getHouseholdRecipe(ctx, input.recipe_id),
    listInventory(ctx),
    listUnits(ctx),
    listHouseholdProducts(ctx, true),
  ]);
  const servings = input.servings ?? recipe.servings;
  const archivedProductIDs = new Set(
    products.products.filter((product) => product.archived_at).map((product) => product.id),
  );
  const rows = ingredientAvailability(
    recipe.ingredients.map((ingredient) => ({
      productId: ingredient.product_id,
      productName: ingredient.product_name,
      quantity:
        ingredient.quantity_value === null
          ? null
          : (ingredient.quantity_value * servings) / recipe.servings,
      unitCode: ingredient.unit_code,
      optional: ingredient.optional,
      archived: archivedProductIDs.has(ingredient.product_id),
    })),
    inventory.items.map((item) => ({
      productId: item.product_id,
      quantity: item.quantity_value,
      unitCode: item.unit_code,
      expirationDate: item.expiration_date,
    })),
    catalogue.units.map((unit) => ({ ...unit, baseMultiplier: unit.base_multiplier })),
    date,
    input.include_optional,
  );
  return {
    recipe_id: recipe.id,
    date,
    servings,
    include_optional: input.include_optional,
    rows,
    missing_count: rows.filter((row) => row.state === "need_more").length,
    uncertain_count: rows.filter((row) => row.state === "possibly_at_home").length,
  };
}
