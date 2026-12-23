import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { istDayKey, resolveReportWindow } from "@/lib/date-range";
import {
  getAssociateCouponReport,
  getConversionReport,
  getDuesAgingReport,
  getGrossMarginReport,
  getGstReport,
  getGstr1ExportData,
  getItemQuantityByLocationReport,
  getLoyaltyReport,
  getMovementReport,
  getPurchaseRegisterReport,
  getReturnsVoidsReport,
  getSalesReport,
  getShiftReconciliationReport,
  getStockValuationReport,
  getTenderMixReport,
  getTransferSummaryReport,
  MOVEMENT_REPORT_LIMIT,
  SALES_REPORT_LIMIT,
} from "@/modules/reporting/server";
import {
  ASSOCIATE_REPORT_COLUMNS,
  CONVERSION_REPORT_COLUMNS,
  DUES_AGING_COLUMNS,
  GROSS_MARGIN_COLUMNS,
  GST_REPORT_COLUMNS,
  LOYALTY_REPORT_COLUMNS,
  movementExportRows,
  MOVEMENT_REPORT_COLUMNS,
  PURCHASE_REGISTER_COLUMNS,
  purchaseRegisterExportRows,
  RETURNS_VOIDS_COLUMNS,
  returnVoidExportRows,
  SALES_REPORT_COLUMNS,
  SHIFT_REPORT_COLUMNS,
  shiftExportRows,
  STOCK_VALUATION_COLUMNS,
  TENDER_REPORT_COLUMNS,
  TRANSFER_REPORT_COLUMNS,
} from "@/modules/reporting/report-rows";
import {
  movementReportQuerySchema,
  reportFormatSchema,
  salesReportQuerySchema,
  stockReportQuerySchema,
} from "@/modules/reporting/schemas";
import {
  toCsv,
  toMultiSheetXlsx,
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

      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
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

    if (
      report === "sales" ||
      report === "item-sales" ||
      report === "gst" ||
      report === "tenders" ||
      report === "shifts" ||
      report === "returns"
    ) {
      const viewer = await getViewer();
      if (!canAny(viewer, ["pos.read", "pos.sell"])) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }

      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }

      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const opts = {
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      };

      if (report === "sales") {
        const data = await getSalesReport(opts);
        if (data.truncated) {
          return truncatedError(
            `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} sales match. Narrow the date range or location.`,
          );
        }
        return download(
          format,
          `sales-summary-${fileSlug}`,
          "Sales summary",
          SALES_REPORT_COLUMNS,
          data.rows,
        );
      }

      if (report === "item-sales") {
        const data = await getItemQuantityByLocationReport(opts);
        if (data.truncated) {
          return truncatedError(
            `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} sale lines match. Narrow the date range or location.`,
          );
        }
        const columns: ExportColumn[] = [
          { key: "sku", header: "SKU" },
          { key: "productName", header: "Product" },
          { key: "variantName", header: "Variant" },
          ...data.locations.map((loc) => ({
            key: `loc_${loc.code}`,
            header: `${loc.code} (${loc.name}) Qty`,
          })),
          { key: "totalQty", header: "Total Qty" },
        ];
        const rows: ExportRow[] = data.rows.map((row) => {
          const entry: ExportRow = {
            sku: row.sku,
            productName: row.productName,
            variantName: row.variantName,
            totalQty: row.totalQty,
          };
          for (const loc of data.locations) {
            entry[`loc_${loc.code}`] = row.byLocation[loc.code] ?? 0;
          }
          return entry;
        });
        return download(
          format,
          `item-sales-${fileSlug}`,
          "Item sales",
          columns,
          rows,
        );
      }

      if (report === "gst") {
        const data = await getGstReport(opts);
        if (data.truncated) {
          return truncatedError(
            `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} sale lines match. Narrow the date range or location.`,
          );
        }
        return download(
          format,
          `gst-summary-${fileSlug}`,
          "GST summary",
          GST_REPORT_COLUMNS,
          data.rows,
        );
      }

      if (report === "tenders") {
        const data = await getTenderMixReport(opts);
        if (data.truncated) {
          return truncatedError(
            `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} tender entries match. Narrow the date range or location.`,
          );
        }
        return download(
          format,
          `tender-mix-${fileSlug}`,
          "Tender mix",
          TENDER_REPORT_COLUMNS,
          data.rows,
        );
      }

      if (report === "shifts") {
        const data = await getShiftReconciliationReport(opts);
        if (data.truncated) {
          return truncatedError(
            `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} shifts match. Narrow the date range or location.`,
          );
        }
        return download(
          format,
          `shift-reconciliation-${fileSlug}`,
          "Shifts",
          SHIFT_REPORT_COLUMNS,
          shiftExportRows(data.rows),
        );
      }

      const data = await getReturnsVoidsReport(opts);
      if (data.truncated) {
        return truncatedError(
          `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} return/void entries match. Narrow the date range or location.`,
        );
      }
      return download(
        format,
        `returns-voids-${fileSlug}`,
        "Returns and voids",
        RETURNS_VOIDS_COLUMNS,
        returnVoidExportRows(data.rows),
      );
    }

    if (report === "purchases") {
      const viewer = await getViewer();
      if (!viewer.permissions.includes("procurement.read")) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }

      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }

      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getPurchaseRegisterReport({
        startDay: range.startDay,
        endDay: range.endDay,
        locationId: parsed.data.loc,
      });
      if (data.truncated) {
        return truncatedError(
          `More than ${SALES_REPORT_LIMIT.toLocaleString("en-IN")} purchase documents match. Narrow the date range or location.`,
        );
      }
      return download(
        format,
        `purchase-register-${fileSlug}`,
        "Purchase register",
        PURCHASE_REGISTER_COLUMNS,
        purchaseRegisterExportRows(data.rows),
      );
    }

    if (report === "gstr1") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["pos.read", "pos.sell"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const gstr1 = await getGstr1ExportData({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      });
      const bytes = toMultiSheetXlsx([
        {
          name: "B2B",
          columns: [
            { key: "gstin", header: "GSTIN/UIN of Recipient" },
            { key: "receiverName", header: "Receiver Name" },
            { key: "invoiceNo", header: "Invoice Number" },
            { key: "invoiceDate", header: "Invoice date" },
            { key: "invoiceValue", header: "Invoice Value" },
            { key: "rate", header: "Rate (%)" },
            { key: "taxableValue", header: "Taxable Value" },
            { key: "cgst", header: "CGST" },
            { key: "sgst", header: "SGST" },
          ],
          rows: gstr1.b2bRows,
        },
        {
          name: "B2CS",
          columns: [
            { key: "type", header: "Type" },
            { key: "rate", header: "Rate (%)" },
            { key: "taxableValue", header: "Taxable Value" },
            { key: "cgst", header: "CGST" },
            { key: "sgst", header: "SGST" },
            { key: "cess", header: "Cess Amount" },
          ],
          rows: gstr1.b2csRows,
        },
        {
          name: "HSN",
          columns: [
            { key: "hsnCode", header: "HSN" },
            { key: "uqc", header: "UQC" },
            { key: "qty", header: "Total Quantity" },
            { key: "grossValue", header: "Total Value" },
            { key: "rate", header: "Rate (%)" },
            { key: "taxableValue", header: "Taxable Value" },
            { key: "cgst", header: "CGST" },
            { key: "sgst", header: "SGST" },
          ],
          rows: gstr1.hsnRows,
        },
      ]);
      const body = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;
      return new NextResponse(body, {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="gstr1-${fileSlug}-${istDayKey()}.xlsx"`,
        },
      });
    }

    if (report === "loyalty") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["pos.read", "pos.sell"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getLoyaltyReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      });
      return download(
        format,
        `wallet-loyalty-${fileSlug}`,
        "Wallet and loyalty",
        LOYALTY_REPORT_COLUMNS,
        data.rows.map((r) => ({
          ...r,
          customerPhone: r.customerPhone ?? "",
          memberCode: r.memberCode ?? "",
        })),
      );
    }

    if (report === "associates") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["pos.read", "pos.sell"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getAssociateCouponReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      });
      return download(
        format,
        `associates-${fileSlug}`,
        "Associates",
        ASSOCIATE_REPORT_COLUMNS,
        data.associates,
      );
    }

    if (report === "margins") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["pos.read", "pos.sell"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const groupBy =
        search.group === "category" || search.group === "branch"
          ? search.group
          : "brand";
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getGrossMarginReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
        groupBy,
      });
      return download(
        format,
        `margins-${groupBy}-${fileSlug}`,
        "Gross margin",
        GROSS_MARGIN_COLUMNS,
        data.rows,
      );
    }

    if (report === "dues") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["pos.read", "pos.sell"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const data = await getDuesAgingReport({ locationId: parsed.data.loc });
      return download(
        format,
        "customer-dues",
        "Customer dues",
        DUES_AGING_COLUMNS,
        data.rows.map((r) => ({
          ...r,
          customerPhone: r.customerPhone ?? "",
        })),
      );
    }

    if (report === "transfers") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, [
          "inventory.transfer",
          "transfer.request",
          "transfer.approve",
        ])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getTransferSummaryReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      });
      return download(
        format,
        `transfers-${fileSlug}`,
        "Transfers",
        TRANSFER_REPORT_COLUMNS,
        data.rows.map((r) => ({
          ...r,
          dispatchedAt: r.dispatchedAt ?? "",
          receivedAt: r.receivedAt ?? "",
        })),
      );
    }

    if (report === "conversions") {
      const viewer = await getViewer();
      if (
        !canAny(viewer, ["inventory.read"]) ||
        !canAny(viewer, ["inventory.convert", "inventory.convert.approve"])
      ) {
        return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
      }
      const parsed = salesReportQuerySchema.safeParse(search);
      if (!parsed.success) {
        return validationError(parsed.error.issues[0]?.message);
      }
      const range = resolveReportWindow({
        range: search.range,
        from: search.from,
        to: search.to,
      });
      const fileSlug =
        range.mode === "custom"
          ? `${range.startDay}-to-${range.endDay}`
          : range.rangeKey;
      const data = await getConversionReport({
        fromIso: range.fromIso,
        toIso: range.toIso,
        locationId: parsed.data.loc,
      });
      return download(
        format,
        `conversions-${fileSlug}`,
        "Conversions",
        CONVERSION_REPORT_COLUMNS,
        data.rows.map((r) => ({
          ...r,
          approvedAt: r.approvedAt ?? "",
        })),
      );
    }

    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  } catch {
    return NextResponse.json({ error: "INTERNAL" }, { status: 500 });
  }
}
