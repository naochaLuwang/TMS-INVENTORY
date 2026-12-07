const IST_TIME_ZONE = "Asia/Kolkata";

/**
 * Overview ranges. Business dates are IST (UTC+05:30), so a "day" starts at
 * 18:30 UTC the previous day; timestamps are still stored in UTC.
 */
export const RANGE_OPTIONS = [
  { key: "today", label: "Today", days: 1 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
] as const;

export type RangeKey = (typeof RANGE_OPTIONS)[number]["key"];

export const DEFAULT_RANGE_KEY: RangeKey = "30d";

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: IST_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayLabelFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "UTC",
  day: "numeric",
  month: "short",
});

export function isRangeKey(value: string | undefined): value is RangeKey {
  return RANGE_OPTIONS.some((option) => option.key === value);
}

/** The IST calendar date of a timestamp, as `YYYY-MM-DD`. */
export function istDayKey(value: Date | string = new Date()): string {
  return dayKeyFormatter.format(new Date(value));
}

export function shiftDayKey(dayKey: string, days: number): string {
  const date = new Date(`${dayKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function dayLabel(dayKey: string): string {
  return dayLabelFormatter.format(new Date(`${dayKey}T00:00:00Z`));
}

export type DateRange = {
  key: RangeKey;
  label: string;
  days: number;
  startDay: string;
  endDay: string;
  /** Inclusive UTC instant of the first IST midnight in the range. */
  fromIso: string;
  /** Exclusive UTC instant of the day after the range. */
  toIso: string;
};

export function resolveRange(key: RangeKey, now: Date = new Date()): DateRange {
  const option =
    RANGE_OPTIONS.find((candidate) => candidate.key === key) ??
    RANGE_OPTIONS[2];
  const endDay = istDayKey(now);
  const startDay = shiftDayKey(endDay, -(option.days - 1));

  return {
    key: option.key,
    label: option.label,
    days: option.days,
    startDay,
    endDay,
    fromIso: `${startDay}T00:00:00+05:30`,
    toIso: `${shiftDayKey(endDay, 1)}T00:00:00+05:30`,
  };
}

export type Bucket = {
  key: string;
  label: string;
  startDay: string;
  spanDays: number;
};

/**
 * Daily buckets up to a month; weekly buckets for the 90-day view so the columns
 * stay readable on a phone.
 */
export function buildBuckets(range: DateRange): Bucket[] {
  const spanDays = range.days <= 31 ? 1 : 7;
  const buckets: Bucket[] = [];

  for (
    let cursor = range.startDay;
    cursor <= range.endDay;
    cursor = shiftDayKey(cursor, spanDays)
  ) {
    buckets.push({
      key: cursor,
      label: dayLabel(cursor),
      startDay: cursor,
      spanDays,
    });
  }

  return buckets;
}

/** Maps every IST day in the range to the bucket that should display it. */
export function bucketIndexByDay(
  buckets: Bucket[],
  endDay: string,
): Map<string, number> {
  const index = new Map<string, number>();

  buckets.forEach((bucket, position) => {
    for (let offset = 0; offset < bucket.spanDays; offset += 1) {
      const day = shiftDayKey(bucket.startDay, offset);
      if (day > endDay) break;
      index.set(day, position);
    }
  });

  return index;
}

export function bucketSpanLabel(range: DateRange) {
  return range.days <= 31 ? "Daily" : "7-day buckets";
}
