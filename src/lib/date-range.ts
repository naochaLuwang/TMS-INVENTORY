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

export type DateRangePreset = {
  key:
    | "today"
    | "yesterday"
    | "this_week"
    | "this_month"
    | "current_fy"
    | "previous_fy"
    | "last_365d";
  label: string;
  from: string;
  to: string;
};

/**
 * Business-date presets in IST (`YYYY-MM-DD`, inclusive `from` and `to`).
 * Weeks run Monday–Sunday; Indian fiscal years run April 1–March 31.
 */
export function getDateRangePresets(now: Date = new Date()): DateRangePreset[] {
  const today = istDayKey(now);
  const yesterday = shiftDayKey(today, -1);

  const todayUtc = new Date(`${today}T00:00:00Z`);
  const weekday = todayUtc.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  const mondayOffset = weekday === 0 ? -6 : 1 - weekday;
  const weekStart = shiftDayKey(today, mondayOffset);
  const weekEnd = shiftDayKey(weekStart, 6);

  const year = todayUtc.getUTCFullYear();
  const month = todayUtc.getUTCMonth() + 1; // 1–12
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = new Date(Date.UTC(year, month, 0))
    .toISOString()
    .slice(0, 10);

  const fyStartYear = month >= 4 ? year : year - 1;
  const currentFyFrom = `${fyStartYear}-04-01`;
  const currentFyTo = `${fyStartYear + 1}-03-31`;
  const prevFyFrom = `${fyStartYear - 1}-04-01`;
  const prevFyTo = `${fyStartYear}-03-31`;

  return [
    { key: "today", label: "Today", from: today, to: today },
    { key: "yesterday", label: "Yesterday", from: yesterday, to: yesterday },
    { key: "this_week", label: "This week", from: weekStart, to: weekEnd },
    { key: "this_month", label: "This month", from: monthStart, to: monthEnd },
    {
      key: "current_fy",
      label: "Current FY",
      from: currentFyFrom,
      to: currentFyTo,
    },
    {
      key: "previous_fy",
      label: "Previous FY",
      from: prevFyFrom,
      to: prevFyTo,
    },
    {
      key: "last_365d",
      label: "Last 365 days",
      from: shiftDayKey(today, -364),
      to: today,
    },
  ];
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

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDayKey(value: string | undefined): value is string {
  if (!value || !DAY_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

export type ReportRangeKey =
  | RangeKey
  | "yesterday"
  | "this_week"
  | "this_month"
  | "current_fy"
  | "previous_fy"
  | "last_365d";

export const REPORT_RANGE_OPTIONS: readonly {
  key: ReportRangeKey;
  label: string;
}[] = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "this_week", label: "This week" },
  { key: "this_month", label: "This month" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "current_fy", label: "Current FY" },
  { key: "previous_fy", label: "Previous FY" },
  { key: "last_365d", label: "Last 365 days" },
];

export function isReportRangeKey(
  value: string | undefined,
): value is ReportRangeKey {
  return REPORT_RANGE_OPTIONS.some((option) => option.key === value);
}

export type ReportWindow = {
  mode: "preset" | "custom";
  rangeKey: ReportRangeKey | "custom";
  label: string;
  days: number;
  startDay: string;
  endDay: string;
  fromIso: string;
  toIso: string;
  reversed: boolean;
};

/**
 * Resolves either a preset range (`today`/`yesterday`/`this_week`/`this_month`/
 * `7d`/`30d`/`90d`/`current_fy`/`previous_fy`/`last_365d`) or a custom IST
 * date window (`from`/`to` as `YYYY-MM-DD`). Reversed custom ranges are
 * swapped and flagged with `reversed: true`.
 */
export function resolveReportWindow(input: {
  range?: string;
  from?: string;
  to?: string;
  now?: Date;
}): ReportWindow {
  const now = input.now ?? new Date();
  const explicitCustom = input.range === "custom";
  const rawFrom = isDayKey(input.from) ? input.from : undefined;
  const rawTo = isDayKey(input.to) ? input.to : undefined;

  if (
    (rawFrom || rawTo) &&
    (explicitCustom || !isReportRangeKey(input.range))
  ) {
    const today = istDayKey(now);
    let startDay = rawFrom ?? shiftDayKey(rawTo!, -29);
    let endDay = rawTo ?? (startDay > today ? startDay : today);
    let reversed = false;

    if (startDay > endDay) {
      [startDay, endDay] = [endDay, startDay];
      reversed = true;
    }

    const startMs = Date.parse(`${startDay}T00:00:00Z`);
    const endMs = Date.parse(`${endDay}T00:00:00Z`);
    const days = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);

    return {
      mode: "custom",
      rangeKey: "custom",
      label:
        startDay === endDay
          ? dayLabel(startDay)
          : `${dayLabel(startDay)} – ${dayLabel(endDay)}`,
      days,
      startDay,
      endDay,
      fromIso: `${startDay}T00:00:00+05:30`,
      toIso: `${shiftDayKey(endDay, 1)}T00:00:00+05:30`,
      reversed,
    };
  }

  const key: ReportRangeKey = isReportRangeKey(input.range)
    ? input.range
    : DEFAULT_RANGE_KEY;

  if (isRangeKey(key)) {
    const preset = resolveRange(key, now);
    return {
      mode: "preset",
      rangeKey: preset.key,
      label: preset.label,
      days: preset.days,
      startDay: preset.startDay,
      endDay: preset.endDay,
      fromIso: preset.fromIso,
      toIso: preset.toIso,
      reversed: false,
    };
  }

  const preset = getDateRangePresets(now).find((item) => item.key === key)!;
  const startMs = Date.parse(`${preset.from}T00:00:00Z`);
  const endMs = Date.parse(`${preset.to}T00:00:00Z`);
  const days = Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);

  return {
    mode: "preset",
    rangeKey: preset.key,
    label: preset.label,
    days,
    startDay: preset.from,
    endDay: preset.to,
    fromIso: `${preset.from}T00:00:00+05:30`,
    toIso: `${shiftDayKey(preset.to, 1)}T00:00:00+05:30`,
    reversed: false,
  };
}

export function appendWindowParams(
  params: URLSearchParams,
  window: ReportWindow,
): URLSearchParams {
  if (window.mode === "custom") {
    params.set("from", window.startDay);
    params.set("to", window.endDay);
  } else {
    params.set("range", window.rangeKey);
  }
  return params;
}
