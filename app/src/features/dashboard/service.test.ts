import { describe, expect, it } from "vitest";
import { createTestDatabase } from "../../test/database";
import { countGroceryItems, listDueTasks, listExpiringStock } from "./service";
import { listMealPlan } from "../meal-plan/service";
import { mealPlanRangeSchema } from "../meal-plan/schema";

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

describe("bounded Today queries", () => {
  it("limits stock in SQL after filtering, preserving expired stock and ordering", async () => {
    const { sqlite, ctx, reads } = setup();
    const insert = sqlite.prepare(
      "INSERT INTO inventory_items(id,household_id,product_id,quantity_value,unit_code,expiration_date,created_at,updated_at) VALUES(?,?,?,?,'g',?,0,0)",
    );
    insert.run(1, 2, 2, 100, "2020-01-01");
    insert.run(2, 1, 1, 0, "2020-01-01");
    insert.run(3, 1, 1, 100, null);
    insert.run(4, 1, 1, 100, "2026-10-01");
    for (let id = 5; id <= 20; id++) insert.run(id, 1, 1, 100, "2026-09-30");
    insert.run(21, 1, 1, 100, "2026-09-26");
    const result = await listExpiringStock(ctx, "2026-09-27");
    expect(result.items.map((item) => item.id)).toEqual([21, 5, 6, 7]);
    expect(result.items[0]).toMatchObject({ product_name: "Bananas", unit_symbol: "g" });
    expect(reads).toHaveLength(1);
    expect(reads[0].sql).toContain("limit");
  });

  it("limits due tasks after applying household, assignee, status and date filters", async () => {
    const { sqlite, ctx, reads } = setup();
    const insert = sqlite.prepare(
      "INSERT INTO todos(id,household_id,title,assignee_member_id,due_date,status,created_at,updated_at) VALUES(?,?,'Task',?,?,?,0,0)",
    );
    insert.run(1, 2, 3, null, "open");
    insert.run(2, 1, 2, null, "open");
    insert.run(3, 1, 1, null, "completed");
    insert.run(4, 1, 1, "2026-09-28", "open");
    for (let id = 5; id <= 20; id++) insert.run(id, 1, 1, "2026-09-27", "open");
    insert.run(21, 1, null, null, "open");
    insert.run(22, 1, null, "2026-09-26", "open");
    const result = await listDueTasks(ctx, "2026-09-27");
    expect(result.todos.map((task) => task.id)).toEqual([21, 22, 5, 6, 7]);
    expect(result.todos[0].assignee_name).toBeNull();
    expect(result.todos[2].assignee_name).toBe("User");
    expect(reads).toHaveLength(1);
    expect(reads[0].sql).toContain("limit");
    expect((await listDueTasks(ctx, "2026-09-28")).todos.map((task) => task.id)).toEqual([
      21, 22, 5, 6, 7,
    ]);
  });

  it("returns only an aggregate of unchecked Grocery items in the current household", async () => {
    const { sqlite, ctx, reads } = setup();
    sqlite.exec(`INSERT INTO shopping_lists(id,household_id,name,system_key,created_at,updated_at) VALUES
      (1,1,'Grocery','grocery',0,0),(2,1,'Other',NULL,0,0),(3,2,'Grocery','grocery',0,0);
      INSERT INTO shopping_list_items(shopping_list_id,product_id,quantity_value,unit_code,checked_at,created_at,updated_at) VALUES
      (1,1,1,'pcs',NULL,0,0),(1,1,1,'pcs',NULL,0,0),(1,1,1,'pcs',1,0,0),(2,1,1,'pcs',NULL,0,0),(3,2,1,'pcs',NULL,0,0);`);
    expect(await countGroceryItems(ctx)).toEqual({ remaining: 2 });
    expect(reads).toHaveLength(1);
    expect(reads[0].sql).toContain("count(");
    const empty = { ...ctx, identity: { ...ctx.identity, householdId: 3 } };
    expect(await countGroceryItems(empty)).toEqual({ remaining: 0 });
    expect(await listExpiringStock(empty, "2026-09-27")).toEqual({ items: [] });
    expect(await listDueTasks(empty, "2026-09-27")).toEqual({ todos: [] });
  });

  it("loads only inclusive meal dates in the household and rejects unbounded browser ranges", async () => {
    const { sqlite, ctx } = setup();
    sqlite.exec(`INSERT INTO recipes(id,catalog_id,name,servings,created_at,updated_at) VALUES(1,1,'Meal',4,0,0),(2,2,'Private',4,0,0);
      INSERT INTO meal_plan_items(id,household_id,recipe_id,planned_date,meal_slot,servings,created_at,updated_at) VALUES
      (1,1,1,'2026-09-26','dinner',4,0,0),(2,1,1,'2026-09-27','dinner',4,0,0),(3,1,1,'2026-10-03','dinner',4,0,0),(4,1,1,'2026-10-04','dinner',4,0,0),(5,2,2,'2026-09-27','dinner',4,0,0);`);
    expect(
      (await listMealPlan(ctx, { from_date: "2026-09-27", to_date: "2026-10-03" })).items.map(
        (item) => item.id,
      ),
    ).toEqual([2, 3]);
    expect(
      (await listMealPlan(ctx, { from_date: "2026-09-27", to_date: "2026-09-27" })).items.map(
        (item) => item.id,
      ),
    ).toEqual([2]);
    expect(
      (await listMealPlan(ctx, { from_date: "2026-10-04", to_date: "2026-10-10" })).items.map(
        (item) => item.id,
      ),
    ).toEqual([4]);
    for (const range of [
      {},
      { from_date: "2026-09-27" },
      { from_date: "2026-09-27", to_date: "2026-09-26" },
      { from_date: "2026-09-01", to_date: "2026-10-02" },
      { from_date: "2026-02-30", to_date: "2026-03-01" },
    ]) {
      expect(mealPlanRangeSchema.safeParse(range).success).toBe(false);
    }
    expect(
      mealPlanRangeSchema.safeParse({ from_date: "2026-09-01", to_date: "2026-10-01" }).success,
    ).toBe(true);
  });
});
