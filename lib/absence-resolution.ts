import { prisma } from "@/lib/prisma";

/**
 * Resolve `Absence.userId` values to `Mitarbeiter` (HR) ids.
 *
 * Absences are referenced by `userId`, but that column can hold one of two
 * different identity systems for the same physical person:
 *   - a `User` (auth) id    -> used when a person creates their own absence
 *   - a `Mitarbeiter` (HR) id -> used when a KPFS administrator creates an
 *     absence on behalf of an employee via the Mitarbeiter-Auswahl.
 *
 * These ids differ for the same person; the only shared attribute is the
 * e-mail address. This helper resolves each incoming `userId` to a
 * `Mitarbeiter` id via that e-mail (or directly when the `userId` already is a
 * Mitarbeiter id).
 *
 * The same logic lives inline in `app/api/absences/route.ts` (the
 * `resolve_mitarbeiter` GET branch); both call sites must stay behaviourally
 * identical.
 */
export async function resolveUserIdsToMitarbeiterIds(
  userIds: string[],
): Promise<Map<string, string | null>> {
  const result = new Map<string, string | null>();
  const uniqueUserIds = Array.from(new Set(userIds));
  if (uniqueUserIds.length === 0) return result;

  const [usersById, mitarbeiterById] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: uniqueUserIds } },
      select: { id: true, email: true },
    }),
    prisma.mitarbeiter.findMany({
      where: { id: { in: uniqueUserIds } },
      select: { id: true, email: true },
    }),
  ]);

  // userId -> email (Mitarbeiter email takes precedence as it is the HR record)
  const emailByUserId = new Map<string, string>();
  for (const u of usersById) {
    if (u.email) emailByUserId.set(u.id, u.email.toLowerCase());
  }
  for (const m of mitarbeiterById) {
    if (m.email) emailByUserId.set(m.id, m.email.toLowerCase());
  }

  // Any userId that is itself a Mitarbeiter id maps directly.
  const directMitarbeiterIds = new Set(mitarbeiterById.map((m) => m.id));

  // email -> mitarbeiterId
  const involvedEmails = Array.from(new Set(emailByUserId.values()));
  const mitarbeiterByEmail = involvedEmails.length
    ? await prisma.mitarbeiter.findMany({
        where: { email: { in: involvedEmails, mode: "insensitive" } },
        select: { id: true, email: true },
      })
    : [];
  const mitarbeiterIdByEmail = new Map<string, string>();
  for (const m of mitarbeiterByEmail) {
    if (m.email) mitarbeiterIdByEmail.set(m.email.toLowerCase(), m.id);
  }

  for (const userId of uniqueUserIds) {
    if (directMitarbeiterIds.has(userId)) {
      result.set(userId, userId);
      continue;
    }
    const email = emailByUserId.get(userId);
    result.set(userId, email ? mitarbeiterIdByEmail.get(email) ?? null : null);
  }

  return result;
}
