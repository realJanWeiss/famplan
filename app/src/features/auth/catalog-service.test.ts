import { describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database";
import {
  selectCatalogContext,
  userCatalogs,
  householdDefaultCatalog,
  householdItemCatalog,
} from "../../server/catalog-context";
import {
  createCatalog,
  addCatalogMember,
  attachCatalog,
  removeCatalogMember,
  shareWithHousehold,
  setHouseholdDefault,
} from "./catalog-service";
import { createHousehold } from "./service";
import { createProduct, listHouseholdProducts } from "../products/service";
import { createRecipe, reviewRecipe, getRecipe } from "../recipes/service";
import { createInventoryItem, listInventory } from "../inventory/service";
import { createMealPlanItem, listMealPlan } from "../meal-plan/service";

function setup() {
  const database = createTestDatabase();
  database.sqlite.exec(`INSERT INTO user(id,name,email,username,created_at,updated_at)
    VALUES('u','Owner','u@local','owner',0,0),('v','Viewer','v@local','viewer',0,0),('w','Private','w@local','private',0,0);`);
  return database;
}

describe("independent shared catalogs", () => {
  it("shares the same product and recipe across households while separating stock and plans", async () => {
    const { ctx } = setup();
    const catalog = await createCatalog(ctx, { name: "Shared food" });
    const context = await selectCatalogContext(ctx, catalog.id);
    const product = await createProduct(context, { name: "Rice", default_unit_code: "g" });
    const recipe = await createRecipe(context, {
      name: "Rice bowl",
      description: null,
      servings: 2,
      ingredients: [
        {
          product_id: product.id,
          quantity_value: 200,
          unit_code: "g",
          optional: false,
          note: null,
        },
      ],
      steps: [],
    });
    const home = await createHousehold(ctx, {
      name: "Home",
      timezone: "UTC",
      catalogId: catalog.id,
    });
    const cabin = await createHousehold(ctx, {
      name: "Cabin",
      timezone: "UTC",
      catalogId: catalog.id,
    });
    const homeContext = { ...ctx, identity: { ...ctx.identity, householdId: home.id } };
    const cabinContext = { ...ctx, identity: { ...ctx.identity, householdId: cabin.id } };
    expect((await listHouseholdProducts(homeContext, false)).products[0].id).toBe(product.id);
    expect((await listHouseholdProducts(cabinContext, false)).products[0].id).toBe(product.id);
    await createInventoryItem(homeContext, {
      product_id: product.id,
      quantity_value: 500,
      unit_code: "g",
      expiration_date: null,
      note: null,
    });
    expect((await listInventory(cabinContext)).items).toEqual([]);
    await createMealPlanItem(homeContext, {
      recipe_id: recipe.id,
      planned_date: "2026-10-04",
      meal_slot: "dinner",
      servings: 2,
      note: null,
    });
    expect((await listMealPlan(cabinContext, {})).items).toEqual([]);
    const review = await reviewRecipe(context, recipe.id, { rating: 4, comment: "Great" });
    expect(review.user_id).toBe("u");
    expect(
      (await getRecipe(await selectCatalogContext(cabinContext, catalog.id), recipe.id)).reviews,
    ).toHaveLength(1);
    expect((await userCatalogs(ctx))[0].household_ids).toEqual([home.id, cabin.id]);
  });

  it("keeps catalog permissions independent from household administrator roles", async () => {
    const { ctx, sqlite } = setup();
    const shared = await createCatalog(ctx, { name: "Shared" });
    const owner = await selectCatalogContext(ctx, shared.id);
    const household = await createHousehold(ctx, {
      name: "Family",
      timezone: "UTC",
      catalogId: shared.id,
    });
    sqlite
      .prepare("INSERT INTO household_members(household_id,user_id,role) VALUES(?,'v','admin')")
      .run(household.id);
    sqlite
      .prepare("UPDATE household_catalogs SET access_role='viewer' WHERE household_id=?")
      .run(household.id);
    const account = { ...ctx, identity: { ...ctx.identity, userId: "v" } };
    const viewer = await selectCatalogContext(account, shared.id);
    expect(viewer.identity.catalogRole).toBe("viewer");
    await expect(
      createProduct(viewer, { name: "Denied", default_unit_code: null }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      attachCatalog(account, { householdId: household.id, catalogId: shared.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      createHousehold(account, {
        name: "Unauthorized sharing",
        timezone: "UTC",
        catalogId: shared.id,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await addCatalogMember(owner, { userId: "v", role: "editor" });
    const editor = await selectCatalogContext(account, shared.id);
    await expect(
      createProduct(editor, { name: "Allowed", default_unit_code: null }),
    ).resolves.toMatchObject({ catalog_id: shared.id });
    await expect(addCatalogMember(editor, { userId: "w", role: "viewer" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await addCatalogMember(owner, { userId: "v", role: "viewer" });
    await expect(
      createProduct(await selectCatalogContext(account, shared.id), {
        name: "Revoked edit",
        default_unit_code: null,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await removeCatalogMember(owner, "v");
    expect((await selectCatalogContext(account, shared.id)).identity.catalogRole).toBe("viewer");
    await expect(removeCatalogMember(owner, "u")).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const privateAccount = { ...ctx, identity: { ...ctx.identity, userId: "w" } };
    await expect(selectCatalogContext(privateAccount, shared.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("supports a catalog-only account and multiple catalogs linked to one household", async () => {
    const { ctx } = setup();
    const first = await createCatalog(ctx, { name: "Everyday" });
    const second = await createCatalog(ctx, { name: "Baking" });
    const product = await createProduct(await selectCatalogContext(ctx, second.id), {
      name: "Flour",
      default_unit_code: null,
    });
    const home = await createHousehold(ctx, { name: "Home", timezone: "UTC", catalogId: first.id });
    const homeContext = { ...ctx, identity: { ...ctx.identity, householdId: home.id } };
    await expect(
      createInventoryItem(homeContext, {
        product_id: product.id,
        quantity_value: 1,
        unit_code: "kg",
        expiration_date: null,
        note: null,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await attachCatalog(ctx, { householdId: home.id, catalogId: second.id });
    expect(
      (await listHouseholdProducts(homeContext, false)).products.map((item) => item.id),
    ).toEqual([product.id]);
    const standalone = { ...ctx, identity: { ...ctx.identity, userId: "w" } };
    const own = await createCatalog(standalone, { name: "Personal recipes" });
    expect((await userCatalogs(standalone))[0]).toMatchObject({
      id: own.id,
      role: "owner",
      household_ids: [],
    });
  });
  it("creates independent household defaults and resolves shared items without a selected collection", async () => {
    const { ctx } = setup();
    const first = await createHousehold(ctx, { name: "First", timezone: "UTC" });
    const second = await createHousehold(ctx, { name: "Second", timezone: "UTC" });
    const firstContext = {
      ...ctx,
      identity: { ...ctx.identity, householdId: first.id, role: "owner" },
    };
    const secondContext = {
      ...ctx,
      identity: { ...ctx.identity, householdId: second.id, role: "owner" },
    };
    const source = await householdDefaultCatalog(firstContext);
    const destination = await householdDefaultCatalog(secondContext);
    expect(source.identity.catalogId).not.toBe(destination.identity.catalogId);
    const product = await createProduct(source, { name: "Shared rice", default_unit_code: null });
    await expect(householdItemCatalog(secondContext, "product", product.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await shareWithHousehold(source, { householdName: "Second", role: "editor" });
    expect((await listHouseholdProducts(secondContext, false)).products[0].id).toBe(product.id);
    expect(
      (await householdItemCatalog(secondContext, "product", product.id)).identity.catalogId,
    ).toBe(source.identity.catalogId);
    expect((await householdDefaultCatalog(secondContext)).identity.catalogId).toBe(
      destination.identity.catalogId,
    );
    await setHouseholdDefault(secondContext, source.identity.catalogId);
    expect((await householdDefaultCatalog(secondContext)).identity.catalogId).toBe(
      source.identity.catalogId,
    );
    await expect(
      setHouseholdDefault(
        { ...secondContext, identity: { ...secondContext.identity, role: "member" } },
        destination.identity.catalogId,
      ),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("shares view or edit permission with current and future household members", async () => {
    const { ctx, sqlite } = setup();
    const sourceHome = await createHousehold(ctx, { name: "Source", timezone: "UTC" });
    const sourceContext = { ...ctx, identity: { ...ctx.identity, householdId: sourceHome.id } };
    const source = await householdDefaultCatalog(sourceContext);
    const recipient = { ...ctx, identity: { ...ctx.identity, userId: "v" } };
    const target = await createHousehold(recipient, { name: "Recipient", timezone: "UTC" });
    await shareWithHousehold(source, { householdName: "Recipient", role: "viewer" });
    const viewer = await selectCatalogContext(recipient, source.identity.catalogId);
    expect(viewer.identity.catalogRole).toBe("viewer");
    await expect(
      createProduct(viewer, { name: "Denied", default_unit_code: null }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      shareWithHousehold(viewer, { householdName: "Source", role: "editor" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await shareWithHousehold(source, { householdName: "Recipient", role: "editor" });
    sqlite
      .prepare("INSERT INTO household_members(household_id,user_id,role) VALUES(?,'w','member')")
      .run(target.id);
    const newcomer = { ...ctx, identity: { ...ctx.identity, userId: "w" } };
    const editor = await selectCatalogContext(newcomer, source.identity.catalogId);
    expect(editor.identity.catalogRole).toBe("editor");
    await expect(
      createProduct(editor, { name: "Allowed", default_unit_code: null }),
    ).resolves.toMatchObject({ catalog_id: source.identity.catalogId });
    await shareWithHousehold(source, { householdName: "Recipient", role: "viewer" });
    expect(
      (await selectCatalogContext(newcomer, source.identity.catalogId)).identity.catalogRole,
    ).toBe("viewer");
  });
});
