import Link from "next/link";
import { listTransfers } from "@/modules/transfers/server";
import { listTransfers as listSingleStepTransfers } from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { buttonLinkClass } from "@/components/shared/form";
import type { TransferRow } from "@/modules/transfers/server";
import type { TransferRow as SingleStepRow } from "@/modules/inventory/server";

const documentColumns: Column<TransferRow>[] = [
  {
    key: "transferNo",
    header: "Transfer",
    primary: true,
    cell: (row) => (
      <Link
        href={`/transfers/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.transferNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "from",
    header: "From",
    cell: (row) => row.sourceLocationName,
  },
  {
    key: "to",
    header: "To",
    cell: (row) => row.destinationLocationName,
  },
  {
    key: "lines",
    header: "Lines",
    align: "right",
    cell: (row) => row.lineCount,
  },
  {
    key: "units",
    header: "Units",
    align: "right",
    cell: (row) => row.totalQty,
  },
  {
    key: "created",
    header: "Created",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "reference",
    header: "Reference",
    hideOnMobile: true,
    cell: (row) => (
      <span className="text-muted-foreground">{row.referenceNo ?? "—"}</span>
    ),
  },
];

const singleStepColumns: Column<SingleStepRow>[] = [
  {
    key: "posted",
    header: "Posted",
    primary: true,
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDateTime(row.createdAt)}
      </span>
    ),
  },
  {
    key: "from",
    header: "From",
    cell: (row) => row.sourceLocationName,
  },
  {
    key: "to",
    header: "To",
    cell: (row) => row.destinationLocationName,
  },
  {
    key: "lines",
    header: "Lines",
    align: "right",
    cell: (row) => row.lineCount,
  },
  {
    key: "units",
    header: "Units",
    align: "right",
    cell: (row) => row.totalQty,
  },
  {
    key: "reference",
    header: "Reference",
    cell: (row) => (
      <span className="text-muted-foreground">{row.referenceNo ?? "—"}</span>
    ),
  },
];

export default async function TransfersPage() {
  const [transfers, singleStep] = await Promise.all([
    listTransfers(),
    listSingleStepTransfers(),
  ]);

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Transfers"
        title="Transfers"
        subtitle="Reserve, dispatch and receive stock between locations. In-transit stock is tracked until the destination receives it."
        actions={
          <Link href="/transfers/new" className={buttonLinkClass}>
            New transfer
          </Link>
        }
      />

      <Panel>
        <PanelHeader
          title="Transfer documents"
          description="Draft → reserved → dispatched → received, with discrepancies kept visible."
        />
        <DataTable
          columns={documentColumns}
          rows={transfers}
          getKey={(row) => row.id}
          caption="Transfer documents"
          emptyTitle="No transfer documents yet"
          emptyDescription="Create a draft, reserve it, then dispatch and receive."
          emptyAction={
            <Link href="/transfers/new" className={buttonLinkClass}>
              New transfer
            </Link>
          }
        />
      </Panel>

      {singleStep.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Single-step transfers"
            description="Posted with the earlier one-step transfer and already moved in full. They have no draft, dispatch or receipt stage, and cannot be received or cancelled here."
          />
          <DataTable
            columns={singleStepColumns}
            rows={singleStep}
            getKey={(row) => row.movementGroupId}
            caption="Single-step transfers from the stock ledger"
            emptyTitle="No single-step transfers"
          />
        </Panel>
      ) : null}
    </div>
  );
}
