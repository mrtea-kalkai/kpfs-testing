import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { FteType } from "@/app/generated/prisma/enums";
import * as XLSX from "xlsx";
import {
  DEPARTEMENTE,
  VERWALTUNGSEINHEITEN,
} from "@/lib/departemente-config";

export const dynamic = "force-dynamic";

interface ExcelRow {
  Personalnummer?: string;
  "Personal-Nr."?: string;
  PersonalNr?: string;
  Name?: string;
  Nachname?: string;
  Vorname?: string;
  "E-Mail"?: string;
  Email?: string;
  Funktion?: string;
  Rolle?: string;
  Kostenstelle?: string;
  "Kostenstellen-Nr."?: string;
  KST?: string;
  Anstellung?: string;
  Typ?: string;
  Departement?: string;
  Dep?: string;
  "Dep."?: string;
  Verwaltungseinheit?: string;
  VE?: string;
}

interface ImportLogEntry {
  type: "created" | "updated" | "error" | "orphan";
  personalNumber: string;
  name: string;
  message: string;
  changes?: Record<string, { old: string | null; new: string | null }>;
}

interface ImportResult {
  success: boolean;
  created: number;
  updated: number;
  errors: number;
  orphans: number;
  log: ImportLogEntry[];
  orphanedMitarbeiter: {
    id: string;
    personalNumber: string;
    firstName: string;
    lastName: string;
  }[];
}

interface CommitRow {
  rowNumber: number;
  personalNumber: string;
  lastName: string;
  firstName: string;
  email: string | null;
  funktion: string | null;
  departement: string | null;
  verwaltungseinheit: string | null;
  kostenstelle: string | null;
}

function normalizePersonalNumber(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value).trim();
}

function normalizeString(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const s = String(value).trim();
  return s === "" ? null : s;
}

function deriveAnstellungFromPersonalnummer(personalNumber: string): FteType | null {
  if (!personalNumber) return null;
  const firstChar = personalNumber.charAt(0);
  if (firstChar === "8") return "intern";
  if (firstChar === "6") return "extern";
  return null;
}

function extractPersonalNumber(row: ExcelRow): string | null {
  const value = row.Personalnummer || row["Personal-Nr."] || row.PersonalNr;
  if (!value) return null;
  return normalizePersonalNumber(value);
}

function extractLastName(row: ExcelRow): string | null {
  return normalizeString(row.Nachname || row.Name);
}

function extractFirstName(row: ExcelRow): string | null {
  return normalizeString(row.Vorname);
}

function extractEmail(row: ExcelRow): string | null {
  const email = normalizeString(row["E-Mail"] || row.Email);
  return email ? email.toLowerCase() : email;
}

function extractFunktion(row: ExcelRow): string | null {
  return normalizeString(row.Funktion || row.Rolle);
}

function extractKostenstelle(row: ExcelRow): string | null {
  return normalizeString(row.Kostenstelle || row["Kostenstellen-Nr."] || row.KST);
}

function extractDepartement(row: ExcelRow): string | null {
  return normalizeString(row.Departement || row.Dep || row["Dep."]);
}

function extractVerwaltungseinheit(row: ExcelRow): string | null {
  return normalizeString(row.Verwaltungseinheit || row.VE);
}

/**
 * Performs the actual database import for a list of pre-validated rows.
 */
async function commitRows(rows: CommitRow[]): Promise<ImportResult> {
  const existingMitarbeiter = await prisma.mitarbeiter.findMany({
    where: { isActive: true },
  });

  const existingMap = new Map<
    string,
    {
      id: string;
      personalNumber: string;
      firstName: string;
      lastName: string;
      email: string | null;
      supplier: string | null;
      anstellung: FteType | null;
      departement: string | null;
      verwaltungseinheit: string | null;
      costCenters: Record<string, string> | null;
    }
  >();

  existingMitarbeiter.forEach((m) => {
    existingMap.set(m.personalNumber, {
      id: m.id,
      personalNumber: m.personalNumber,
      firstName: m.firstName,
      lastName: m.lastName,
      email: m.email,
      supplier: m.supplier,
      anstellung: m.anstellung,
      departement: m.departement,
      verwaltungseinheit: m.verwaltungseinheit,
      costCenters: m.costCenters as Record<string, string> | null,
    });
  });

  // Auch inaktive Kostenstellen einbeziehen, damit Mitarbeiter mit historischen
  // Kostensätzen korrekt importiert/aktualisiert werden können.
  const kostenstellenTarife = await prisma.kostenstellenTarif.findMany();
  const kostenstelleByKey = new Map<string, string>();
  kostenstellenTarife.forEach((kst) => {
    kostenstelleByKey.set(kst.costCenterId, kst.id);
    if (kst.name) kostenstelleByKey.set(kst.name, kst.id);
  });

  const importResult: ImportResult = {
    success: true,
    created: 0,
    updated: 0,
    errors: 0,
    orphans: 0,
    log: [],
    orphanedMitarbeiter: [],
  };

  const currentYear = new Date().getFullYear().toString();
  const processedPersonalNumbers = new Set<string>();

  for (const row of rows) {
    try {
      const {
        personalNumber,
        lastName,
        firstName,
        email,
        funktion,
        departement,
        verwaltungseinheit,
        kostenstelle,
      } = row;

      processedPersonalNumbers.add(personalNumber);

      const anstellung = deriveAnstellungFromPersonalnummer(personalNumber);

      const kostenstelleId = kostenstelle ? kostenstelleByKey.get(kostenstelle) ?? null : null;

      const existing = existingMap.get(personalNumber);

      if (existing) {
        const changes: Record<string, { old: string | null; new: string | null }> = {};
        const updateData: Record<string, unknown> = {};

        if (lastName !== existing.lastName) {
          changes["Name"] = { old: existing.lastName, new: lastName };
          updateData.lastName = lastName;
        }
        if (firstName !== existing.firstName) {
          changes["Vorname"] = { old: existing.firstName, new: firstName };
          updateData.firstName = firstName;
        }
        if (email !== existing.email) {
          changes["E-Mail"] = { old: existing.email, new: email };
          updateData.email = email;
        }
        if (funktion !== existing.supplier) {
          changes["Funktion"] = { old: existing.supplier, new: funktion };
          updateData.supplier = funktion;
        }
        if (departement && departement !== existing.departement) {
          changes["Departement"] = { old: existing.departement, new: departement };
          updateData.departement = departement;
        }
        if (verwaltungseinheit && verwaltungseinheit !== existing.verwaltungseinheit) {
          changes["Verwaltungseinheit"] = { old: existing.verwaltungseinheit, new: verwaltungseinheit };
          updateData.verwaltungseinheit = verwaltungseinheit;
        }
        if (anstellung && anstellung !== existing.anstellung) {
          changes["Anstellung"] = { old: existing.anstellung, new: anstellung };
          updateData.anstellung = anstellung;
        }

        const existingCostCenters = existing.costCenters || {};
        const currentCostCenterId = existingCostCenters[currentYear] || null;

        if (kostenstelleId !== currentCostCenterId) {
          const oldKst = currentCostCenterId
            ? kostenstellenTarife.find((k) => k.id === currentCostCenterId)?.costCenterId || currentCostCenterId
            : null;
          const newKst = kostenstelleId
            ? kostenstellenTarife.find((k) => k.id === kostenstelleId)?.costCenterId || kostenstelleId
            : null;
          changes[`Kostenstelle ${currentYear}`] = { old: oldKst, new: newKst };

          const updatedCostCenters = { ...existingCostCenters };
          if (kostenstelleId) {
            updatedCostCenters[currentYear] = kostenstelleId;
          } else {
            delete updatedCostCenters[currentYear];
          }
          updateData.costCenters = updatedCostCenters;
        }

        if (Object.keys(updateData).length > 0) {
          await prisma.mitarbeiter.update({
            where: { id: existing.id },
            data: updateData,
          });

          importResult.updated++;
          importResult.log.push({
            type: "updated",
            personalNumber,
            name: `${firstName} ${lastName}`,
            message: `Aktualisiert: ${Object.keys(changes).join(", ")}`,
            changes,
          });
        }
      } else {
        const costCenters: Record<string, string> = {};
        if (kostenstelleId) {
          costCenters[currentYear] = kostenstelleId;
        }

        await prisma.mitarbeiter.create({
          data: {
            personalNumber,
            lastName,
            firstName,
            email,
            supplier: funktion,
            anstellung,
            departement: departement || "EFD",
            verwaltungseinheit: verwaltungseinheit || "BIT",
            costCenters,
            isActive: true,
          },
        });

        importResult.created++;
        importResult.log.push({
          type: "created",
          personalNumber,
          name: `${firstName} ${lastName}`,
          message: "Neu angelegt",
        });
      }
    } catch (rowError: unknown) {
      const errorMessage = rowError instanceof Error ? rowError.message : "Unbekannter Fehler";
      importResult.errors++;
      importResult.log.push({
        type: "error",
        personalNumber: row.personalNumber || "",
        name: `${row.firstName} ${row.lastName}`,
        message: `Zeile ${row.rowNumber}: ${errorMessage}`,
      });
    }
  }

  // Orphans erkennen
  existingMitarbeiter.forEach((m) => {
    if (!processedPersonalNumbers.has(m.personalNumber)) {
      importResult.orphans++;
      importResult.orphanedMitarbeiter.push({
        id: m.id,
        personalNumber: m.personalNumber,
        firstName: m.firstName,
        lastName: m.lastName,
      });
      importResult.log.push({
        type: "orphan",
        personalNumber: m.personalNumber,
        name: `${m.firstName} ${m.lastName}`,
        message: "Nicht in Import-Datei vorhanden - prüfen ob zu deaktivieren",
      });
    }
  });

  return importResult;
}

async function _POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") || "";

    // Modus 1: JSON-basierter Commit (nach Vorschau)
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { rows?: CommitRow[] };
      const rows = body.rows || [];

      if (rows.length === 0) {
        return NextResponse.json(
          { error: "Keine zu importierenden Zeilen vorhanden" },
          { status: 400 }
        );
      }

      // Server-seitige Re-Validierung
      const departementSet = new Set(DEPARTEMENTE.map((d) => d.kuerzel));
      const verwaltungseinheitSet = new Set(VERWALTUNGSEINHEITEN.map((v) => v.kuerzel));

      // Auch inaktive Kostenstellen werden bei der Validierung akzeptiert.
      const kostenstellenTarife = await prisma.kostenstellenTarif.findMany({
        select: { costCenterId: true, name: true },
      });
      const kostenstelleSet = new Set<string>();
      kostenstellenTarife.forEach((k) => {
        kostenstelleSet.add(k.costCenterId);
        if (k.name) kostenstelleSet.add(k.name);
      });

      const validRows: CommitRow[] = [];
      for (const r of rows) {
        if (!r.personalNumber || !/^\d+$/.test(r.personalNumber)) continue;
        if (!r.lastName || !r.firstName) continue;
        if (!r.departement || !departementSet.has(r.departement)) continue;
        if (!r.verwaltungseinheit || !verwaltungseinheitSet.has(r.verwaltungseinheit)) continue;
        if (r.kostenstelle && !kostenstelleSet.has(r.kostenstelle)) continue;
        validRows.push(r);
      }

      if (validRows.length === 0) {
        return NextResponse.json(
          { error: "Keine gültigen Zeilen zum Importieren gefunden" },
          { status: 400 }
        );
      }

      const result = await commitRows(validRows);
      return NextResponse.json(result);
    }

    // Modus 2 (Legacy): FormData mit Excel-Datei (direkter Import ohne Vorschau)
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Keine Datei hochgeladen" }, { status: 400 });
    }

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      return NextResponse.json(
        { error: "Die Excel-Datei enthält keine Arbeitsblätter" },
        { status: 400 }
      );
    }

    const worksheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json<ExcelRow>(worksheet);

    if (jsonData.length === 0) {
      return NextResponse.json(
        { error: "Die Excel-Datei enthält keine Daten" },
        { status: 400 }
      );
    }

    const rows: CommitRow[] = [];
    for (let i = 0; i < jsonData.length; i++) {
      const row = jsonData[i];
      const rowNumber = i + 2;
      const personalNumber = extractPersonalNumber(row);
      const lastName = extractLastName(row);
      const firstName = extractFirstName(row);
      if (!personalNumber || !lastName || !firstName) continue;
      if (!/^\d+$/.test(personalNumber)) continue;

      rows.push({
        rowNumber,
        personalNumber,
        lastName,
        firstName,
        email: extractEmail(row),
        funktion: extractFunktion(row),
        departement: extractDepartement(row),
        verwaltungseinheit: extractVerwaltungseinheit(row),
        kostenstelle: extractKostenstelle(row),
      });
    }

    const result = await commitRows(rows);
    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error importing mitarbeiter:", error);
    const errorMessage = error instanceof Error ? error.message : "Unbekannter Fehler";
    return NextResponse.json(
      { error: "Fehler beim Import", details: errorMessage },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
