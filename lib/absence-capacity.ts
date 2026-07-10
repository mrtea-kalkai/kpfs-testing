import { isWeekend } from "date-fns";
import type { ResolvedAbsenceDTO, StandardCalendarEntryDTO } from "@/lib/types";

/**
 * Helpers for integrating the absence planning (Abwesenheitsplanung) into the
 * personnel planning (Personalplanung).
 *
 * The capacity of a planning entry (PI in the Grobplanung, Sprint in the
 * Detailplanung) must be reduced by:
 *   - Feiertage from the standard calendar (apply to everyone)
 *   - Genehmigte Abwesenheiten of the assigned employee (partial days supported)
 *   - Abwesenheiten from the standard calendar (apply to everyone, e.g. company
 *     wide closures) — these do NOT include holidays.
 *
 * Only working days (Mon–Fri) are ever counted, weekends are ignored because
 * the personnel planning already works on a working-day basis.
 *
 * Eingereichte / Abgelehnte absences are intentionally ignored — only
 * "Genehmigt" absences and standard calendar entries are considered.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Parse a YYYY-MM-DD (or ISO) date string into a UTC-midnight Date. */
function parseDay(value: string | Date): Date {
  if (value instanceof Date) {
    return new Date(Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()));
  }
  // Take only the date portion to avoid timezone shifts.
  const [datePart] = value.split("T");
  const [y, m, d] = datePart.split("-").map((n) => parseInt(n, 10));
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

function dayKey(d: Date): string {
  return d.toISOString().split("T")[0];
}

/** True when the given UTC day is a weekend (Sat/Sun). */
function isWeekendUTC(d: Date): boolean {
  // Use the date-fns helper on an equivalent local date.
  return isWeekend(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

/**
 * Build the set of working-day keys (YYYY-MM-DD) that fall inside the overlap
 * of [rangeStart, rangeEnd] and [entryStart, entryEnd]. Weekends are excluded.
 */
function overlapWorkingDayKeys(
  rangeStart: Date,
  rangeEnd: Date,
  entryStart: Date,
  entryEnd: Date,
): string[] {
  const start = entryStart > rangeStart ? entryStart : rangeStart;
  const end = entryEnd < rangeEnd ? entryEnd : rangeEnd;
  if (start > end) return [];

  const keys: string[] = [];
  for (
    let t = start.getTime();
    t <= end.getTime();
    t += MS_PER_DAY
  ) {
    const day = new Date(t);
    if (!isWeekendUTC(day)) keys.push(dayKey(day));
  }
  return keys;
}

/** Result of an absence/holiday capacity computation for one period. */
export interface CapacityDeduction {
  /** Number of holiday working days within the period (always full days). */
  holidayDays: number;
  /**
   * Sum of absence working days within the period. Supports decimals because
   * absences can be partial (e.g. 0.5 days). Holidays are NOT included here.
   */
  absenceDays: number;
}

/**
 * Compute the holiday and absence day deduction for a single planning period.
 *
 * @param periodStart  start date of the PI / Sprint
 * @param periodEnd    end date of the PI / Sprint
 * @param calendarEntries  all standard calendar entries (Feiertag + Abwesenheit)
 * @param absences     approved absences for the assigned employee (already
 *                     filtered to the relevant person). Pass an empty array for
 *                     planning entries without an assigned employee.
 */
export function computeCapacityDeduction(
  periodStart: string | Date,
  periodEnd: string | Date,
  calendarEntries: StandardCalendarEntryDTO[],
  absences: ResolvedAbsenceDTO[],
): CapacityDeduction {
  const rangeStart = parseDay(periodStart);
  const rangeEnd = parseDay(periodEnd);
  if (rangeStart > rangeEnd) {
    return { holidayDays: 0, absenceDays: 0 };
  }

  // 1. Holidays — collect the unique set of holiday working days.
  const holidayKeys = new Set<string>();
  for (const entry of calendarEntries) {
    if (entry.entry_type !== "Feiertag") continue;
    const keys = overlapWorkingDayKeys(
      rangeStart,
      rangeEnd,
      parseDay(entry.start_date),
      parseDay(entry.end_date),
    );
    for (const k of keys) holidayKeys.add(k);
  }

  // 2. Standard calendar absences (apply to everyone, full days).
  //    A day that is already a holiday is not counted again.
  const absenceFraction = new Map<string, number>();
  const addAbsence = (key: string, fraction: number) => {
    if (holidayKeys.has(key)) return; // never double-count holidays
    const current = absenceFraction.get(key) ?? 0;
    // Cap a single day at a full day (1.0) so multiple overlapping
    // absences cannot exceed the available capacity for that day.
    absenceFraction.set(key, Math.min(1, current + fraction));
  };

  for (const entry of calendarEntries) {
    if (entry.entry_type !== "Abwesenheit") continue;
    const keys = overlapWorkingDayKeys(
      rangeStart,
      rangeEnd,
      parseDay(entry.start_date),
      parseDay(entry.end_date),
    );
    for (const k of keys) addAbsence(k, 1);
  }

  // 3. Approved employee absences (partial days supported).
  for (const absence of absences) {
    if (absence.status !== "Genehmigt") continue;
    const fraction = (absence.absence_percentage ?? 100) / 100;
    if (fraction <= 0) continue;
    const keys = overlapWorkingDayKeys(
      rangeStart,
      rangeEnd,
      parseDay(absence.start_date),
      parseDay(absence.end_date),
    );
    for (const k of keys) addAbsence(k, fraction);
  }

  let absenceDays = 0;
  for (const v of absenceFraction.values()) absenceDays += v;

  return {
    holidayDays: holidayKeys.size,
    // Round to avoid floating point noise like 1.9999999998.
    absenceDays: Math.round(absenceDays * 1000) / 1000,
  };
}

/**
 * Filter the resolved approved absences down to a single employee, matching on
 * the resolved `mitarbeiter_id`.
 */
export function filterAbsencesForEmployee(
  absences: ResolvedAbsenceDTO[],
  mitarbeiterId: string | null | undefined,
): ResolvedAbsenceDTO[] {
  if (!mitarbeiterId) return [];
  return absences.filter((a) => a.mitarbeiter_id === mitarbeiterId);
}

// ─────────────────────────────────────────────────────────────────────────────
// Day-level absence blocking (used by the Planung exports)
//
// In contrast to computeCapacityDeduction (which sums fractional capacity), the
// data dump / XLSX export only needs a binary per-day decision: should a Plan
// row be generated for a given employee on a given day, or not?
//
// A day is BLOCKED (no Plan row) when at least one of the following applies:
//   - Feiertag from the standard calendar (applies to everyone)
//   - Abwesenheit from the standard calendar (applies to everyone)
//   - an APPROVED ("Genehmigt") absence of that specific employee
//
// The employee absence percentage is intentionally IGNORED: any approved
// absence on a day blocks the whole day (no partial rows in the export).
// ─────────────────────────────────────────────────────────────────────────────

/** Minimal shape of a standard calendar entry as stored in the DB. */
export interface CalendarEntryLike {
  startDate: Date;
  endDate: Date;
  entryType: string; // "Feiertag" | "Abwesenheit"
}

/** Minimal shape of an approved employee absence resolved to a Mitarbeiter id. */
export interface ResolvedAbsenceLike {
  startDate: Date;
  endDate: Date;
  status: string; // only "Genehmigt" is considered
  mitarbeiterId: string | null;
}

/**
 * Build a YYYY-MM-DD key from local date components. This matches the way the
 * data-dump export iterates working days (local getFullYear/getMonth/getDate),
 * so the keys produced here line up exactly with the export's per-day loop.
 */
function localDayKey(d: Date): string {
  const y = d.getFullYear();
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${y}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Compose a YYYY-MM-DD key directly from numeric components. */
export function dayKeyFromParts(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Add every calendar day (NO weekend filtering — that is applied by the export
 * via its working-day iteration) in the inclusive [start, end] range to the
 * provided set, using local-date keys.
 */
function addDayKeysInRange(target: Set<string>, start: Date, end: Date): void {
  const current = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (current <= last) {
    target.add(localDayKey(current));
    current.setDate(current.getDate() + 1);
  }
}

/** Result of {@link buildAbsenceDayLookup}. */
export interface AbsenceDayLookup {
  /** Day keys blocked for everyone (Feiertag + Standardkalender-Abwesenheit). */
  globalBlockedDays: Set<string>;
  /** mitarbeiterId -> set of day keys blocked by that employee's approved absences. */
  employeeBlockedDays: Map<string, Set<string>>;
}

/**
 * Pre-compute the day-level absence lookup used by the Planung export.
 *
 * @param calendarEntries  all standard calendar entries (Feiertag + Abwesenheit)
 * @param approvedAbsences approved employee absences already resolved to a
 *                         Mitarbeiter id. Entries without a resolved id or with
 *                         a status other than "Genehmigt" are ignored.
 */
export function buildAbsenceDayLookup(
  calendarEntries: CalendarEntryLike[],
  approvedAbsences: ResolvedAbsenceLike[],
): AbsenceDayLookup {
  const globalBlockedDays = new Set<string>();
  for (const entry of calendarEntries) {
    // Both "Feiertag" and "Abwesenheit" block the day for everyone.
    if (entry.entryType !== "Feiertag" && entry.entryType !== "Abwesenheit") {
      continue;
    }
    addDayKeysInRange(globalBlockedDays, entry.startDate, entry.endDate);
  }

  const employeeBlockedDays = new Map<string, Set<string>>();
  for (const absence of approvedAbsences) {
    if (absence.status !== "Genehmigt") continue;
    if (!absence.mitarbeiterId) continue;
    let set = employeeBlockedDays.get(absence.mitarbeiterId);
    if (!set) {
      set = new Set<string>();
      employeeBlockedDays.set(absence.mitarbeiterId, set);
    }
    addDayKeysInRange(set, absence.startDate, absence.endDate);
  }

  return { globalBlockedDays, employeeBlockedDays };
}

/**
 * Decide whether a Plan row must be SUPPRESSED for the given employee on the
 * given day, based on a pre-computed {@link AbsenceDayLookup}.
 */
export function isPlanDayBlocked(
  lookup: AbsenceDayLookup,
  mitarbeiterId: string | null | undefined,
  year: number,
  month: number,
  day: number,
): boolean {
  const key = dayKeyFromParts(year, month, day);
  if (lookup.globalBlockedDays.has(key)) return true;
  if (mitarbeiterId) {
    const set = lookup.employeeBlockedDays.get(mitarbeiterId);
    if (set && set.has(key)) return true;
  }
  return false;
}
