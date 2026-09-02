export function cleanName(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).join(" ");
}

export function iso(value: Date | number | string | null | undefined) {
  if (value === null || value === undefined) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}
