import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("moves existing definitions into catalogs without losing household data, attribution or transfer history", () => {
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec("PRAGMA foreign_keys=ON");
    for (const file of ["0000_famplan_foundation.sql", "0001_simplify_units.sql"]) {
      sqlite.exec(
        readFileSync(new URL(`../../../drizzle/migrations/${file}`, import.meta.url), "utf8"),
      );
    }
    sqlite.exec(`
      INSERT INTO user(id,name,email,username,created_at,updated_at) VALUES('u','Owner','u@local','owner',0,0),('v','Reviewer','v@local','reviewer',0,0);
      INSERT INTO households VALUES(7,'Family','UTC',100);
      INSERT INTO household_members(id,household_id,user_id,role) VALUES(11,7,'u','owner'),(12,7,'v','member');
      INSERT INTO api_keys(id,user_id,household_id,name,key_hash,key_prefix,created_at,expires_at,last_used_at,revoked_at) VALUES('key','u',7,'Existing key','existing-hash','fp_test',100,9999999999999,200,300);
      INSERT INTO products(id,household_id,name,normalized_name,default_unit_code,created_at,updated_at) VALUES(21,7,'Rice','rice','g',100,200);
      INSERT INTO recipes(id,household_id,name,servings,created_by_member_id,created_at,updated_at) VALUES(31,7,'Rice bowl',2,11,100,200);
      INSERT INTO recipe_ingredients(id,recipe_id,product_id,position,quantity_value,unit_code,optional) VALUES(41,31,21,0,200,'g',0);
      INSERT INTO recipe_steps(id,recipe_id,position,instruction) VALUES(51,31,0,'Cook');
      INSERT INTO recipe_reviews(id,recipe_id,member_id,rating,created_at,updated_at) VALUES(61,31,12,5,100,200);
      INSERT INTO inventory_items(id,household_id,product_id,quantity_value,unit_code,created_at,updated_at) VALUES(71,7,21,500,'g',100,200);
      INSERT INTO shopping_lists(id,household_id,name,system_key,created_at,updated_at) VALUES(81,7,'Grocery','grocery',100,200);
      INSERT INTO shopping_list_items(id,shopping_list_id,product_id,quantity_value,unit_code,checked_at,checked_by_member_id,created_at,updated_at) VALUES(91,81,21,300,'g',200,11,100,200);
      INSERT INTO meal_plan_items(id,household_id,recipe_id,planned_date,meal_slot,servings,created_by_member_id,created_at,updated_at) VALUES(101,7,31,'2026-10-04','dinner',4,11,100,200);
      INSERT INTO shopping_transfer_receipts(id,household_id,source_item_id,source_revision,product_id,product_name,quantity_value,unit_code,created_at) VALUES('receipt',7,91,0,21,'Rice',300,'g',200);
    `);
    sqlite.exec(
      "INSERT INTO inventory_items(id,household_id,product_id,quantity_value,unit_code,created_at,updated_at) VALUES(7777,7,21,1,'g',0,0); DELETE FROM inventory_items WHERE id=7777;",
    );
    sqlite.exec(
      readFileSync(
        new URL("../../../drizzle/migrations/0002_shared_catalogs.sql", import.meta.url),
        "utf8",
      ),
    );
    expect(
      sqlite.prepare("SELECT access_role,is_default FROM household_catalogs").get(),
    ).toMatchObject({ access_role: "editor", is_default: 1 });
    expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(sqlite.prepare("SELECT id,catalog_id FROM products").get()).toMatchObject({
      id: 21,
      catalog_id: 7,
    });
    expect(
      sqlite.prepare("SELECT id,catalog_id,created_by_user_id FROM recipes").get(),
    ).toMatchObject({ id: 31, catalog_id: 7, created_by_user_id: "u" });
    expect(sqlite.prepare("SELECT id,user_id,rating FROM recipe_reviews").get()).toMatchObject({
      id: 61,
      user_id: "v",
      rating: 5,
    });
    expect(sqlite.prepare("SELECT * FROM household_catalogs").get()).toMatchObject({
      household_id: 7,
      catalog_id: 7,
    });
    expect(
      sqlite.prepare("SELECT user_id,role FROM catalog_members ORDER BY user_id").all(),
    ).toEqual([
      { user_id: "u", role: "owner" },
      { user_id: "v", role: "editor" },
    ]);
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(2);
    expect(
      sqlite.prepare("SELECT created_by_member_id FROM meal_plan_items").get()
        ?.created_by_member_id,
    ).toBe(11);
    expect(
      sqlite.prepare("SELECT checked_by_member_id FROM shopping_list_items").get()
        ?.checked_by_member_id,
    ).toBe(11);
    expect(sqlite.prepare("SELECT * FROM api_keys").get()).toEqual({
      id: "key",
      user_id: "u",
      name: "Existing key",
      key_prefix: "fp_test",
      key_hash: "existing-hash",
      expires_at: 9999999999999,
      last_used_at: 200,
      revoked_at: 300,
      created_at: 100,
    });
    expect(
      sqlite.prepare("SELECT inventory_item_id FROM shopping_transfer_receipts").get()
        ?.inventory_item_id,
    ).toBe(72);
    expect(sqlite.prepare("SELECT count(*) n FROM recipe_ingredients").get()?.n).toBe(1);
    expect(sqlite.prepare("SELECT count(*) n FROM recipe_steps").get()?.n).toBe(1);
    // Existing transfer triggers still validate and create stock after table rebuilds.
    sqlite.exec(
      "INSERT INTO shopping_list_items(id,shopping_list_id,product_id,quantity_value,unit_code,checked_at,created_at,updated_at) VALUES(92,81,21,100,'g',300,300,300)",
    );
    sqlite.exec(
      "INSERT INTO shopping_transfer_receipts(id,household_id,source_item_id,source_revision,product_id,product_name,quantity_value,unit_code,created_at) VALUES('next',7,92,0,21,'Rice',100,'g',300)",
    );
    expect(sqlite.prepare("SELECT count(*) n FROM inventory_items").get()?.n).toBe(3);
    expect(
      sqlite
        .prepare("SELECT inventory_item_id FROM shopping_transfer_receipts WHERE id='next'")
        .get()?.inventory_item_id,
    ).toBe(7778);
    sqlite.exec(
      "INSERT INTO api_keys(id,user_id,name,key_prefix,key_hash,expires_at,created_at) VALUES('active-key','u','Legacy','fp_active','active-hash',9999999999999,100)",
    );
    sqlite.exec(
      readFileSync(
        new URL("../../../drizzle/migrations/0003_mcp_oauth.sql", import.meta.url),
        "utf8",
      ),
    );
    expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(
      sqlite.prepare("SELECT revoked_at FROM api_keys WHERE id='active-key'").get()?.revoked_at,
    ).toBeGreaterThan(0);
    expect(sqlite.prepare("SELECT revoked_at FROM api_keys WHERE id='key'").get()?.revoked_at).toBe(
      300,
    );
    expect(sqlite.prepare("SELECT count(*) n FROM user").get()?.n).toBe(2);
    expect(sqlite.prepare("SELECT count(*) n FROM products").get()?.n).toBe(1);
  } finally {
    sqlite.close();
  }
});
