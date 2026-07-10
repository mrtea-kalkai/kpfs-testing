import { prisma } from "@/lib/prisma";

/**
 * Helper-Funktionen rund um die Prüfung, ob für ein Epic bzw. einen
 * Kostenträger bereits Ist-Daten (actual_hours) im System vorhanden sind.
 *
 * Die Verknüpfung zwischen Ist-Daten und einem Epic erfolgt über die
 * PSP-Elemente: Ein Datensatz in `actual_hours` gehört zu einem Epic, wenn
 * sein `pspElement` in der `pspElements`-Liste des Epics enthalten ist.
 *
 * Diese Prüfung wird benötigt, bevor ein Epic einem neuen Projekt zugeordnet
 * wird – sowohl beim direkten Bearbeiten eines Epics als auch beim Umstellen
 * eines Kostenträgers (das alle zugehörigen Epics mitzieht).
 */

/** Standard-Infomeldungen gemäss Anforderung. */
export const ISTDATEN_INFO_MESSAGES = {
  /**
   * Es sind keine Ist-Daten vorhanden – Umstellung erlaubt. Wird angezeigt,
   * wenn für das Epic PSP-Nummern hinterlegt sind und das Projekt umgeteilt
   * wurde (zentrale Infomeldung im Modal).
   */
  noIstdaten:
    "Bitte prüfen Sie, ob die hinterlegten PSP-Nummern für das neue Projekt angepasst werden müssen.",
  /**
   * Tooltip-/Meldungstext, wenn dem Epic bereits Ist-Werte zugewiesen sind und
   * die Umteilung daher nicht erlaubt ist.
   */
  hasIstdaten: (_ebene?: "Kostenträger" | "Epic") =>
    "Diesem Epic sind Ist-Werte zugewiesen, weshalb die Umteilung nicht vorgenommen werden kann.",
  /**
   * Tooltip-/Meldungstext, wenn dem Epic bereits Sachmittel zugewiesen sind und
   * die Umteilung daher nicht erlaubt ist.
   */
  hasSachmittel:
    "Diesem Epic sind bereits Sachmittel zugewiesen, weshalb die Umteilung nicht vorgenommen werden kann.",
  /**
   * Tooltip-/Meldungstext auf Kostenträger-Ebene: mindestens einem Epic des
   * Kostenträgers sind bereits Sachmittel zugewiesen.
   */
  costCenterHasSachmittel:
    "Mindestens einem Epic dieses Kostenträgers sind bereits Sachmittel zugewiesen. Eine Umteilung ist daher nicht möglich.",
  /**
   * Tooltip-/Meldungstext auf Kostenträger-Ebene: mindestens einem Epic des
   * Kostenträgers sind bereits Ist-Werte zugewiesen.
   */
  costCenterHasIstdaten:
    "Mindestens einem Epic dieses Kostenträgers sind Ist-Werte zugewiesen. Eine Umteilung ist daher nicht möglich.",
} as const;

/**
 * Prüft, ob für mindestens eines der übergebenen PSP-Elemente Ist-Daten
 * existieren. Leere / nicht gesetzte PSP-Elemente werden ignoriert.
 */
export async function hasIstdatenForPspElements(
  pspElements: string[] | null | undefined
): Promise<boolean> {
  const cleaned = (pspElements ?? [])
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter((p) => p.length > 0);

  if (cleaned.length === 0) return false;

  const count = await prisma.actualHour.count({
    where: {
      pspElement: { in: cleaned },
    },
  });

  return count > 0;
}

/**
 * Prüft, ob für ein einzelnes Epic (anhand seiner PSP-Elemente) Ist-Daten
 * vorhanden sind.
 */
export async function hasIstdatenForEpic(epicId: string): Promise<boolean> {
  const epic = await prisma.epic.findUnique({
    where: { id: epicId },
    select: { pspElements: true },
  });
  if (!epic) return false;
  return hasIstdatenForPspElements(epic.pspElements);
}

/**
 * Batch-Variante: ermittelt für eine Liste von Epics (mit ihren PSP-Elementen),
 * welche davon bereits Ist-Daten zugewiesen haben. Liefert die Menge der
 * Epic-IDs zurück, für die mindestens ein PSP-Element in `actual_hours`
 * vorkommt.
 *
 * Wird beim Laden der Epic-Verwaltung verwendet, um pro Epic zu entscheiden, ob
 * das Feld „Projekt *" editierbar ist – in einer einzigen DB-Abfrage statt pro
 * Epic.
 */
export async function epicsWithIstdaten(
  epics: { id: string; pspElements: string[] | null | undefined }[]
): Promise<Set<string>> {
  // Alle (getrimmten) PSP-Elemente über alle Epics einsammeln.
  const allPsp = new Set<string>();
  for (const epic of epics) {
    for (const p of epic.pspElements ?? []) {
      const trimmed = typeof p === "string" ? p.trim() : "";
      if (trimmed.length > 0) allPsp.add(trimmed);
    }
  }

  if (allPsp.size === 0) return new Set<string>();

  // Alle PSP-Elemente bestimmen, für die überhaupt Ist-Daten existieren.
  const rows = await prisma.actualHour.findMany({
    where: { pspElement: { in: Array.from(allPsp) } },
    select: { pspElement: true },
    distinct: ["pspElement"],
  });

  const pspWithIstdaten = new Set<string>();
  for (const r of rows) {
    if (r.pspElement) pspWithIstdaten.add(r.pspElement.trim());
  }

  // Pro Epic prüfen, ob mindestens eines seiner PSP-Elemente Ist-Daten hat.
  const result = new Set<string>();
  for (const epic of epics) {
    const has = (epic.pspElements ?? []).some((p) => {
      const trimmed = typeof p === "string" ? p.trim() : "";
      return trimmed.length > 0 && pspWithIstdaten.has(trimmed);
    });
    if (has) result.add(epic.id);
  }
  return result;
}
