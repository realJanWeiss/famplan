export const RECURRENCE_FREQUENCIES = ["DAILY", "WEEKLY"] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

export const RECURRENCE_WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type RecurrenceWeekday = (typeof RECURRENCE_WEEKDAYS)[number];

export type RecurrencePattern = {
  frequency: RecurrenceFrequency;
  interval: number;
  weekdays: RecurrenceWeekday[];
};

export type HouseholdClock = () => Date;

export const systemHouseholdClock: HouseholdClock = () => new Date();

const weekdayOffsets: Record<RecurrenceWeekday, number> = {
  MO: 0,
  TU: 1,
  WE: 2,
  TH: 3,
  FR: 4,
  SA: 5,
  SU: 6,
};

function dateValue(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("date must use YYYY-MM-DD format");
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("date must be a valid calendar date");
  }
  return parsed;
}

function dateText(value: Date) {
  return value.toISOString().slice(0, 10);
}

function addDays(value: string, days: number) {
  const date = dateValue(value);
  date.setUTCDate(date.getUTCDate() + days);
  return dateText(date);
}

function daysBetween(from: string, to: string) {
  return Math.round((dateValue(to).getTime() - dateValue(from).getTime()) / 86_400_000);
}

function mondayOf(value: string) {
  const date = dateValue(value);
  const sundayBasedDay = date.getUTCDay();
  const mondayBasedDay = sundayBasedDay === 0 ? 6 : sundayBasedDay - 1;
  return addDays(value, -mondayBasedDay);
}

function weekdayForDate(value: string): RecurrenceWeekday {
  const date = dateValue(value);
  return RECURRENCE_WEEKDAYS[date.getUTCDay() === 0 ? 6 : date.getUTCDay() - 1];
}

function normalizeWeekdays(weekdays: readonly string[]) {
  const unique = new Set<RecurrenceWeekday>();
  for (const value of weekdays) {
    const weekday = value.trim().toUpperCase() as RecurrenceWeekday;
    if (!RECURRENCE_WEEKDAYS.includes(weekday)) {
      throw new Error("weekdays must use RFC 5545 weekday codes");
    }
    unique.add(weekday);
  }
  return RECURRENCE_WEEKDAYS.filter((weekday) => unique.has(weekday));
}

export function normalizePattern(input: {
  frequency: string;
  interval: number;
  weekdays: readonly string[];
  startDate: string;
}): RecurrencePattern {
  const frequency = input.frequency.trim().toUpperCase() as RecurrenceFrequency;
  if (!RECURRENCE_FREQUENCIES.includes(frequency)) {
    throw new Error("frequency must be DAILY or WEEKLY");
  }
  if (!Number.isInteger(input.interval) || input.interval < 1 || input.interval > 365) {
    throw new Error("interval must be a whole number between 1 and 365");
  }
  dateValue(input.startDate);
  const weekdays = normalizeWeekdays(input.weekdays);
  if (frequency === "DAILY" && weekdays.length > 0) {
    throw new Error("weekdays can only be set for WEEKLY recurrences");
  }
  return {
    frequency,
    interval: input.interval,
    weekdays: frequency === "WEEKLY" ? weekdays : [],
  };
}

export function formatRecurrenceRule(pattern: RecurrencePattern) {
  const parts = [`FREQ=${pattern.frequency}`, `INTERVAL=${pattern.interval}`];
  if (pattern.frequency === "WEEKLY" && pattern.weekdays.length > 0) {
    parts.push(`BYDAY=${pattern.weekdays.join(",")}`);
  }
  return parts.join(";");
}

export function parseRecurrenceRule(rule: string): RecurrencePattern {
  const values = new Map<string, string>();
  for (const part of rule.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) throw new Error("invalid recurrence rule");
    const key = part.slice(0, separator).trim().toUpperCase();
    const value = part.slice(separator + 1).trim();
    if (!value || values.has(key) || !["FREQ", "INTERVAL", "BYDAY"].includes(key)) {
      throw new Error("invalid recurrence rule");
    }
    values.set(key, value);
  }

  const frequency = values.get("FREQ");
  const interval = Number(values.get("INTERVAL"));
  const weekdays = values.get("BYDAY")?.split(",") ?? [];
  if (!frequency || !Number.isInteger(interval)) throw new Error("invalid recurrence rule");
  return normalizePattern({
    frequency,
    interval,
    weekdays,
    startDate: "2000-01-01",
  });
}

function withinEndDate(value: string, endDate: string | null | undefined) {
  return !endDate || value <= endDate;
}

export function nextOccurrenceOnOrAfter(
  pattern: RecurrencePattern,
  startDate: string,
  targetDate: string,
  endDate?: string | null,
) {
  dateValue(startDate);
  dateValue(targetDate);
  if (endDate) dateValue(endDate);
  const firstDate = targetDate < startDate ? startDate : targetDate;
  let candidate: string | undefined;

  if (pattern.frequency === "DAILY") {
    const elapsedDays = daysBetween(startDate, firstDate);
    const intervals = Math.ceil(Math.max(0, elapsedDays) / pattern.interval);
    candidate = addDays(startDate, intervals * pattern.interval);
  } else {
    const weekdays = pattern.weekdays.length > 0 ? pattern.weekdays : [weekdayForDate(startDate)];
    const startMonday = mondayOf(startDate);
    let weekIndex = Math.max(0, Math.floor(daysBetween(startMonday, mondayOf(firstDate)) / 7));

    while (candidate === undefined) {
      const weekMonday = addDays(startMonday, weekIndex * 7);
      if (weekIndex % pattern.interval === 0) {
        for (const weekday of weekdays) {
          const possible = addDays(weekMonday, weekdayOffsets[weekday]);
          if (possible >= firstDate && possible >= startDate) {
            candidate = possible;
            break;
          }
        }
      }
      weekIndex += 1;
    }
  }

  return candidate && withinEndDate(candidate, endDate) ? candidate : null;
}

export function nextOccurrenceAfter(
  pattern: RecurrencePattern,
  startDate: string,
  afterDate: string,
  endDate?: string | null,
) {
  return nextOccurrenceOnOrAfter(pattern, startDate, addDays(afterDate, 1), endDate);
}

export function householdDate(timezone: string, clock: HouseholdClock = systemHouseholdClock) {
  const now = clock();
  if (Number.isNaN(now.getTime())) throw new Error("household clock returned an invalid date");
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  if (!year || !month || !day) throw new Error("could not determine household date");
  return `${year}-${month}-${day}`;
}
