import { withApiGuard } from "@/lib/api-guard";
import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import {
  KostenuebersichtData,
  KostenBlock,
  KostenRowKey,
  KOSTEN_ROW_LABELS,
  INTERN_LABEL,
  EXTERN_LABEL,
} from "@/lib/kostenuebersicht-types";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// The ordered rows as shown in the table.
const ROW_ORDER: KostenRowKey[] = [
  "budget",
  "freigegebenes_budget",
  "basisplanung",
  "istkosten",
  "plankosten",
  "forecast",
  "delta",
];

function sumBlock(block: KostenBlock, keys: string[], field: "total" | "intern" | "extern"): number {
  return keys.reduce((acc, k) => acc + (block[field][k] ?? 0), 0);
}

async function _POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      data?: KostenuebersichtData;
      selectedElements?: KostenRowKey[];
    };
    const data = body.data;
    if (!data) {
      return NextResponse.json({ success: false, error: "Keine Daten übergeben" }, { status: 400 });
    }

    const selected = new Set<KostenRowKey>(body.selectedElements ?? ROW_ORDER);
    // Forecast is always included (Delta basis).
    selected.add("forecast");

    const columnKeys = data.columns.map((c) => c.key);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "KPFS";
    workbook.created = new Date();
    const ws = workbook.addWorksheet("Kostenübersicht");

    // Header row.
    const header = ["", ...data.columns.map((c) => c.label), "Total"];
    const headerRow = ws.addRow(header);
    headerRow.font = { bold: true };
    headerRow.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF2F3B52" },
      };
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.alignment = { horizontal: "right" };
    });
    headerRow.getCell(1).alignment = { horizontal: "left" };

    const fmt = (n: number): number => Math.round(n * 10) / 10;

    for (const rowKey of ROW_ORDER) {
      if (!selected.has(rowKey)) continue;
      const block = data.blocks[rowKey];

      // Total row (bold).
      const totalVals = columnKeys.map((k) => fmt(block.total[k] ?? 0));
      const totalSum = fmt(sumBlock(block, columnKeys, "total"));
      const tRow = ws.addRow([KOSTEN_ROW_LABELS[rowKey], ...totalVals, totalSum]);
      tRow.font = { bold: true };

      // Intern row.
      const internVals = columnKeys.map((k) => fmt(block.intern[k] ?? 0));
      const internSum = fmt(sumBlock(block, columnKeys, "intern"));
      ws.addRow([`  ${INTERN_LABEL}`, ...internVals, internSum]);

      // Extern row.
      const externVals = columnKeys.map((k) => fmt(block.extern[k] ?? 0));
      const externSum = fmt(sumBlock(block, columnKeys, "extern"));
      ws.addRow([`  ${EXTERN_LABEL}`, ...externVals, externSum]);

      // Kumuliert row (cumulative of total across columns).
      let running = 0;
      const kumVals = columnKeys.map((k) => {
        running += block.total[k] ?? 0;
        return fmt(running);
      });
      const kRow = ws.addRow([`  kumuliert`, ...kumVals, ""]);
      kRow.font = { italic: true };
    }

    // Column widths.
    ws.getColumn(1).width = 32;
    for (let i = 2; i <= header.length; i++) {
      ws.getColumn(i).width = 12;
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `KPFS_Kostenuebersicht_${new Date()
      .toISOString()
      .slice(0, 10)
      .replace(/-/g, "")}.xlsx`;

    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("Kostenübersicht Export Error:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Unbekannter Fehler" },
      { status: 500 },
    );
  }
}

export const POST = withApiGuard(_POST, { mode: "read" });
