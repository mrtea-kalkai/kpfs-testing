import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

// TZ-sicheres Parsen eines yyyy-MM-dd Strings als UTC-Mitternacht.
function parseBookingDate(s: string): Date {
  const datePart = s.length >= 10 ? s.slice(0, 10) : s;
  return new Date(`${datePart}T00:00:00.000Z`);
}

// TZ-sicheres Formatieren als dd.MM.yyyy (UTC-Komponenten).
function formatDeDate(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const y = d.getUTCFullYear();
  return `${day}.${m}.${y}`;
}

// ============================================================================
// Types
// ============================================================================

interface ValidationRow {
  rowIndex: number;
  personalnummer: string;
  name: string;
  datum: string; // ISO date string
  senderkostenstelle: string;
  leistungsartKurztext: string;
  leistungsartCode: string;
  empfaenger: string; // PSP Element
}

interface ValidationError {
  row: number;
  rows?: number[];
  field: string;
  message: string;
  severity: "critical" | "warning";
  value?: string;
}

interface ValidationResult {
  success: boolean;
  errors: ValidationError[];
  stats: {
    totalRows: number;
    criticalErrors: number;
    warnings: number;
    validRows: number;
  };
}

// ============================================================================
// POST /api/actual-hours/validate
// ============================================================================

async function _POST(request: NextRequest): Promise<NextResponse<ValidationResult>> {
  try {
    const body = await request.json();
    const { rows, dateFrom, dateTo } = body as {
      rows: ValidationRow[];
      dateFrom: string;
      dateTo: string;
    };

    if (!rows || !Array.isArray(rows)) {
      return NextResponse.json({
        success: false,
        errors: [{ row: 0, field: "rows", message: "Keine Daten zum Validieren", severity: "critical" }],
        stats: { totalRows: 0, criticalErrors: 1, warnings: 0, validRows: 0 },
      });
    }

    const errors: ValidationError[] = [];

    // ========================================================================
    // 1. Load reference data from database
    // ========================================================================

    // Get all Mitarbeiter (employees)
    const mitarbeiter = await prisma.mitarbeiter.findMany({
      select: {
        personalNumber: true,
        firstName: true,
        lastName: true,
        isActive: true,
      },
    });
    const mitarbeiterByNumber = new Map(
      mitarbeiter.map((m) => [
        m.personalNumber.toLowerCase().trim(),
        { ...m, fullName: `${m.lastName}, ${m.firstName}`.toLowerCase().trim() },
      ])
    );

    // Get all Kostenstellen-Tarife (cost center rates)
    const kostenstellenTarife = await prisma.kostenstellenTarif.findMany({
      select: {
        costCenterId: true,
        name: true,
        isActive: true,
      },
    });
    const kostenstellenSet = new Set(
      kostenstellenTarife.map((k) => k.costCenterId.toLowerCase().trim())
    );

    // Get all StandardCostProfiles with their Leistungsart codes (internalId and externalId)
    const standardProfiles = await prisma.standardCostProfile.findMany({
      select: {
        id: true,
        name: true,
        internalId: true,
        externalId: true,
        isActive: true,
      },
    });
    
    // Build a map of Leistungsart codes to profile info
    const leistungsartToProfile = new Map<string, { profileName: string; isActive: boolean; type: 'intern' | 'extern' }>();
    for (const profile of standardProfiles) {
      if (profile.internalId) {
        leistungsartToProfile.set(profile.internalId.toLowerCase().trim(), {
          profileName: profile.name,
          isActive: profile.isActive,
          type: 'intern',
        });
      }
      if (profile.externalId) {
        leistungsartToProfile.set(profile.externalId.toLowerCase().trim(), {
          profileName: profile.name,
          isActive: profile.isActive,
          type: 'extern',
        });
      }
    }

    // Get all Epics with PSP elements (PSP-Elemente sind ausschliesslich Epics zugeordnet)
    const epics = await prisma.epic.findMany({
      select: {
        id: true,
        name: true,
        pspElements: true,
        projectId: true,
        project: {
          select: {
            id: true,
            name: true,
            startDate: true,
            endDate: true,
            isActive: true,
          },
        },
      },
    });

    // Build PSP -> Project mapping. Ein PSP-Element gilt nur dann als gültig,
    // wenn es als pspElement an einem Epic hinterlegt ist.
    const pspToProject = new Map<
      string,
      {
        projectId: string | null;
        projectName: string | null;
        epicName: string;
        startDate: Date | null;
        endDate: Date | null;
        isActive: boolean;
      }
    >();

    // From epics (pspElements)
    for (const epic of epics) {
      if (!epic.pspElements) continue;
      for (const psp of epic.pspElements) {
        if (!psp) continue;
        pspToProject.set(psp.toLowerCase().trim(), {
          projectId: epic.project?.id ?? null,
          projectName: epic.project?.name ?? null,
          epicName: epic.name,
          startDate: epic.project?.startDate ?? null,
          endDate: epic.project?.endDate ?? null,
          isActive: epic.project?.isActive ?? true,
        });
      }
    }

    // ========================================================================
    // 2. Validate each row
    // ========================================================================

    const rowsWithErrors = new Set<number>();
    
    // Track unique errors to avoid duplicates
    // Key format: "row|field|severity|messageHash"
    const seenErrors = new Set<string>();
    
    const addError = (error: ValidationError) => {
      // Create a unique key for this error
      const key = `${error.row}|${error.field}|${error.severity}|${error.message}`;
      if (!seenErrors.has(key)) {
        seenErrors.add(key);
        errors.push(error);
      }
    };

    for (const row of rows) {
      const rowNum = row.rowIndex + 2; // +1 für 1-basiert, +1 für die Titelzeile in der Excel-Datei

      // ----------------------------------------------------------------------
      // CRITICAL (RED): Personalnummer does not exist
      // ----------------------------------------------------------------------
      const personnelKey = row.personalnummer?.toLowerCase().trim() || "";
      const employee = mitarbeiterByNumber.get(personnelKey);

      if (!personnelKey) {
        addError({
          row: rowNum,
          field: "Personalnummer",
          message: "Personalnummer ist leer",
          severity: "critical",
          value: row.personalnummer,
        });
        rowsWithErrors.add(rowNum);
      } else if (!employee) {
        addError({
          row: rowNum,
          field: "Personalnummer",
          message: `Mitarbeiter mit Personalnummer "${row.personalnummer}" existiert nicht im System`,
          severity: "critical",
          value: row.personalnummer,
        });
        rowsWithErrors.add(rowNum);
      } else if (!employee.isActive) {
        addError({
          row: rowNum,
          field: "Personalnummer",
          message: `Mitarbeiter "${row.personalnummer}" ist inaktiv`,
          severity: "warning",
          value: row.personalnummer,
        });
      }

      // ----------------------------------------------------------------------
      // WARNING (YELLOW): Name differs from database
      // ----------------------------------------------------------------------
      if (employee && row.name) {
        const excelName = row.name.toLowerCase().trim();
        const dbName = employee.fullName;
        
        // Normalize names for comparison: remove commas and extra spaces, then compare
        const normalizeNameForComparison = (name: string): string => {
          return name
            .toLowerCase()
            .replace(/,/g, ' ')  // Replace commas with spaces
            .replace(/\s+/g, ' ') // Collapse multiple spaces to single space
            .trim();
        };
        
        const normalizedExcelName = normalizeNameForComparison(excelName);
        const normalizedDbName = normalizeNameForComparison(dbName);
        
        // Check if normalized names are different
        if (excelName && dbName && normalizedExcelName !== normalizedDbName) {
          // Additional check: compare sorted name parts (handles "Vorname Nachname" vs "Nachname Vorname")
          const sortedExcelParts = normalizedExcelName.split(' ').filter(p => p.length > 0).sort().join(' ');
          const sortedDbParts = normalizedDbName.split(' ').filter(p => p.length > 0).sort().join(' ');
          
          // Only warn if the names are truly different (not just reordered or with/without comma)
          if (sortedExcelParts !== sortedDbParts) {
            // Simple similarity check - if they share significant parts
            const excelParts = normalizedExcelName.split(' ').filter(p => p.length > 1);
            const dbParts = normalizedDbName.split(' ').filter(p => p.length > 1);
            const hasCommonPart = excelParts.some(ep => dbParts.some(dp => dp.includes(ep) || ep.includes(dp)));
            
            const formattedDbName = employee.fullName
              .split(',')
              .map(s => s.trim())
              .map(s => s.charAt(0).toUpperCase() + s.slice(1))
              .join(', ');
            
            if (hasCommonPart) {
              addError({
                row: rowNum,
                field: "Name",
                message: `Name "${row.name}" weicht ab von Datenbank: "${formattedDbName}"`,
                severity: "warning",
                value: row.name,
              });
            } else {
              addError({
                row: rowNum,
                field: "Name",
                message: `Name "${row.name}" stimmt nicht mit Personalnummer überein (erwartet: "${formattedDbName}")`,
                severity: "warning",
                value: row.name,
              });
            }
          }
        }
      }

      // ----------------------------------------------------------------------
      // CRITICAL (RED): Sender-Kostenstelle does not exist
      // ----------------------------------------------------------------------
      const kostenstelleKey = row.senderkostenstelle?.toLowerCase().trim() || "";
      if (!kostenstelleKey) {
        addError({
          row: rowNum,
          field: "Senderkostenstelle",
          message: "Senderkostenstelle ist leer",
          severity: "critical",
          value: row.senderkostenstelle,
        });
        rowsWithErrors.add(rowNum);
      } else if (!kostenstellenSet.has(kostenstelleKey)) {
        addError({
          row: rowNum,
          field: "Senderkostenstelle",
          message: `Kostenstelle "${row.senderkostenstelle}" existiert nicht im System`,
          severity: "critical",
          value: row.senderkostenstelle,
        });
        rowsWithErrors.add(rowNum);
      }

      // ----------------------------------------------------------------------
      // CRITICAL (RED): Leistungsart-Code does not exist in StandardCostProfiles
      // ----------------------------------------------------------------------
      const laCode = row.leistungsartCode?.toLowerCase().trim() || "";
      const profileInfo = leistungsartToProfile.get(laCode);

      if (!laCode) {
        addError({
          row: rowNum,
          field: "Leistungsart",
          message: "Leistungsart-Code ist leer",
          severity: "critical",
          value: row.leistungsartCode,
        });
        rowsWithErrors.add(rowNum);
      } else if (!profileInfo) {
        addError({
          row: rowNum,
          field: "Leistungsart",
          message: `Leistungsart-Code "${row.leistungsartCode}" existiert nicht in den Standardprofilen (weder als Leistungsart Intern noch Extern)`,
          severity: "critical",
          value: row.leistungsartCode,
        });
        rowsWithErrors.add(rowNum);
      } else if (!profileInfo.isActive) {
        addError({
          row: rowNum,
          field: "Leistungsart",
          message: `Standardprofil "${profileInfo.profileName}" für Leistungsart "${row.leistungsartCode}" ist inaktiv`,
          severity: "warning",
          value: row.leistungsartCode,
        });
      }

      // ----------------------------------------------------------------------
      // WARNING (YELLOW): Leistungsart Kurztext differs from profile name
      // ----------------------------------------------------------------------
      if (profileInfo && row.leistungsartKurztext) {
        const excelLA = row.leistungsartKurztext.toLowerCase().trim();
        const dbLA = profileInfo.profileName.toLowerCase().trim();
        
        if (excelLA !== dbLA) {
          addError({
            row: rowNum,
            field: "Leistungsart Kurztext",
            message: `Leistungsart "${row.leistungsartKurztext}" weicht ab von Standardprofil: "${profileInfo.profileName}" (${profileInfo.type})`,
            severity: "warning",
            value: row.leistungsartKurztext,
          });
        }
      }

      // ----------------------------------------------------------------------
      // CRITICAL (RED): PSP Element (Empfänger) does not exist
      // ----------------------------------------------------------------------
      const pspKey = row.empfaenger?.toLowerCase().trim() || "";
      const projectInfo = pspToProject.get(pspKey);

      if (!pspKey) {
        addError({
          row: rowNum,
          field: "Empfänger (PSP)",
          message: "PSP-Element (Empfänger) ist leer",
          severity: "critical",
          value: row.empfaenger,
        });
        rowsWithErrors.add(rowNum);
      } else if (!projectInfo) {
        addError({
          row: rowNum,
          field: "Empfänger (PSP)",
          message: `Allg. Empfänger "${row.empfaenger}" ist nicht als PSP-Element eines Epics im System hinterlegt`,
          severity: "critical",
          value: row.empfaenger,
        });
        rowsWithErrors.add(rowNum);
      } else {
        // ----------------------------------------------------------------------
        // WARNING (YELLOW): Date is outside project time window
        // ----------------------------------------------------------------------
        if (row.datum && projectInfo.startDate && projectInfo.endDate) {
          const bookingDate = parseBookingDate(row.datum);
          const projectStart = new Date(projectInfo.startDate);
          const projectEnd = new Date(projectInfo.endDate);

          if (bookingDate < projectStart || bookingDate > projectEnd) {
            addError({
              row: rowNum,
              field: "Datum/Projekt",
              message: `Buchungsdatum ${formatDeDate(bookingDate)} liegt ausserhalb des Projektzeitraums "${projectInfo.projectName ?? projectInfo.epicName}" (${formatDeDate(projectStart)} – ${formatDeDate(projectEnd)})`,
              severity: "warning",
              value: row.datum,
            });
            // Note: Not adding to rowsWithErrors since this is now a warning, not critical
          }
        }

        // Check if project is active
        if (!projectInfo.isActive) {
          addError({
            row: rowNum,
            field: "Empfänger (PSP)",
            message: `Projekt "${projectInfo.projectName ?? projectInfo.epicName}" für PSP "${row.empfaenger}" ist inaktiv`,
            severity: "warning",
            value: row.empfaenger,
          });
        }
      }
    }

    // ========================================================================
    // 3. Calculate statistics
    // ========================================================================

    const criticalErrors = errors.filter((e) => e.severity === "critical").length;
    const warnings = errors.filter((e) => e.severity === "warning").length;
    const validRows = rows.length - rowsWithErrors.size;

    return NextResponse.json({
      success: criticalErrors === 0,
      errors,
      stats: {
        totalRows: rows.length,
        criticalErrors,
        warnings,
        validRows,
      },
    });
  } catch (error) {
    console.error("Validation error:", error);
    return NextResponse.json({
      success: false,
      errors: [
        {
          row: 0,
          field: "System",
          message: error instanceof Error ? error.message : "Unbekannter Fehler bei der Validierung",
          severity: "critical",
        },
      ],
      stats: { totalRows: 0, criticalErrors: 1, warnings: 0, validRows: 0 },
    });
  }
}


export const POST = withApiGuard(_POST);
