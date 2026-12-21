import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { can, getViewer } from "@/lib/auth/viewer";
import { istDayKey } from "@/lib/date-range";
import {
  listPosCustomersDirectory,
  type PosCustomerDirectorySort,
} from "@/modules/pos/server";
import {
  toCsv,
  type ExportColumn,
  type ExportRow,
} from "@/modules/reporting/export";

const EXPORT_COLUMNS: ExportColumn[] = [
  { key: "name", header: "Name" },
  { key: "memberCode", header: "Member ID" },
  { key: "phone", header: "Phone" },
  { key: "email", header: "Email" },
  { key: "gstin", header: "GSTIN" },
  { key: "source", header: "Source" },
  { key: "billCount", header: "Store Bills" },
  { key: "totalSpend", header: "Store Spend" },
  { key: "onlineOrderCount", header: "Online Orders" },
  { key: "onlineSpend", header: "Online Spend" },
  { key: "dueTotal", header: "Open Due" },
];

function parseSort(value: string | null): PosCustomerDirectorySort {
  if (
    value === "spend" ||
    value === "online" ||
    value === "due" ||
    value === "recent"
  ) {
    return value;
  }
  return "newest";
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }
  const viewer = await getViewer();
  if (!can(viewer, "pos.read") && !can(viewer, "pos.sell")) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const url = new URL(request.url);
  const query = (url.searchParams.get("q") ?? "").trim();
  const rawSource = url.searchParams.get("source");
  const source = rawSource === "pos" || rawSource === "online" ? rawSource : "";
  const dueOnly = url.searchParams.get("due") === "1";
  const sort = parseSort(url.searchParams.get("sort"));

  const directory = await listPosCustomersDirectory({
    query,
    source,
    dueOnly,
    sort,
    page: 1,
    pageSize: 10000,
  });

  const exportRows: ExportRow[] = directory.rows.map((row) => ({
    name: row.name,
    memberCode: row.memberCode ?? "",
    phone: row.phone ?? "",
    email: row.email ?? "",
    gstin: row.gstin ?? "",
    source: row.source === "online" ? "Online" : "In-store",
    billCount: row.billCount,
    totalSpend: row.totalSpend.toFixed(2),
    onlineOrderCount: row.onlineOrderCount,
    onlineSpend: row.onlineSpend.toFixed(2),
    dueTotal: row.dueTotal.toFixed(2),
  }));

  const csv = toCsv(EXPORT_COLUMNS, exportRows);
  const filename = `customers-${istDayKey()}.csv`;
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
