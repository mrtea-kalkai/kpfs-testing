import { prisma } from "@/lib/prisma";

/**
 * Counts the number of Sachmittel *table rows* linked to a given epic, matching
 * exactly how the Sachmittelplanung page (/planung/sachmittel) groups its rows.
 *
 * On that page, multiple CostPlan records (across different years, months and
 * statuses) are collapsed into a single visible row using the composite key:
 *
 *   `${project_id}-${cost_category}-${epic_id}-${supplier}-${subject}`
 *
 * Since we count for a single epic, `epic_id` is constant, so the number of
 * rows equals the number of *distinct* combinations of
 * (projectId, costCategory, supplier, subject) among the epic's cost plans.
 *
 * This is what should be reported to the user when a delete is blocked, rather
 * than the raw count of CostPlan records (which over-counts because of the
 * per-year/per-month/per-status splitting).
 */
export async function countLinkedSachmittelRows(epicId: string): Promise<number> {
  const costPlans = await prisma.costPlan.findMany({
    where: { epicId },
    select: {
      projectId: true,
      costCategory: true,
      supplier: true,
      subject: true,
    },
  });

  const rowKeys = new Set<string>();
  for (const plan of costPlans) {
    const key = `${plan.projectId ?? "none"}-${plan.costCategory ?? ""}-${plan.supplier ?? "none"}-${plan.subject ?? "none"}`;
    rowKeys.add(key);
  }

  return rowKeys.size;
}

/**
 * Returns true if at least one Sachmittel (CostPlan) entry is linked to the
 * given epic. The Sachmittelplanung page (/planung/sachmittel) assigns
 * Sachmittel to an epic via `CostPlan.epicId`, so a single linked CostPlan
 * record is enough to consider the epic as "has Sachmittel".
 */
export async function hasSachmittelForEpic(epicId: string): Promise<boolean> {
  const count = await prisma.costPlan.count({
    where: { epicId },
  });
  return count > 0;
}

/**
 * Batch-variant of {@link hasSachmittelForEpic}: for the given list of epic ids
 * it returns the set of ids that have at least one linked Sachmittel
 * (CostPlan) entry. Used to compute the per-epic "Projekt editierbar?" flags
 * for a whole table in a single query.
 */
export async function epicsWithSachmittel(
  epicIds: string[]
): Promise<Set<string>> {
  if (epicIds.length === 0) return new Set<string>();

  const grouped = await prisma.costPlan.groupBy({
    by: ["epicId"],
    where: { epicId: { in: epicIds } },
    _count: { _all: true },
  });

  const result = new Set<string>();
  for (const g of grouped) {
    if (g.epicId && g._count._all > 0) {
      result.add(g.epicId);
    }
  }
  return result;
}
