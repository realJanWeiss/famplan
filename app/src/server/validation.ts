import { AppError } from "./context";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeOptionalText(value: string | null | undefined) {
  const normalized = value?.trim();
  return normalized || null;
}

export function normalizeIsoDate(value: string, fieldName: string) {
  const normalized = value.trim();
  if (!ISO_DATE_PATTERN.test(normalized)) {
    throw new AppError("BAD_REQUEST", `${fieldName} must use YYYY-MM-DD format`);
  }

  const parsed = new Date(`${normalized}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== normalized) {
    throw new AppError("BAD_REQUEST", `${fieldName} must be a valid calendar date`);
  }
  return normalized;
}

export function normalizeOptionalIsoDate(value: string | null | undefined, fieldName: string) {
  return value?.trim() ? normalizeIsoDate(value, fieldName) : null;
}
