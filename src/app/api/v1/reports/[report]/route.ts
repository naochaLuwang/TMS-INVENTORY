import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  DEFAULT_RANGE_KEY,
  isRangeKey,
  istDayKey,
  resolveRange,
} from "@/lib/date-range";
import {
  getMovementReport,
  getStockValuationReport,
  MOVEMENT_REPORT_LIMIT,
} from "@/modules/reporting/server";
import {
  movementExportRows,
  MOVEMENT_REPORT_COLUMNS,
  STOCK_VALUATION_COLUMNS,
} from "@/modules/reporting/report-rows";
import {
  movementReportQuerySchema,
  reportFormatSchema,
  stockReportQuerySchema,
} from "@/modules/reporting/schemas";
import {
  toCsv,
  toXlsx,
  type ExportColumn,
  type ExportRow,
} from "@/modules/reporting/export";

function download(
  format: "csv" | "xlsx",
  name: string,
  sheetName: string,
  columns: ExportColumn[],
  rows: ExportRow[],
) {
  const filename = `${name}-${istDayKey()}`;

  if (format === "xlsx") {
    const bytes = toXlsx(columns, rows, sheetName);
    const body = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    return new NextResponse(body, {
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}.xlsx"`,
      },
    });
  }

  return new NextResponse(toCsv(columns, rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
    },
  });
}

function validationError(message: string | undefined) {
  return NextResponse.json(
    {
      error: "VALIDATION_FAILED",
      message: message ?? "Invalid report filters.",
    },
    { status: 400 },
  );
}

function truncatedError(message: string) {
  return NextResponse.json({ error: "TRUNCATED", message }, { status: 422 });
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ report: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "UNAUTHENTICATED" }, { status: 401 });
  }

  const { report } = await params;
  const search = Object.fromEntries(new URL(request.url).searchParams);
  const format = reportFormatSchema.parse(search.format);

  try {
    if (report === "stock") {
      const parsed = stockReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }

      const data = await getStockValuationReport({
        locationId: parsed.data.loc,
      });
      if (data.truncated) {
        return truncatedError(
          "More balance rows exist than can be read. Narrow the report to one location.",
        );
      }

      return download(
        format,
        "stock-valuation",
        "Stock valuation",
        STOCK_VALUATION_COLUMNS,
        data.rows,
      );
    }

    if (report === "movements") {
      const parsed = movementReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }

      const range = resolveRange(
        isRangeKey(search.range) ? search.range : DEFAULT_RANGE_KEY,
      );
      const data = await getMovementReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
        movementType: parsed.data.type,
      });
      if (data.truncated) {
        return truncatedError(
          `More than ${MOVEMENT_REPORT_LIMIT.toLocaleString("en-IN")} movements match. Narrow the date range or filters.`,
        );
      }

      return download(
        format,
        "movement-report",
        "Movements",
        MOVEMENT_REPORT_COLUMNS,
        movementExportRows(data.rows),
      );
    }

    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
