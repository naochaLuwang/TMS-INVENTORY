import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import {
  listAwaitingApproval,
  listTransfers,
} from "@/modules/transfers/server";
import { listTransfers as listSingleStepTransfers } from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";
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
  const viewer = await getViewer();
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    redirect("/dashboard");
  }
  const canRequest = can(viewer, "transfer.request");
  const canCreate =
    can(viewer, "inventory.transfer") && viewer.locationCount >= 2;

  const [transfers, singleStep, awaiting] = await Promise.all([
    listTransfers(),
    listSingleStepTransfers(),
    listAwaitingApproval(),
  ]);

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Transfers"
        title="Transfers"
        subtitle="Reserve, dispatch and receive stock between locations. In-transit stock is tracked until the destination receives it."
        actions={
          <>
            {canRequest ? (
              <Link href="/transfers/request" className={secondaryLinkClass}>
                Request stock
              </Link>
            ) : null}
            {canCreate ? (
              <Link href="/transfers/new" className={buttonLinkClass}>
                New transfer
              </Link>
            ) : null}
          </>
        }
      />

      {awaiting.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Awaiting your approval"
            description="Requests from other locations that name a source you control. Approving reserves nothing; the source still picks and dispatches."
          />
          <DataTable
            columns={documentColumns}
            rows={awaiting}
            getKey={(row) => row.id}
            caption="Transfer requests awaiting approval"
            emptyTitle="No requests awaiting approval"
          />
        </Panel>
      ) : null}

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
          emptyDescription={
            canCreate
              ? "Create a draft, reserve it, then dispatch and receive."
              : canRequest
                ? "Request stock from the location that holds it. The source approves, picks and dispatches."
                : "Transfer documents will appear here."
          }
          emptyAction={
            canCreate ? (
              <Link href="/transfers/new" className={buttonLinkClass}>
                New transfer
              </Link>
            ) : canRequest ? (
              <Link href="/transfers/request" className={buttonLinkClass}>
                Request stock
              </Link>
            ) : undefined
          }
        />
      </Panel>

      {singleStep.length > 0 ? (
        <details>
          <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-[12.5px] font-medium">
            Earlier single-step transfers ({singleStep.length})
          </summary>
          <div className="mt-4">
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
          </div>
        </details>
      ) : null}
    </div>
  );
}
