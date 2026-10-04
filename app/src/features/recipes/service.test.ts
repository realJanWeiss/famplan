import { describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database";
import { getRecipe, listRecipes } from "./service";

function setup() {
  const database = createTestDatabase();
  const { sqlite } = database;
  sqlite.exec(`
    INSERT INTO households VALUES(1,'Home','UTC',0),(2,'Other','UTC',0),(3,'Empty','UTC',0);
    INSERT INTO catalogs(id,name,created_at) SELECT id,name || ' catalog',0 FROM households;
    INSERT INTO household_catalogs(household_id,catalog_id) SELECT id,id FROM households;
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES('u','User','u@local','u',0,0),('v','Reviewer','v@local','v',0,0);
    INSERT INTO household_members(id,household_id,user_id,role) VALUES(1,1,'u','owner'),(2,1,'v','member'),(3,2,'u','owner');
    INSERT INTO products(id,catalog_id,name,normalized_name,created_at,updated_at) VALUES(1,1,'Bananas','bananas',0,0),(2,2,'Private','private',0,0);
  `);
  return database;
}

describe("bulk recipe reads", () => {
  it.each([1, 150, 1000])(
    "uses four queries with bounded parameters for %i recipes",
    async (count) => {
      const { sqlite, ctx, reads, batches } = setup();
      const insert = sqlite.prepare(
        "INSERT INTO recipes(id,catalog_id,name,servings,created_at,updated_at) VALUES(?,1,?,4,0,0)",
      );
      const ingredient = sqlite.prepare(
        "INSERT INTO recipe_ingredients(recipe_id,product_id,position,quantity_value,unit_code,optional) VALUES(?,1,0,300,'g',0)",
      );
      for (let id = 1; id <= count; id++) {
        insert.run(id, `Recipe ${String(id).padStart(4, "0")}`);
        ingredient.run(id);
      }
      const result = await listRecipes(ctx);
      expect(result.recipes).toHaveLength(count);
      expect(
        result.recipes.every(
          (recipe) =>
            recipe.ingredients.length === 1 && recipe.ingredients[0].recipe_id === recipe.id,
        ),
      ).toBe(true);
      expect(reads).toHaveLength(4);
      expect(batches).toEqual([4]);
      expect(reads.every((read) => read.parameters === 1)).toBe(true);
    },
  );

  it("preserves ordering, full detail and empty children without mixing catalogs", async () => {
    const { sqlite, ctx } = setup();
    sqlite.exec(`
      INSERT INTO recipes(id,catalog_id,name,servings,created_at,updated_at) VALUES
        (1,1,'zebra',4,0,0),(2,1,'Apple',2,0,0),(3,1,'apple',1,0,0),(4,2,'Private',1,0,0);
      INSERT INTO recipe_ingredients(id,recipe_id,product_id,position,quantity_value,unit_code,optional,note) VALUES
        (1,1,1,1,300,'g',0,NULL),(2,2,1,0,NULL,NULL,1,'to taste'),(3,1,1,0,1,'pcs',0,NULL),(4,4,2,0,1,'pcs',0,NULL);
      INSERT INTO recipe_steps(id,recipe_id,position,instruction) VALUES
        (1,1,1,'Serve'),(2,2,0,'Mix'),(3,1,0,'Prepare'),(4,4,0,'Secret');
      INSERT INTO recipe_reviews(id,recipe_id,user_id,rating,comment,created_at,updated_at) VALUES
        (3,1,'u',5,'Great',0,1000),(1,1,'v',4,NULL,0,0),(2,2,'u',3,'Fine',0,0),(4,4,'u',1,'Private',0,0);
    `);
    const result = await listRecipes(ctx);
    expect(result.recipes.map((recipe) => recipe.id)).toEqual([2, 3, 1]);
    const zebra = result.recipes[2];
    expect(zebra.ingredients.map((ingredient) => ingredient.id)).toEqual([3, 1]);
    expect(zebra.steps.map((step) => step.instruction)).toEqual(["Prepare", "Serve"]);
    expect(zebra.reviews.map((review) => review.id)).toEqual([1, 3]);
    expect(zebra.reviews[1]).toMatchObject({
      user_name: "User",
      rating: 5,
      comment: "Great",
      updated_at: "1970-01-01T00:00:01.000Z",
    });
    expect(result.recipes[0].ingredients[0]).toMatchObject({
      product_name: "Bananas",
      quantity_value: null,
      unit_code: null,
      optional: true,
      note: "to taste",
    });
    expect(result.recipes[1]).toMatchObject({ ingredients: [], steps: [], reviews: [] });
    for (const recipe of result.recipes) expect(await getRecipe(ctx, recipe.id)).toEqual(recipe);
    await expect(getRecipe(ctx, 4)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getRecipe(ctx, 999)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const other = { ...ctx, identity: { ...ctx.identity, catalogId: 2 } };
    expect((await listRecipes(other)).recipes.map((recipe) => recipe.id)).toEqual([4]);
    const empty = { ...ctx, identity: { ...ctx.identity, catalogId: 3 } };
    expect(await listRecipes(empty)).toEqual({ recipes: [] });
  });
});
