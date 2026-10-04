import { describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database";
import { applyGroceries, previewGroceries } from "./grocery-service";

function setup() {
  let beforeClaim: (() => void) | undefined;
  const { sqlite, ctx } = createTestDatabase((sql) => {
    if (sql.includes('insert into "grocery_operations"')) beforeClaim?.();
  });
  sqlite.exec(`INSERT INTO households VALUES(1,'Home','UTC',0),(2,'Other','UTC',0);
    INSERT INTO catalogs(id,name,created_at) SELECT id,name || ' catalog',0 FROM households;
    INSERT INTO household_catalogs(household_id,catalog_id) SELECT id,id FROM households;
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES('u','User','u@local','u',0,0);
    INSERT INTO household_members(id,household_id,user_id,role) VALUES(1,1,'u','owner');
    INSERT INTO products(id,catalog_id,name,normalized_name,created_at,updated_at) VALUES(1,1,'Bananas','bananas',0,0);
    INSERT INTO shopping_lists(id,household_id,name,created_at,updated_at) VALUES(1,1,'Weekend',0,0);
    INSERT INTO shopping_list_items(id,shopping_list_id,product_id,quantity_value,unit_code,checked_at,created_at,updated_at) VALUES(1,1,1,300,'g',1,0,0),(2,1,1,200,'g',NULL,0,0);`);
  sqlite.exec(`DELETE FROM shopping_list_items; DELETE FROM shopping_lists;
    INSERT INTO recipes(id,catalog_id,name,servings,created_at,updated_at) VALUES(1,1,'Banana bread',4,0,0);
    INSERT INTO recipe_ingredients(id,recipe_id,product_id,position,quantity_value,unit_code,optional) VALUES(1,1,1,1,300,'g',0);
    INSERT INTO meal_plan_items(id,household_id,planned_date,meal_slot,recipe_id,servings,created_at,updated_at) VALUES(1,1,'2026-09-20','lunch',1,4,0,0);
    INSERT INTO inventory_items(id,household_id,product_id,quantity_value,unit_code,created_at,updated_at) VALUES(1,1,1,3,'pcs',0,0);`);
  return {
    sqlite,
    ctx,
    beforeClaim: (callback: () => void) => {
      beforeClaim = callback;
    },
  };
}
const range = { from_date: "2026-09-20", to_date: "2026-09-20" };
describe("reviewed grocery operation", () => {
  it("requires explicit incompatible-unit choices and recognizes manual purchase retries", async () => {
    const { ctx, sqlite } = setup();
    const preview = await previewGroceries(ctx, range);
    expect(preview.rows[0]).toMatchObject({
      needs_review: true,
      required: 300,
      inventory: 0,
      incompatible_stock: [{ quantity: 3, unit_code: "pcs" }],
    });
    await expect(
      applyGroceries(ctx, { ...range, preview_token: preview.preview_token }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const input = {
      ...range,
      preview_token: preview.preview_token,
      decisions: [
        {
          row_key: preview.rows[0].row_key,
          action: "manual" as const,
          quantity: 2,
          unit_code: "pcs",
        },
      ],
    };
    expect(await applyGroceries(ctx, input)).toMatchObject({ added_items: 1 });
    expect(await applyGroceries(ctx, input)).toMatchObject({
      added_items: 0,
      already_applied: true,
    });
    expect(
      sqlite.prepare("select quantity_value,unit_code from shopping_list_items").get(),
    ).toMatchObject({ quantity_value: 2, unit_code: "pcs" });
    await expect(
      applyGroceries(ctx, {
        ...input,
        decisions: [{ row_key: preview.rows[0].row_key, action: "skip" }],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("rejects changed inventory snapshots without applying any row", async () => {
    const { ctx, sqlite } = setup();
    const preview = await previewGroceries(ctx, range);
    sqlite.exec("update inventory_items set quantity_value=4,updated_at=10 where id=1");
    await expect(
      applyGroceries(ctx, {
        ...range,
        preview_token: preview.preview_token,
        decisions: [{ row_key: preview.rows[0].row_key, action: "buy_required" }],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(sqlite.prepare("select count(*) n from shopping_list_items").get()?.n).toBe(0);
  });
  it("keeps unspecified requirements structured for manual review", async () => {
    const { ctx, sqlite } = setup();
    sqlite.exec("update recipe_ingredients set quantity_value=NULL,unit_code=NULL");
    const preview = await previewGroceries(ctx, range);
    expect(preview.rows[0]).toMatchObject({ required: null, to_add: 0, needs_review: true });
    await expect(
      applyGroceries(ctx, {
        ...range,
        preview_token: preview.preview_token,
        decisions: [{ row_key: preview.rows[0].row_key, action: "buy_required" }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(
      await applyGroceries(ctx, {
        ...range,
        preview_token: preview.preview_token,
        decisions: [{ row_key: preview.rows[0].row_key, action: "skip" }],
      }),
    ).toMatchObject({ added_items: 0 });
  });
  it("serializes concurrent manual applications through one durable claim", async () => {
    const { ctx, sqlite } = setup();
    const preview = await previewGroceries(ctx, range);
    const input = {
      ...range,
      preview_token: preview.preview_token,
      decisions: [
        {
          row_key: preview.rows[0].row_key,
          action: "manual" as const,
          quantity: 2,
          unit_code: "pcs",
        },
      ],
    };
    const results = await Promise.all([applyGroceries(ctx, input), applyGroceries(ctx, input)]);
    expect(results.reduce((sum, result) => sum + result.added_items, 0)).toBe(1);
    expect(sqlite.prepare("select count(*) n from shopping_list_items").get()?.n).toBe(1);
  });
  it("rechecks the snapshot inside the write transaction", async () => {
    const fixture = setup();
    const preview = await previewGroceries(fixture.ctx, range);
    fixture.beforeClaim(() =>
      fixture.sqlite.exec("update inventory_items set quantity_value=8 where id=1"),
    );
    await expect(
      applyGroceries(fixture.ctx, {
        ...range,
        preview_token: preview.preview_token,
        decisions: [{ row_key: preview.rows[0].row_key, action: "buy_required" }],
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(fixture.sqlite.prepare("select count(*) n from shopping_list_items").get()?.n).toBe(0);
    expect(fixture.sqlite.prepare("select count(*) n from grocery_operations").get()?.n).toBe(0);
  });
});
