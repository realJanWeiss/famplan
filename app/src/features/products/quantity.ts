/** Only catalogue dimensions establish a conversion; product defaults never do. */
export type QuantityUnit = { code: string; dimension: string; baseMultiplier: number };
export const roundQuantity = (value: number) => Math.round(value * 1e6) / 1e6;
export function convertQuantity(
  value: number,
  from: string,
  to: string,
  units: readonly QuantityUnit[],
): number | null {
  const source = units.find((unit) => unit.code === from);
  const target = units.find((unit) => unit.code === to);
  if (!source || !target || source.dimension !== target.dimension) return null;
  return roundQuantity((value * source.baseMultiplier) / target.baseMultiplier);
}

export type StockQuantity = {
  productId: number;
  quantity: number;
  unitCode: string;
  expirationDate: string | null;
};
export type IngredientRequirement = {
  productId: number;
  productName: string;
  quantity: number | null;
  unitCode: string | null;
  optional?: boolean;
  archived?: boolean;
};
export type IngredientAvailability = {
  key: string;
  productId: number;
  productName: string;
  required: number | null;
  unitCode: string | null;
  state: "at_home" | "possibly_at_home" | "need_more";
  comparable: number;
  shortfall: number | null;
  stock: StockQuantity[];
  incompatible: StockQuantity[];
  excluded: StockQuantity[];
  archived: boolean;
};
export function ingredientAvailability(
  requirements: readonly IngredientRequirement[],
  stock: readonly StockQuantity[],
  units: readonly QuantityUnit[],
  date: string,
  includeOptional = false,
): IngredientAvailability[] {
  const stockByProduct = new Map<number, StockQuantity[]>();
  for (const item of stock) {
    if (item.quantity <= 0) continue;
    const items = stockByProduct.get(item.productId);
    if (items) items.push(item);
    else stockByProduct.set(item.productId, [item]);
  }
  const groups = new Map<string, IngredientAvailability>();
  for (const item of requirements) {
    if (item.optional && !includeOptional) continue;
    const dimension = units.find((unit) => unit.code === item.unitCode)?.dimension;
    const key = `${item.productId}:${dimension ?? "unspecified"}`;
    const existing = groups.get(key);
    if (existing) {
      const converted =
        item.quantity !== null && item.unitCode && existing.unitCode
          ? convertQuantity(item.quantity, item.unitCode, existing.unitCode, units)
          : null;
      existing.required =
        existing.required === null || converted === null
          ? null
          : roundQuantity(existing.required + converted);
      existing.archived ||= Boolean(item.archived);
    } else {
      groups.set(key, {
        key,
        productId: item.productId,
        productName: item.productName,
        required: dimension ? item.quantity : null,
        unitCode: item.unitCode,
        state: "need_more",
        comparable: 0,
        shortfall: null,
        stock: [],
        incompatible: [],
        excluded: [],
        archived: Boolean(item.archived),
      });
    }
  }
  for (const row of groups.values()) {
    for (const item of stockByProduct.get(row.productId) ?? []) {
      if (item.expirationDate && item.expirationDate < date) {
        row.excluded.push(item);
        continue;
      }
      row.stock.push(item);
      const converted = row.unitCode
        ? convertQuantity(item.quantity, item.unitCode, row.unitCode, units)
        : null;
      if (converted === null) row.incompatible.push(item);
      else row.comparable = roundQuantity(row.comparable + converted);
    }
    row.state =
      row.required !== null && row.comparable >= row.required && !row.archived
        ? "at_home"
        : row.stock.length && (row.required === null || row.incompatible.length > 0 || row.archived)
          ? "possibly_at_home"
          : "need_more";
    row.shortfall =
      row.state === "need_more" && row.required !== null
        ? roundQuantity(Math.max(0, row.required - row.comparable))
        : null;
  }
  return [...groups.values()];
}
