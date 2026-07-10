import { prisma } from "@/lib/prisma";
import { Prisma } from "@/app/generated/prisma/client";

/**
 * Server-side helpers to recompute `calculated_costs` on persisted
 * `resource_plans` rows when an upstream rate definition changes.
 *
 * Two upstream sources can change a plan's hourly rate:
 *
 *  1. The yearly_rates JSON on a `KostenstellenTarif` row
 *     -> affects all resource plans that belong to **internal** projects
 *        and whose `cost_center` equals the tarif's `cost_center_id`.
 *
 *  2. The yearly_rates JSON on a `StandardCostProfile` row (Einsatzprofil
 *     "Verrechnungspreis")
 *     -> affects all resource plans that belong to **customer** projects
 *        and whose `cost_rate.standard_cost_profile_id` matches the profile.
 *
 * Baseline-bound resource plans (`baselineId != null`) are immutable
 * snapshots and are NEVER touched.
 *
 * The calculation mirrors the client-side `calculateCosts` /
 * `getValidCostRate` logic in `app/planung/personal/page.tsx`.
 */

const DAILY_HOURS_CONSTANT = 8.3;

/** Count working days (Mon–Fri) inclusive of both endpoints. */
function getWorkingDays(start: Date, end: Date): number {
  if (!start || !end) return 0;
  const s = new Date(start);
  s.setHours(0, 0, 0, 0);
  const e = new Date(end);
  e.setHours(0, 0, 0, 0);
  if (e < s) return 0;
  let count = 0;
  const cursor = new Date(s);
  while (cursor <= e) {
    const dow = cursor.getDay();
    if (dow !== 0 && dow !== 6) count++;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Pick the right rate from a `yearly_rates` JSON map for a given year.
 * - Exact match wins.
 * - Otherwise: closest available year <= target year.
 * - Otherwise: the smallest available year.
 * - Otherwise: 0.
 */
function getRateForYear(
  yearlyRates: Record<string, number> | null | undefined,
  targetYear: number
): number {
  if (!yearlyRates || typeof yearlyRates !== "object") return 0;

  const exact = yearlyRates[String(targetYear)];
  if (typeof exact === "number") return exact;

  const availableYears = Object.keys(yearlyRates)
    .map((y) => parseInt(y, 10))
    .filter((y) => Number.isFinite(y))
    .sort((a, b) => b - a);

  if (availableYears.length === 0) return 0;

  const closestLower = availableYears.find((y) => y <= targetYear);
  if (closestLower !== undefined) {
    const v = yearlyRates[String(closestLower)];
    return typeof v === "number" ? v : 0;
  }

  const earliest = availableYears[availableYears.length - 1];
  const v = yearlyRates[String(earliest)];
  return typeof v === "number" ? v : 0;
}

function toNumberOrNull(v: Prisma.Decimal | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  return parseFloat(v.toString());
}

interface PlanForRecalc {
  id: string;
  utilizationPercentage: number | null;
  calculatedCosts: Prisma.Decimal | null;
  planningDate: Date | null;
  sprint: { startDate: Date; endDate: Date } | null;
  programIncrement: { startDate: Date; endDate: Date } | null;
  program: { attendanceFactor: Prisma.Decimal | null; dailyHours: Prisma.Decimal | null } | null;
}

/**
 * Recompute and persist `calculated_costs` for a single plan, given the
 * **new** hourly rate to apply (already looked up for the right year).
 * Returns `true` if the row was updated.
 */
async function applyNewRateToPlan(
  plan: PlanForRecalc,
  newHourlyRate: number
): Promise<boolean> {
  // Determine the active period (sprint > pi > planningDate fallback).
  const period =
    plan.sprint ??
    plan.programIncrement ??
    (plan.planningDate
      ? { startDate: plan.planningDate, endDate: plan.planningDate }
      : null);

  if (!period) return false;

  const workingDays = getWorkingDays(period.startDate, period.endDate);
  const attendanceFactor =
    plan.program?.attendanceFactor != null
      ? parseFloat(plan.program.attendanceFactor.toString())
      : 1;
  const programDailyHours =
    plan.program?.dailyHours != null
      ? parseFloat(plan.program.dailyHours.toString())
      : DAILY_HOURS_CONSTANT;

  const utilization = plan.utilizationPercentage ?? 0;
  const dailyHours = programDailyHours * (utilization / 100) * attendanceFactor;
  const newCosts = dailyHours * workingDays * newHourlyRate;

  const currentCosts = toNumberOrNull(plan.calculatedCosts) ?? 0;
  // Avoid no-op writes (and floating-point noise on round-trips).
  if (Math.abs(newCosts - currentCosts) < 0.005) return false;

  await prisma.resourcePlan.update({
    where: { id: plan.id },
    data: { calculatedCosts: newCosts },
  });
  return true;
}

/**
 * Pick the right "year" for rate lookup. We use the start of the
 * sprint / PI / planningDate, matching client-side logic.
 */
function getTargetYearForPlan(plan: PlanForRecalc): number | null {
  const d =
    plan.sprint?.startDate ??
    plan.programIncrement?.startDate ??
    plan.planningDate ??
    null;
  if (!d) return null;
  return new Date(d).getFullYear();
}

/**
 * Recompute `calculated_costs` for every non-baselined resource plan
 * that uses the given KostenstellenTarif (matched by `cost_center_id`)
 * and belongs to an **internal** project.
 *
 * Returns the number of rows updated.
 */
export async function recalcResourcePlansForKostenstelle(
  costCenterCode: string,
  yearlyRates: Record<string, number> | null | undefined
): Promise<number> {
  if (!costCenterCode) return 0;

  const plans = await prisma.resourcePlan.findMany({
    where: {
      costCenter: costCenterCode,
      baselineId: null,
      project: { projectType: "internal" },
    },
    select: {
      id: true,
      utilizationPercentage: true,
      calculatedCosts: true,
      planningDate: true,
      sprint: { select: { startDate: true, endDate: true } },
      programIncrement: { select: { startDate: true, endDate: true } },
      program: { select: { attendanceFactor: true, dailyHours: true } },
    },
  });

  let updated = 0;
  for (const plan of plans) {
    const year = getTargetYearForPlan(plan);
    if (year === null) continue;
    const rate = getRateForYear(yearlyRates ?? null, year);
    const changed = await applyNewRateToPlan(plan, rate);
    if (changed) updated++;
  }

  return updated;
}

/**
 * Recompute `calculated_costs` for every non-baselined resource plan
 * whose `cost_rate.standard_cost_profile_id` matches the given profile
 * AND that belongs to a **customer** project.
 *
 * Returns the number of rows updated.
 */
export async function recalcResourcePlansForStandardProfile(
  standardCostProfileId: string,
  yearlyRates: Record<string, number> | null | undefined
): Promise<number> {
  if (!standardCostProfileId) return 0;

  const plans = await prisma.resourcePlan.findMany({
    where: {
      baselineId: null,
      project: { projectType: "customer" },
      costRate: { standardCostProfileId: standardCostProfileId },
    },
    select: {
      id: true,
      utilizationPercentage: true,
      calculatedCosts: true,
      planningDate: true,
      sprint: { select: { startDate: true, endDate: true } },
      programIncrement: { select: { startDate: true, endDate: true } },
      program: { select: { attendanceFactor: true, dailyHours: true } },
    },
  });

  let updated = 0;
  for (const plan of plans) {
    const year = getTargetYearForPlan(plan);
    if (year === null) continue;
    const rate = getRateForYear(yearlyRates ?? null, year);
    const changed = await applyNewRateToPlan(plan, rate);
    if (changed) updated++;
  }

  return updated;
}
