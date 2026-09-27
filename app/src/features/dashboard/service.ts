import { and, asc, count, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import type { AppContext } from "../../server/context";
import { normalizeIsoDate } from "../../server/validation";
import { addDays } from "../../lib/dates";
import {
  householdMembers,
  inventoryItems,
  products,
  shoppingListItems,
  shoppingLists,
  todos,
  units,
  user,
} from "../../server/db/schema";

export async function listExpiringStock(ctx: AppContext, date: string) {
  const cutoff = addDays(normalizeIsoDate(date, "date"), 3);
  const items = await ctx.db
    .select({
      id: inventoryItems.id,
      product_name: products.name,
      quantity_value: inventoryItems.quantityValue,
      unit_symbol: units.symbol,
      expiration_date: inventoryItems.expirationDate,
    })
    .from(inventoryItems)
    .innerJoin(products, eq(products.id, inventoryItems.productId))
    .innerJoin(units, eq(units.code, inventoryItems.unitCode))
    .where(
      and(
        eq(inventoryItems.householdId, ctx.identity.householdId),
        gt(inventoryItems.quantityValue, 0),
        lte(inventoryItems.expirationDate, cutoff),
      ),
    )
    .orderBy(
      asc(inventoryItems.expirationDate),
      sql`lower(${products.name})`,
      asc(inventoryItems.id),
    )
    .limit(4);
  return { items };
}

export async function listDueTasks(ctx: AppContext, date: string) {
  const today = normalizeIsoDate(date, "date");
  const rows = await ctx.db
    .select({
      id: todos.id,
      title: todos.title,
      due_date: todos.dueDate,
      assignee_name: user.name,
    })
    .from(todos)
    .leftJoin(householdMembers, eq(householdMembers.id, todos.assigneeMemberId))
    .leftJoin(user, eq(user.id, householdMembers.userId))
    .where(
      and(
        eq(todos.householdId, ctx.identity.householdId),
        eq(todos.status, "open"),
        or(isNull(todos.assigneeMemberId), eq(todos.assigneeMemberId, ctx.identity.memberId)),
        or(isNull(todos.dueDate), lte(todos.dueDate, today)),
      ),
    )
    .orderBy(sql`${todos.dueDate} IS NOT NULL`, asc(todos.dueDate), asc(todos.id))
    .limit(5);
  return { todos: rows };
}

export async function countGroceryItems(ctx: AppContext) {
  const [result] = await ctx.db
    .select({ remaining: count() })
    .from(shoppingListItems)
    .innerJoin(shoppingLists, eq(shoppingLists.id, shoppingListItems.shoppingListId))
    .where(
      and(
        eq(shoppingLists.householdId, ctx.identity.householdId),
        eq(shoppingLists.systemKey, "grocery"),
        isNull(shoppingListItems.checkedAt),
      ),
    );
  return { remaining: result?.remaining ?? 0 };
}
