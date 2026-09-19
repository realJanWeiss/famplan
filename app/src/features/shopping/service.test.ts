import { afterEach, describe, expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/d1";
import { schema } from "../../server/db/schema";
import type { AppContext } from "../../server/context";
import {
  checkShoppingListItem,
  deleteShoppingList,
  getShoppingListItem,
  putAwayShoppingItems,
} from "./service";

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
  const binding = {
    prepare: (sql: string) => new Statement(sql),
    batch: async (statements: Statement[]) => {
      sqlite.exec("BEGIN");
      try {
        const result = [];
        for (const statement of statements) result.push(await statement.all());
        sqlite.exec("COMMIT");
        return result;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  const ctx = {
    db: drizzle(binding as unknown as D1Database, { schema }),
    identity: { householdId: 1, userId: "u", memberId: 1 },
  } as unknown as AppContext;
  return { sqlite, ctx };
}
const bought = {
  shopping_list_item_id: 1,
  expected_revision: 0,
  quantity_value: 3,
  unit_code: "pcs",
  expiration_date: "2026-10-01",
  note: "Actually bought pieces",
};

describe("durable shopping transfers", () => {
  it("records actual units once on retries, rechecking and source/inventory deletion", async () => {
    const { ctx, sqlite } = setup();
    const first = await putAwayShoppingItems(ctx, { items: [bought] });
    expect(first.receipts[0]).toMatchObject({
      quantityValue: 3,
      unitCode: "pcs",
      inventoryItemId: expect.any(Number),
    });
    expect((await ctx.db.select().from(schema.inventoryItems))[0]).toMatchObject({
      revision: 1,
      quantityValue: 3,
      unitCode: "pcs",
    });
    expect(await putAwayShoppingItems(ctx, { items: [bought] })).toEqual(first);
    await checkShoppingListItem(ctx, 1, { checked: false });
    await checkShoppingListItem(ctx, 1, { checked: true });
    expect(await putAwayShoppingItems(ctx, { items: [bought] })).toEqual(first);
    sqlite.exec("DELETE FROM inventory_items");
    await deleteShoppingList(ctx, 1);
    expect(await putAwayShoppingItems(ctx, { items: [bought] })).toEqual(first);
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(0);
    expect(sqlite.prepare("SELECT count(*) n FROM shopping_transfer_receipts").get()?.n).toBe(1);
  });
  it("rolls back the entire batch when another selected item is unchecked or stale", async () => {
    const { ctx, sqlite } = setup();
    await expect(
      putAwayShoppingItems(ctx, { items: [bought, { ...bought, shopping_list_item_id: 2 }] }),
    ).rejects.toThrow();
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(0);
    expect(sqlite.prepare("SELECT count(*) n FROM shopping_transfer_receipts").get()?.n).toBe(0);
    await checkShoppingListItem(ctx, 2, { checked: true });
    await expect(
      putAwayShoppingItems(ctx, { items: [bought, { ...bought, shopping_list_item_id: 2 }] }),
    ).rejects.toThrow();
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(0);
  });
  it("enforces uniqueness at the database boundary when competing inserts already read the same source", () => {
    const { sqlite } = setup();
    const insert = sqlite.prepare(
      `INSERT INTO shopping_transfer_receipts(id,household_id,source_item_id,source_revision,product_id,product_name,quantity_value,unit_code,created_at) VALUES(?,1,1,0,1,'Bananas',3,'pcs',1) ON CONFLICT(source_item_id) DO NOTHING`,
    );
    insert.run("first");
    insert.run("competing");
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(1);
    expect(sqlite.prepare("SELECT id FROM shopping_transfer_receipts").get()?.id).toBe("first");
  });
  it("keeps combined MCP check and stock creation atomic and durable", async () => {
    const { ctx, sqlite } = setup();
    const input = { inventory: { quantity_value: 4, unit_code: "pcs" } };
    const first = await checkShoppingListItem(ctx, 2, input);
    expect(first.item.checked_at).not.toBeNull();
    expect(first.item.transferred).toBe(true);
    await checkShoppingListItem(ctx, 2, { checked: false });
    const repeat = await checkShoppingListItem(ctx, 2, input);
    expect(repeat.item.checked_at).not.toBeNull();
    expect(repeat.inventory_item_id).toBe(first.inventory_item_id);
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(1);
  });
  it("rejects other households and stale or wrong-account offline intents", async () => {
    const { ctx, sqlite } = setup();
    await expect(
      putAwayShoppingItems(
        { ...ctx, identity: { ...ctx.identity, householdId: 2 } },
        { items: [bought] },
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      checkShoppingListItem(ctx, 1, { checked: false, expected_user_id: "another-user" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await checkShoppingListItem(ctx, 1, { checked: false, expected_revision: 0 });
    await expect(
      checkShoppingListItem(ctx, 1, { checked: true, expected_revision: 0 }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await getShoppingListItem(ctx, 1)).checked_at).toBeNull();
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(0);
  });
});
