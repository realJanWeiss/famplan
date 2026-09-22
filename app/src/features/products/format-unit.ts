/** Format a saved amount for display without changing its stored unit code. */
export function formatAmount(quantity: number | null, unit: string | null): string {
  const amount = quantity === null ? "Amount to check" : String(quantity);
  if (!unit) return amount;
  if (unit === "pcs") {
    return `${amount} ${quantity === 1 ? "piece" : "pieces"}`;
  }
  return `${amount} ${unit}`;
}

export function displayUnit(quantity: number, unit: string): string {
  return unit === "pcs" ? (quantity === 1 ? "piece" : "pieces") : unit;
}
