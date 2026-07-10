/**
 * Helpers to convert between cron expressions and a user-friendly
 * schedule UI model. The model covers the common cases the devtools
 * page exposes; if the underlying cron expression doesn't match any of
 * them, the UI falls back to "custom" mode (read-only display).
 */

export type ScheduleFrequency =
  | "interval_minutes"
  | "hourly"
  | "daily"
  | "weekly"
  | "monthly"
  | "custom";

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  1: "Mo",
  2: "Di",
  3: "Mi",
  4: "Do",
  5: "Fr",
  6: "Sa",
  0: "So",
};

export const WEEKDAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

export interface ScheduleModel {
  frequency: ScheduleFrequency;
  /** interval_minutes: every N minutes (1-59, divisor of 60 recommended) */
  intervalMinutes: number;
  /** hourly: minute-of-hour offset (0-59) */
  hourlyMinute: number;
  /** daily / weekly / monthly: hour (0-23) and minute (0-59) */
  hour: number;
  minute: number;
  /** weekly: selected weekdays */
  weekdays: Weekday[];
  /** monthly: day-of-month (1-31) */
  dayOfMonth: number;
}

export const DEFAULT_SCHEDULE_MODEL: ScheduleModel = {
  frequency: "daily",
  intervalMinutes: 15,
  hourlyMinute: 0,
  hour: 3,
  minute: 0,
  weekdays: [1, 2, 3, 4, 5],
  dayOfMonth: 1,
};

function clampInt(n: number, lo: number, hi: number): number {
  if (!Number.isFinite(n)) return lo;
  const i = Math.trunc(n);
  if (i < lo) return lo;
  if (i > hi) return hi;
  return i;
}

/** Build a 5-field cron expression from the UI model. */
export function modelToCron(model: ScheduleModel): string {
  switch (model.frequency) {
    case "interval_minutes": {
      const n = clampInt(model.intervalMinutes, 1, 59);
      return `*/${n} * * * *`;
    }
    case "hourly": {
      const m = clampInt(model.hourlyMinute, 0, 59);
      return `${m} * * * *`;
    }
    case "daily": {
      const m = clampInt(model.minute, 0, 59);
      const h = clampInt(model.hour, 0, 23);
      return `${m} ${h} * * *`;
    }
    case "weekly": {
      const m = clampInt(model.minute, 0, 59);
      const h = clampInt(model.hour, 0, 23);
      const days = (model.weekdays.length > 0 ? model.weekdays : [1])
        .slice()
        .sort((a, b) => a - b)
        .join(",");
      return `${m} ${h} * * ${days}`;
    }
    case "monthly": {
      const m = clampInt(model.minute, 0, 59);
      const h = clampInt(model.hour, 0, 23);
      const d = clampInt(model.dayOfMonth, 1, 31);
      return `${m} ${h} ${d} * *`;
    }
    case "custom":
      // The caller is expected to keep the raw string elsewhere.
      return "";
  }
}

/**
 * Best-effort reverse: parse a cron expression into a ScheduleModel that
 * exactly reproduces it via modelToCron(). Returns frequency="custom"
 * when no pattern matches.
 */
export function cronToModel(cron: string): ScheduleModel {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) {
    return { ...DEFAULT_SCHEDULE_MODEL, frequency: "custom" };
  }
  const [minutePart, hourPart, domPart, monthPart, dowPart] = parts;
  // Only month=* is supported.
  if (monthPart !== "*") {
    return { ...DEFAULT_SCHEDULE_MODEL, frequency: "custom" };
  }

  // interval_minutes:   */N * * * *
  const intervalMatch = /^\*\/(\d+)$/.exec(minutePart);
  if (
    intervalMatch &&
    hourPart === "*" &&
    domPart === "*" &&
    dowPart === "*"
  ) {
    const n = parseInt(intervalMatch[1], 10);
    if (n >= 1 && n <= 59) {
      return {
        ...DEFAULT_SCHEDULE_MODEL,
        frequency: "interval_minutes",
        intervalMinutes: n,
      };
    }
  }

  const minute = parseInt(minutePart, 10);
  // hourly:   M * * * *
  if (
    /^\d+$/.test(minutePart) &&
    hourPart === "*" &&
    domPart === "*" &&
    dowPart === "*"
  ) {
    if (minute >= 0 && minute <= 59) {
      return {
        ...DEFAULT_SCHEDULE_MODEL,
        frequency: "hourly",
        hourlyMinute: minute,
      };
    }
  }

  // daily:   M H * * *
  if (
    /^\d+$/.test(minutePart) &&
    /^\d+$/.test(hourPart) &&
    domPart === "*" &&
    dowPart === "*"
  ) {
    const hour = parseInt(hourPart, 10);
    if (minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23) {
      return {
        ...DEFAULT_SCHEDULE_MODEL,
        frequency: "daily",
        hour,
        minute,
      };
    }
  }

  // weekly:   M H * * D[,D...] where every D is 0-6
  if (
    /^\d+$/.test(minutePart) &&
    /^\d+$/.test(hourPart) &&
    domPart === "*" &&
    /^(\d+)(,\d+)*$/.test(dowPart)
  ) {
    const hour = parseInt(hourPart, 10);
    const days = dowPart
      .split(",")
      .map((s) => parseInt(s, 10))
      .filter((d) => d >= 0 && d <= 6) as Weekday[];
    if (
      minute >= 0 &&
      minute <= 59 &&
      hour >= 0 &&
      hour <= 23 &&
      days.length > 0
    ) {
      return {
        ...DEFAULT_SCHEDULE_MODEL,
        frequency: "weekly",
        hour,
        minute,
        weekdays: days,
      };
    }
  }

  // monthly:   M H D * *
  if (
    /^\d+$/.test(minutePart) &&
    /^\d+$/.test(hourPart) &&
    /^\d+$/.test(domPart) &&
    dowPart === "*"
  ) {
    const hour = parseInt(hourPart, 10);
    const dom = parseInt(domPart, 10);
    if (
      minute >= 0 &&
      minute <= 59 &&
      hour >= 0 &&
      hour <= 23 &&
      dom >= 1 &&
      dom <= 31
    ) {
      return {
        ...DEFAULT_SCHEDULE_MODEL,
        frequency: "monthly",
        hour,
        minute,
        dayOfMonth: dom,
      };
    }
  }

  return { ...DEFAULT_SCHEDULE_MODEL, frequency: "custom" };
}

/** Human-readable summary of the model (German). */
export function describeModel(model: ScheduleModel, rawCron: string): string {
  const pad = (n: number) => n.toString().padStart(2, "0");
  switch (model.frequency) {
    case "interval_minutes":
      return `Alle ${model.intervalMinutes} Minuten`;
    case "hourly":
      return `Stündlich, jeweils zur Minute ${pad(model.hourlyMinute)}`;
    case "daily":
      return `Täglich um ${pad(model.hour)}:${pad(model.minute)} Uhr`;
    case "weekly": {
      const days = model.weekdays
        .slice()
        .sort(
          (a, b) => WEEKDAY_ORDER.indexOf(a) - WEEKDAY_ORDER.indexOf(b)
        )
        .map((d) => WEEKDAY_LABELS[d])
        .join(", ");
      return `Wöchentlich am ${days} um ${pad(model.hour)}:${pad(model.minute)} Uhr`;
    }
    case "monthly":
      return `Monatlich am ${model.dayOfMonth}. um ${pad(model.hour)}:${pad(model.minute)} Uhr`;
    case "custom":
      return `Benutzerdefiniert (${rawCron})`;
  }
}
