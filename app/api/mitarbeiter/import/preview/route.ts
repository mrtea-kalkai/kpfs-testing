import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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

export interface PreviewRow {
  rowNumber: number;
  personalNumber: string;
  lastName: string;
  firstName: string;
  email: string | null;
  funktion: string | null;
  departement: string | null;
  verwaltungseinheit: string | null;
  kostenstelle: string | null;
  errors: string[];
  isValid: boolean;
}

export interface PreviewResult {
  success: boolean;
  totalRows: number;
  validRows: number;
  invalidRows: number;
  rows: PreviewRow[];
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

function extractPersonalNumber(row: ExcelRow): string {
  const value = row.Personalnummer || row["Personal-Nr."] || row.PersonalNr;
  if (!value) return "";
  return normalizePersonalNumber(value);
}

function extractLastName(row: ExcelRow): string | null {
  const name = row.Nachname || row.Name;
  return normalizeString(name);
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

async function _POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "Keine Datei hochgeladen" }, { status: 400 });
    }

    const fileName = file.name.toLowerCase();
    if (!fileName.endsWith(".xlsx") && !fileName.endsWith(".xls")) {
      return NextResponse.json(
        { error: "Bitte laden Sie eine Excel-Datei (.xlsx) hoch" },
        { status: 400 }
      );
    }

    const buffer = await file.arrayBuffer();
    let workbook: XLSX.WorkBook;
    try {
      workbook = XLSX.read(buffer, { type: "array" });
    } catch (e) {
      return NextResponse.json(
        {
          error:
            "Die Datei konnte nicht als Excel-Datei gelesen werden. Bitte stellen Sie sicher, dass es sich um eine gültige .xlsx-Datei handelt.",
          details: e instanceof Error ? e.message : String(e),
        },
        { status: 400 }
      );
    }

    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      return NextResponse.json(
        { error: "Die Excel-Datei enthält keine Arbeitsblätter" },
        { status: 400 }
      );
    }

    const worksheet = workbook.Sheets[sheetName];
    const jsonData = XLSX.utils.sheet_to_json<ExcelRow>(worksheet, { defval: "" });

    if (jsonData.length === 0) {
      return NextResponse.json(
        { error: "Die Excel-Datei enthält keine Daten" },
        { status: 400 }
      );
    }

    // Existierende Werte für Validierung laden
    const departementSet = new Set(DEPARTEMENTE.map((d) => d.kuerzel));
    const verwaltungseinheitSet = new Set(VERWALTUNGSEINHEITEN.map((v) => v.kuerzel));

    // Auch inaktive Kostenstellen werden bei der Validierung akzeptiert,
    // damit Mitarbeiter mit historischen/inaktiven Kostensätzen importiert werden können.
    const kostenstellenTarife = await prisma.kostenstellenTarif.findMany({
      select: { costCenterId: true, name: true },
    });
    const kostenstelleSet = new Set<string>();
    kostenstellenTarife.forEach((k) => {
      kostenstelleSet.add(k.costCenterId);
      if (k.name) kostenstelleSet.add(k.name);
    });

    const previewRows: PreviewRow[] = [];
    const seenPersonalNumbers = new Map<string, number>();

    for (let i = 0; i < jsonData.length; i++) {
      const row = jsonData[i];
      const rowNumber = i + 2; // +1 für 1-Index, +1 für Header

      const errors: string[] = [];

      const personalNumber = extractPersonalNumber(row);
      const lastName = extractLastName(row);
      const firstName = extractFirstName(row);
      const email = extractEmail(row);
      const funktion = extractFunktion(row);
      const departement = extractDepartement(row);
      const verwaltungseinheit = extractVerwaltungseinheit(row);
      const kostenstelle = extractKostenstelle(row);

      // Personalnummer-Validierung
      if (!personalNumber) {
        errors.push("Personalnummer fehlt");
      } else if (!/^\d+$/.test(personalNumber)) {
        errors.push("Personalnummer darf nur Ziffern enthalten (keine Buchstaben)");
      } else {
        const prevRow = seenPersonalNumbers.get(personalNumber);
        if (prevRow !== undefined) {
          errors.push(`Personalnummer doppelt in Datei (auch in Zeile ${prevRow})`);
        } else {
          seenPersonalNumbers.set(personalNumber, rowNumber);
        }
      }

      // Name / Vorname
      if (!lastName) errors.push("Nachname fehlt");
      if (!firstName) errors.push("Vorname fehlt");

      // Departement
      if (!departement) {
        errors.push("Departement fehlt");
      } else if (!departementSet.has(departement)) {
        errors.push(`Departement "${departement}" existiert nicht im System`);
      }

      // Verwaltungseinheit
      if (!verwaltungseinheit) {
        errors.push("Verwaltungseinheit fehlt");
      } else if (!verwaltungseinheitSet.has(verwaltungseinheit)) {
        errors.push(`Verwaltungseinheit "${verwaltungseinheit}" existiert nicht im System`);
      } else if (departement && departementSet.has(departement)) {
        // Check Konsistenz: gehört VE zum Departement?
        const ve = VERWALTUNGSEINHEITEN.find((v) => v.kuerzel === verwaltungseinheit);
        if (ve && ve.departementKuerzel !== departement) {
          errors.push(
            `Verwaltungseinheit "${verwaltungseinheit}" gehört nicht zum Departement "${departement}"`
          );
        }
      }

      // Kostenstelle
      if (kostenstelle && !kostenstelleSet.has(kostenstelle)) {
        errors.push(`Kostenstelle "${kostenstelle}" existiert nicht im System`);
      }

      previewRows.push({
        rowNumber,
        personalNumber,
        lastName: lastName || "",
        firstName: firstName || "",
        email,
        funktion,
        departement,
        verwaltungseinheit,
        kostenstelle,
        errors,
        isValid: errors.length === 0,
      });
    }

    const validRows = previewRows.filter((r) => r.isValid).length;
    const invalidRows = previewRows.length - validRows;

    const result: PreviewResult = {
      success: true,
      totalRows: previewRows.length,
      validRows,
      invalidRows,
      rows: previewRows,
    };

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("Error in preview import:", error);
    const errorMessage = error instanceof Error ? error.message : "Unbekannter Fehler";
    return NextResponse.json(
      { error: "Fehler beim Verarbeiten der Datei", details: errorMessage },
      { status: 500 }
    );
  }
}


export const POST = withApiGuard(_POST);
