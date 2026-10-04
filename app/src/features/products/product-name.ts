export function normalizeProductName(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}
