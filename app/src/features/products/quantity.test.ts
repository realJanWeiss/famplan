import { describe, expect, it } from "vitest";
import {
  ingredientAvailability,
  convertQuantity,
  type IngredientRequirement,
  type StockQuantity,
} from "./quantity";
const units = [
  { code: "g", dimension: "mass", baseMultiplier: 1 },
  { code: "kg", dimension: "mass", baseMultiplier: 1000 },
  { code: "pcs", dimension: "count", baseMultiplier: 1 },
];
const need = (
  quantity: number | null = 300,
  unitCode: string | null = "g",
): IngredientRequirement => ({ productId: 1, productName: "Bananas", quantity, unitCode });
const stock = (
  quantity: number,
  unitCode: string,
  expirationDate: string | null = null,
): StockQuantity => ({ productId: 1, quantity, unitCode, expirationDate });
const check = (needs: IngredientRequirement[], items: StockQuantity[]) =>
  ingredientAvailability(needs, items, units, "2026-09-20");
describe("dimension-aware ingredient availability", () => {
  it("keeps interleaved products and batches isolated in their original order", () => {
    const first = stock(100, "g");
    const second = stock(0.2, "kg");
    const expired = stock(50, "g", "2026-09-19");
    const otherProduct = { ...stock(10, "pcs"), productId: 2 };
    const rows = check(
      [need(), { ...need(2, "pcs"), productId: 2, productName: "Eggs" }],
      [first, otherProduct, expired, stock(-10, "g"), second],
    );
    expect(rows[0]).toMatchObject({
      comparable: 300,
      state: "at_home",
      stock: [first, second],
      excluded: [expired],
    });
    expect(rows[1]).toMatchObject({ comparable: 10, stock: [otherProduct], excluded: [] });
  });
  it("never converts pieces to weight and exposes uncertainty alongside comparable stock", () => {
    expect(convertQuantity(3, "pcs", "g", units)).toBeNull();
    expect(check([need()], [stock(3, "pcs"), stock(100, "g")])[0]).toMatchObject({
      state: "possibly_at_home",
      comparable: 100,
      shortfall: null,
      incompatible: [{ quantity: 3, unitCode: "pcs" }],
    });
  });
  it("aggregates repeated ingredients before converting compatible stock", () => {
    expect(check([need(300), need(0.3, "kg")], [stock(0.5, "kg")])[0]).toMatchObject({
      required: 600,
      comparable: 500,
      state: "need_more",
      shortfall: 100,
    });
    expect(check([need(200)], [stock(0.5, "kg"), stock(3, "pcs")])[0].state).toBe("at_home");
  });
  it("keeps incompatible recipe dimensions separate without double-counting coverage", () => {
    const rows = check([need(300), need(3, "pcs")], [stock(3, "pcs")]);
    expect(rows.map((row) => row.state)).toEqual(["possibly_at_home", "at_home"]);
    expect(rows[0].comparable).toBe(0);
  });
  it("keeps missing and uncertain groups independent and handles unknown amounts", () => {
    const rows = check(
      [need(), { ...need(null, null), productId: 2, productName: "Salt" }],
      [stock(3, "pcs")],
    );
    expect(rows.map((row) => row.state)).toEqual(["possibly_at_home", "need_more"]);
    expect(rows[1].shortfall).toBeNull();
    expect(check([need(null, null)], [stock(3, "pcs")])[0].state).toBe("possibly_at_home");
  });
  it("excludes zero, expired and optional amounts but keeps undated batch evidence", () => {
    expect(check([{ ...need(), optional: true }], [])).toEqual([]);
    const row = check(
      [need()],
      [stock(0, "pcs"), stock(500, "g", "2026-09-19"), stock(100, "g")],
    )[0];
    expect(row).toMatchObject({
      state: "need_more",
      comparable: 100,
      shortfall: 200,
      stock: [{ expirationDate: null }],
      excluded: [{ expirationDate: "2026-09-19" }],
    });
  });
});
