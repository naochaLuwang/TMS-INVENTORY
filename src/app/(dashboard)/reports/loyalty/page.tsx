import Link from "next/link";
import { canAny, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { getLoyaltyReport } from "@/modules/reporting/server";
import type { LoyaltyActivityReportRow } from "@/modules/reporting/report-rows";
import { appendWindowParams, resolveReportWindow } from "@/lib/date-range";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { ReportFilterBar } from "../report-filter-bar";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const columns: Column<LoyaltyActivityReportRow>[] = [
  {
    key: "doc",
    header: "Document",
    primary: true,
    cell: (row) => (
      <div>
        <Link
          href={`/pos/sales/${row.saleId}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {row.docNo}
        </Link>
        <p className="text-muted-foreground text-[11px]">
          {formatDateTime(row.createdAt)}
        </p>
      </div>
    ),
  },
  {
    key: "customer",
    header: "Customer",
    cell: (row) => (
      <div>
        <p className="font-medium">{row.customerName}</p>
        <p className="text-muted-foreground text-[11px]">
          {[row.memberCode, row.customerPhone].filter(Boolean).join(" · ") ||
            "—"}
        </p>
      </div>
    ),
  },
  {
    key: "method",
    header: "Method",
    cell: (row) => (
      <span className="bg-surface-sunken rounded px-2 py-0.5 text-[11px] font-medium">
        {row.methodLabel}
      </span>
    ),
  },
  {
    key: "type",
    header: "Type",
    cell: (row) => (
      <span
        className={
          row.kind === "return"
            ? "text-success text-[12px] font-medium"
            : "text-muted-foreground text-[12px]"
        }
      >
        {row.kind === "return" ? "Refunded to wallet" : "Redeemed"}
      </span>
    ),
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cell: (row) => (
      <span
        className={`font-semibold tabular-nums ${
          row.kind === "return" ? "text-success" : ""
        }`}
      >
        {row.kind === "return" ? "+" : "−"}
        {formatMoney(row.amount)}
      </span>
    ),
  },
];

export default async function LoyaltyReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  if (!canAny(viewer, ["pos.read", "pos.sell"])) {
    return (
      <div className="space-y-4">
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <Panel>
          <EmptyState
            title="POS access required"
            description="You need POS read permission to view wallet and loyalty reports."
          />
        </Panel>
      </div>
    );
  }

  const params = await searchParams;
  const range = resolveReportWindow({
    range: firstParam(params.range),
    from: firstParam(params.from),
    to: firstParam(params.to),
  });
  const locParam = firstParam(params.loc);
  const locations = (await listLocations()).filter(
    (location) => !location.is_system,
  );
  const locationId = locations.some((location) => location.id === locParam)
    ? locParam
    : undefined;

  const report = await getLoyaltyReport({
    fromIso: range.fromIso,
    toIso: range.toIso,
    locationId,
  });

  const exportQuery = appendWindowParams(new URLSearchParams(), range);
  if (locationId) exportQuery.set("loc", locationId);

  return (
    <div className="space-y-4">
      <div>
        <Link href="/reports" className={backLinkClass}>
          ← Reports
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Reports"
            title="Wallet & loyalty"
            subtitle={`MWallet & MCoins activity · ${range.label}`}
            actions={
              <>
                <a
                  href={`/api/v1/reports/loyalty?format=csv&${exportQuery.toString()}`}
                  className={secondaryLinkClass}
                >
                  CSV
                </a>
                <a
                  href={`/api/v1/reports/loyalty?format=xlsx&${exportQuery.toString()}`}
                  className={secondaryLinkClass}
                >
                  XLSX
                </a>
              </>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="MWallet redeemed"
          value={formatMoney(report.totals.mwalletRedeemed)}
        />
        <Stat
          label="MWallet refunded"
          value={formatMoney(report.totals.mwalletRefunded)}
          tone={report.totals.mwalletRefunded > 0 ? "warning" : "default"}
        />
        <Stat
          label="Net MWallet"
          value={formatMoney(report.totals.netMwallet)}
          hint="Redeemed minus refunded"
        />
        <Stat
          label="MCoins redeemed"
          value={formatMoney(report.totals.mcoinsRedeemed)}
          hint={`${report.totals.transactionsCount} total entries`}
        />
      </StatGrid>

      <Panel>
        <ReportFilterBar
          action="/reports/loyalty"
          idPrefix="loyalty-report"
          rangeKey={range.rangeKey}
          startDay={range.startDay}
          endDay={range.endDay}
          reversed={range.reversed}
          locations={locations}
          locationId={locationId}
        />
        <PanelHeader
          title="Activity"
          description="Every MWallet and MCoins redemption on completed POS bills plus MWallet credits from returns."
        />
        <DataTable
          columns={columns}
          rows={report.rows}
          getKey={(row) => row.id}
          caption="MWallet and MCoins transactions"
          emptyTitle="No wallet or coin activity"
          emptyDescription="No MWallet or MCoins payments or refunds matched this window."
        />
      </Panel>
    </div>
  );
}
