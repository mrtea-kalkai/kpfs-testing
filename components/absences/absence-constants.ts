/** Shared constants for absence planning UI. */

export const MONTH_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "Gesamtes Jahr" },
  { value: "1", label: "Januar" },
  { value: "2", label: "Februar" },
  { value: "3", label: "März" },
  { value: "4", label: "April" },
  { value: "5", label: "Mai" },
  { value: "6", label: "Juni" },
  { value: "7", label: "Juli" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Dezember" },
];

export const ABSENCE_STATUSES = [
  "Eingereicht",
  "Genehmigt",
  "Abgelehnt",
] as const;

/** Builds a list of years centred around the current year. */
export function buildYearOptions(span = 3): string[] {
  const current = new Date().getFullYear();
  const years: string[] = [];
  for (let y = current + 1; y >= current - span; y--) {
    years.push(String(y));
  }
  return years;
}

/**
 * The status used internally for read-only standard-calendar entries
 * (Feiertage). Displayed to the user as "Feiertag".
 */
export const FEIERTAG_STATUS = "Feiertag" as const;

/**
 * All statuses that can be shown / filtered in "Meine Abwesenheiten",
 * including the synthetic "Feiertag" status coming from the standard calendar.
 */
export const ALL_ABSENCE_FILTER_STATUSES = [
  ...ABSENCE_STATUSES,
  FEIERTAG_STATUS,
] as const;

export function absenceStatusColor(status: string): string {
  switch (status) {
    case "Genehmigt":
      return "bg-green-100 text-green-800 border-green-200";
    case "Eingereicht":
      return "bg-blue-100 text-blue-800 border-blue-200";
    case "Abgelehnt":
      return "bg-gray-100 text-gray-800 border-gray-200";
    // "Feiertag" entries use the same red as in the standard calendar.
    case "Feiertag":
      return "bg-red-100 text-red-900 border-red-200";
    default:
      return "bg-gray-100 text-gray-800 border-gray-200";
  }
}

/**
 * Number of (inclusive) days in an absence period, scaled by the absence
 * percentage when given. A single-day full absence counts as 1.
 */
export function absenceDays(
  startDate: string,
  endDate: string,
  percentage?: number,
): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const MS_PER_DAY = 1000 * 60 * 60 * 24;
  const diff = Math.round(
    (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
      Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) /
      MS_PER_DAY,
  );
  const inclusiveDays = Math.max(0, diff) + 1;
  const factor =
    percentage === undefined || percentage === null ? 1 : percentage / 100;
  const value = inclusiveDays * factor;
  // Keep at most 2 decimals, dropping trailing zeros.
  return Math.round(value * 100) / 100;
}
