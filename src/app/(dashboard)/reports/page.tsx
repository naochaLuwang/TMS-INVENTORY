import Link from "next/link";
import { can, canAny, requireCapability } from "@/lib/auth/viewer";
import { PageHeader } from "@/components/ui/page-header";
import { Panel } from "@/components/ui/panel";

type ReportExportKey =
  | "stock"
  | "movements"
  | "sales"
  | "item-sales"
  | "gst"
  | "tenders"
  | "shifts"
  | "returns"
  | "purchases"
  | "loyalty"
  | "associates"
  | "dues"
  | "transfers"
  | "conversions"
  | "margins";

type ReportItem = {
  href: string;
  title: string;
  hint: string;
  exportKey?: ReportExportKey;
  snapshotExport?: boolean;
};

function ReportRow({ item }: { item: ReportItem }) {
  return (
    <li className="hover:bg-surface-muted/40 flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition-colors sm:px-5">
      <Link href={item.href} className="min-w-0 flex-1">
        <p className="text-[13px] font-medium hover:underline">{item.title}</p>
        <p className="text-muted-foreground text-[12px]">{item.hint}</p>
      </Link>
      <div className="flex shrink-0 items-center gap-1.5">
        {item.exportKey ? (
          <>
            <a
              href={`/api/v1/reports/${item.exportKey}?format=csv`}
              className="border-border bg-surface hover:bg-surface-muted rounded border px-2 py-1 text-[11px] font-medium transition-colors"
            >
              {item.snapshotExport ? "CSV" : "30d CSV"}
            </a>
            <a
              href={`/api/v1/reports/${item.exportKey}?format=xlsx`}
              className="border-border bg-surface hover:bg-surface-muted rounded border px-2 py-1 text-[11px] font-medium transition-colors"
            >
              {item.snapshotExport ? "XLSX" : "30d XLSX"}
            </a>
          </>
        ) : (
          <Link
            href={item.href}
            className="text-muted-foreground hover:text-foreground text-[12px] font-medium"
          >
            Open →
          </Link>
        )}
      </div>
    </li>
  );
}

export default async function ReportsPage() {
  const viewer = await requireCapability("inventory.read");
  const canReadSales = canAny(viewer, ["pos.read", "pos.sell"]);
  const canReadTransfers = canAny(viewer, [
    "inventory.transfer",
    "transfer.request",
    "transfer.approve",
  ]);
  const canReadConversions = canAny(viewer, [
    "inventory.convert",
    "inventory.convert.approve",
  ]);
  const canReadProcurement = can(viewer, "procurement.read");

  const salesReports: ReportItem[] = canReadSales
    ? [
        {
          href: "/reports/eod",
          title: "End-of-day owner digest",
          hint: "Daily branch summary, tenders, cash variance & WhatsApp text",
        },
        {
          href: "/reports/margins",
          title: "Gross margin & profitability",
          hint: "Net revenue vs COGS and margin % by brand, category or branch",
          exportKey: "margins",
        },
        {
          href: "/reports/peak-hours",
          title: "Peak-hour sales heatmap",
          hint: "Busiest hours & days of the week for shift planning",
        },
        {
          href: "/reports/anomalies",
          title: "Shrinkage & anomaly radar",
          hint: "High void/discount rates, cash variances & negative adjustments",
        },
        {
          href: "/reports/sales",
          title: "Sales summary",
          hint: "Daily POS revenue, tax, voids & returns",
          exportKey: "sales",
        },
        {
          href: "/reports/item-sales",
          title: "Item sales",
          hint: "Units sold by SKU and location",
          exportKey: "item-sales",
        },
        {
          href: "/reports/gst",
          title: "GST summary",
          hint: "Tax slab & HSN breakup (CGST / SGST)",
          exportKey: "gst",
        },
        {
          href: "/reports/tenders",
          title: "Tender mix",
          hint: "Collections, refunds & due by payment method",
          exportKey: "tenders",
        },
        {
          href: "/reports/shifts",
          title: "Shift reconciliation",
          hint: "Expected vs counted cash drawer variance",
          exportKey: "shifts",
        },
        {
          href: "/reports/returns",
          title: "Returns & voids",
          hint: "Refunded returns & voided bills log",
          exportKey: "returns",
        },
        {
          href: "/reports/loyalty",
          title: "Wallet & loyalty",
          hint: "MWallet & MCoins redemptions and wallet refunds",
          exportKey: "loyalty",
        },
        {
          href: "/reports/associates",
          title: "Associates & coupons",
          hint: "Sales, units, discounts & promo code usage",
          exportKey: "associates",
        },
        {
          href: "/reports/dues",
          title: "Customer dues & aging",
          hint: "Open partial / unpaid POS bills by age",
          exportKey: "dues",
          snapshotExport: true,
        },
      ]
    : [];

  const procurementReports: ReportItem[] = canReadProcurement
    ? [
        {
          href: "/reports/purchases",
          title: "Purchase register",
          hint: "Direct invoices & GRNs with landed charges",
          exportKey: "purchases",
        },
      ]
    : [];

  const inventoryReports: ReportItem[] = [
    {
      href: "/reports/stock",
      title: "Stock valuation",
      hint: "On-hand, category rollups & 90-day dead stock",
      exportKey: "stock",
      snapshotExport: true,
    },
    {
      href: "/reports/movements",
      title: "Movement history",
      hint: "Signed ledger entries by date & type",
      exportKey: "movements",
    },
    ...(canReadTransfers
      ? [
          {
            href: "/reports/transfers",
            title: "Inter-branch transfers",
            hint: "Dispatched, received & discrepancy summary",
            exportKey: "transfers" as const,
          },
        ]
      : []),
    ...(canReadConversions
      ? [
          {
            href: "/reports/conversions",
            title: "Product conversions",
            hint: "Sellable units converted to tester, GWP or sample",
            exportKey: "conversions" as const,
          },
        ]
      : []),
    {
      href: "/stock/expiry",
      title: "Expiry & ageing",
      hint: "Batches in 30 / 90 / 180-day risk bands",
    },
  ];

  const operationalLinks = [
    canReadTransfers ? { href: "/transfers", label: "Transfers" } : null,
    canReadProcurement ? { href: "/procurement", label: "Procurement" } : null,
    can(viewer, "pos.read")
      ? { href: "/pos/shift", label: "POS shifts" }
      : null,
    can(viewer, "pos.read")
      ? { href: "/online-orders", label: "Online orders" }
      : null,
  ].filter((item): item is { href: string; label: string } => item !== null);

  return (
    <div className="space-y-5">
      <PageHeader title="Reports" subtitle="Exports & summaries" />

      {salesReports.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-muted-foreground px-0.5 text-[11px] font-medium tracking-[0.08em] uppercase">
            Sales · POS
          </h2>
          <Panel>
            <ul className="divide-border divide-y">
              {salesReports.map((item) => (
                <ReportRow key={item.href} item={item} />
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}

      {procurementReports.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-muted-foreground px-0.5 text-[11px] font-medium tracking-[0.08em] uppercase">
            Procurement
          </h2>
          <Panel>
            <ul className="divide-border divide-y">
              {procurementReports.map((item) => (
                <ReportRow key={item.href} item={item} />
              ))}
            </ul>
          </Panel>
        </section>
      ) : null}

      <section className="space-y-2">
        <h2 className="text-muted-foreground px-0.5 text-[11px] font-medium tracking-[0.08em] uppercase">
          Inventory
        </h2>
        <Panel>
          <ul className="divide-border divide-y">
            {inventoryReports.map((item) => (
              <ReportRow key={item.href} item={item} />
            ))}
          </ul>
        </Panel>
      </section>

      {operationalLinks.length > 0 ? (
        <section className="space-y-2">
          <h2 className="text-muted-foreground px-0.5 text-[11px] font-medium tracking-[0.08em] uppercase">
            Related modules
          </h2>
          <div className="flex flex-wrap gap-2">
            {operationalLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="border-border bg-surface hover:bg-surface-muted rounded-md border px-3 py-1.5 text-[12.5px] font-medium transition-colors"
              >
                {link.label} →
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
