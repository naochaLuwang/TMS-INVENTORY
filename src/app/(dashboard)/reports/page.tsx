import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";

const REPORTS = [
  {
    href: "/reports/stock",
    title: "Stock valuation",
    description:
      "On hand, reserved and available units per product and location, valued at moving average cost.",
  },
  {
    href: "/reports/movements",
    title: "Movement history",
    description:
      "Every ledger row in a date range, filterable by location and movement type.",
  },
  {
    href: "/stock/expiry",
    title: "Expiry and ageing",
    description:
      "Batches in 30/90/180-day bands, with quarantine, release and disposal.",
  },
  {
    href: "/transfers",
    title: "Transfers",
    description: "Two-phase transfer documents from request to receipt.",
  },
  {
    href: "/procurement",
    title: "Procurement",
    description: "Requisitions, purchase orders, goods receipts and returns.",
  },
];

const NEEDS_SALES_DATA = [
  "Fast / slow movers",
  "Stock turnover",
  "Days of cover",
  "Sell-through",
];

export default async function ReportsPage() {
  await requireCapability("inventory.read");

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Inventory"
        title="Reports"
        subtitle="Read-only views over the stock ledger and documents, with CSV and XLSX export."
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {REPORTS.map((report) => (
          <Link
            key={report.href}
            href={report.href}
            className="bg-surface shadow-card border-border hover:bg-surface-muted block rounded-lg border p-4 transition-colors"
          >
            <p className="text-[13px] font-semibold">{report.title}</p>
            <p className="text-muted-foreground mt-1 text-[12.5px]">
              {report.description}
            </p>
          </Link>
        ))}
      </div>

      <Panel>
        <PanelHeader
          title="Needs sales data"
          description="These stay unavailable until a verified sales integration exists. Velocity is never estimated from stock movements."
        />
        <ul className="divide-border divide-y">
          {NEEDS_SALES_DATA.map((name) => (
            <li
              key={name}
              className="flex items-center justify-between gap-3 px-4 py-3 text-[13px] sm:px-5"
            >
              <span>{name}</span>
              <span className="text-muted-foreground text-[11.5px]">
                Sales integration not connected
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
