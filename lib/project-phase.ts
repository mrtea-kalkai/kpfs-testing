import { DashboardProject } from "@/lib/steuerung-dashboard-types";

// Statuses for which the phase is shown / computed from dates.
export const STATUSES_WITH_PHASE = new Set(["active", "on_hold", "cancelled"]);

// Check if at least one phase has BOTH start and end date defined.
// A phase counts as "defined" only when both dates are present – a single
// date alone (only start or only end) does not qualify.
export function hasAnyPhaseDates(project: DashboardProject): boolean {
  const { phases } = project;
  const isComplete = (p: { start: string | null; end: string | null }) =>
    Boolean(p.start && p.end);
  return (
    isComplete(phases.initialisierung) ||
    isComplete(phases.umsetzung) ||
    isComplete(phases.abschluss)
  );
}

// Determine the current phase of a project based on today's date.
export function getCurrentPhase(project: DashboardProject): string {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const { phases } = project;

  const isInPhase = (start: string | null, end: string | null): boolean => {
    if (!start) return false;

    const startDate = new Date(start);
    startDate.setHours(0, 0, 0, 0);

    if (!end) {
      return today >= startDate;
    }

    const endDate = new Date(end);
    endDate.setHours(0, 0, 0, 0);

    return today >= startDate && today <= endDate;
  };

  if (isInPhase(phases.abschluss.start, phases.abschluss.end)) {
    return "abschluss";
  }

  if (isInPhase(phases.umsetzung.start, phases.umsetzung.end)) {
    return "umsetzung";
  }

  if (isInPhase(phases.initialisierung.start, phases.initialisierung.end)) {
    return "initialisierung";
  }

  if (phases.abschluss.start) {
    const closureStart = new Date(phases.abschluss.start);
    closureStart.setHours(0, 0, 0, 0);
    if (today >= closureStart) {
      return "abschluss";
    }
  }

  if (phases.umsetzung.start) {
    const executionStart = new Date(phases.umsetzung.start);
    executionStart.setHours(0, 0, 0, 0);
    if (today >= executionStart) {
      return "umsetzung";
    }
  }

  return "initialisierung";
}

/**
 * Effective phase of a project for filtering / charts / table display.
 * Returns null when the phase should not be displayed (status not in
 * STATUSES_WITH_PHASE or no phase date ranges defined). Mirrors the original
 * `projectPhases` logic from the table.
 */
export function getEffectivePhase(project: DashboardProject): string | null {
  if (!STATUSES_WITH_PHASE.has(project.status) || !hasAnyPhaseDates(project)) {
    return null;
  }
  return getCurrentPhase(project);
}

/**
 * Filter projects by selected statuses and/or effective phases.
 * Each filter is an array of selected values. An empty array means "nothing
 * selected" → no project matches that dimension. The special phase value
 * "keine" matches projects whose effective phase is null.
 */
export function filterProjects(
  projects: DashboardProject[],
  statusValues: string[],
  phaseValues: string[]
): DashboardProject[] {
  const statusSet = new Set(statusValues);
  const phaseSet = new Set(phaseValues);
  return projects.filter((p) => {
    if (!statusSet.has(p.status)) {
      return false;
    }
    const phase = getEffectivePhase(p);
    const effective = phase ?? "keine";
    if (!phaseSet.has(effective)) {
      return false;
    }
    return true;
  });
}
