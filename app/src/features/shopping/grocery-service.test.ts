import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/d1";
import { schema } from "../../server/db/schema";
import type { AppContext } from "../../server/context";
import { applyGroceries, previewGroceries } from "./grocery-service";

const databases: DatabaseSync[] = [];
afterEach(() => databases.splice(0).forEach((db) => db.close()));
function setup() {
  const sqlite = new DatabaseSync(":memory:");
  databases.push(sqlite);
  sqlite.exec(
    readFileSync(
      new URL("../../../drizzle/migrations/0000_famplan_foundation.sql", import.meta.url),
      "utf8",
    ),
  );
  sqlite.exec(`INSERT INTO households VALUES(1,'Home','UTC',0),(2,'Other','UTC',0);
    INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES('u','User','u@local','u',0,0);
    INSERT INTO household_members(id,household_id,user_id,role) VALUES(1,1,'u','owner');
    INSERT INTO products(id,household_id,name,normalized_name,created_at,updated_at) VALUES(1,1,'Bananas','bananas',0,0);
    INSERT INTO shopping_lists(id,household_id,name,created_at,updated_at) VALUES(1,1,'Weekend',0,0);
    INSERT INTO shopping_list_items(id,shopping_list_id,product_id,quantity_value,unit_code,checked_at,created_at,updated_at) VALUES(1,1,1,300,'g',1,0,0),(2,1,1,200,'g',NULL,0,0);`);
  // A small D1 transport over real SQLite exercises production Drizzle SQL and atomic batches.
  class Statement {
    params: any[] = [];
    constructor(readonly sql: string) {}
    bind(...params: any[]) {
      this.params = params;
      return this;
    }
    async all() {
      return { results: sqlite.prepare(this.sql).all(...this.params) };
    }
    async raw() {
      const statement = sqlite.prepare(this.sql);
      statement.setReturnArrays(true);
      return statement.all(...this.params);
    }
    async run() {
      return sqlite.prepare(this.sql).run(...this.params);
    }
  }
  let pendingBatch: Promise<unknown> = Promise.resolve();
  let beforeClaim: (() => void) | undefined;
  const binding = {
    prepare: (sql: string) => new Statement(sql),
    batch: (statements: Statement[]) => {
      const result = pendingBatch.then(async () => {
        if (statements[0]?.sql.includes('insert into "grocery_operations"')) beforeClaim?.();
        sqlite.exec("BEGIN");
        try {
          const rows = [];
          for (const statement of statements) rows.push(await statement.all());
          sqlite.exec("COMMIT");
          return rows;
        } catch (e) {
          sqlite.exec("ROLLBACK");
          throw e;
        }
      });
      pendingBatch = result.catch(() => {});
      return result;
    },
  };
  const ctx = {
    db: drizzle(binding as unknown as D1Database, { schema }),
    identity: { householdId: 1, userId: "u", memberId: 1 },
  } as unknown as AppContext;
  sqlite.exec(`DELETE FROM shopping_list_items; DELETE FROM shopping_lists;
    INSERT INTO recipes(id,household_id,name,servings,created_at,updated_at) VALUES(1,1,'Banana bread',4,0,0);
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
