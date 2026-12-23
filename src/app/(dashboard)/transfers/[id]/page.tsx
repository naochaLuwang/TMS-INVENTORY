import Link from "next/link";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { notFound, redirect } from "next/navigation";
import {
  getTransfer,
  getTransferCapabilities,
} from "@/modules/transfers/server";
import {
  cancelTransferAction,
  closeTransferAction,
  dispatchTransferAction,
  reserveTransferAction,
  resolveDiscrepancyAction,
  transitionTransferAction,
} from "@/modules/transfers/actions";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  dangerButtonClass,
  inputClass,
  secondaryButtonClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import type { TransferLine } from "@/modules/transfers/server";
import { ReceiveForm } from "./receive-form";

const lineColumns: Column<TransferLine>[] = [
  {
    key: "sku",
    header: "SKU",
    primary: true,
    cell: (line) => <span className="font-mono text-[12.5px]">{line.sku}</span>,
  },
  {
    key: "product",
    header: "Product",
    cell: (line) => line.variantName,
  },
  {
    key: "batch",
    header: "Batch",
    cell: (line) => (
      <>
        <span className="tabular-nums">{line.batchNo ?? "—"}</span>
        {line.expiryDate ? (
          <span className="text-muted-foreground">
            {" "}
            · {formatDate(line.expiryDate)}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: "requested",
    header: "Requested",
    align: "right",
    cell: (line) => line.requestedQty,
  },
  {
    key: "dispatched",
    header: "Dispatched",
    align: "right",
    cell: (line) => line.dispatchedQty,
  },
  {
    key: "received",
    header: "Received",
    align: "right",
    cell: (line) => line.receivedQty,
  },
  {
    key: "damaged",
    header: "Damaged",
    align: "right",
    cell: (line) => (
      <span className={line.damagedQty > 0 ? "text-warning" : ""}>
        {line.damagedQty}
      </span>
    ),
  },
  {
    key: "returned",
    header: "Returned",
    align: "right",
    hideOnMobile: true,
    cell: (line) => line.returnedQty,
  },
  {
    key: "cost",
    header: "Unit cost",
    align: "right",
    hideOnMobile: true,
    cell: (line) => formatMoney(line.unitCost),
  },
];

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [viewer, transfer] = await Promise.all([getViewer(), getTransfer(id)]);
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    redirect("/dashboard");
  }
  if (!transfer) notFound();

  const capabilities = await getTransferCapabilities(
    transfer.sourceLocationId,
    transfer.destinationLocationId,
  );

  const inTransitQty = transfer.lines.reduce(
    (sum, line) =>
      sum +
      Math.max(
        line.dispatchedQty -
          line.receivedQty -
          line.damagedQty -
          line.returnedQty,
        0,
      ),
    0,
  );
  const open = ["in_transit", "partially_received"].includes(transfer.status);
  const receiveLines = transfer.lines
    .map((line) => ({
      id: line.id,
      sku: line.sku,
      variantName: line.variantName,
      batchNo: line.batchNo,
      outstanding: line.dispatchedQty - line.receivedQty - line.damagedQty,
    }))
    .filter((line) => line.outstanding > 0);

  return (
    <div className="space-y-6 sm:space-y-7">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Transfer"
            title={transfer.transferNo}
            subtitle={`${transfer.sourceLocationName} → ${transfer.destinationLocationName}`}
            meta={
              <>
                <StatusBadge status={transfer.status} />
                <span>Created {formatDateTime(transfer.createdAt)}</span>
                {transfer.referenceNo ? (
                  <span>Ref {transfer.referenceNo}</span>
                ) : null}
              </>
            }
            actions={
              <>
                <Link
                  href={`/transfers/${transfer.id}/pick-list`}
                  className={secondaryButtonClass}
                >
                  Pick list
                </Link>
                <Link
                  href={`/transfers/${transfer.id}/challan`}
                  className={secondaryButtonClass}
                >
                  Print challan
                </Link>
                <Link
                  href={`/transfers/${transfer.id}/carton-labels`}
                  className={secondaryButtonClass}
                >
                  Carton labels
                </Link>

                {transfer.status === "draft" && capabilities.canExecute ? (
                  <>
                    <TransitionButton
                      id={transfer.id}
                      action="submit"
                      label="Submit"
                    />
                    <CancelButton id={transfer.id} />
                  </>
                ) : null}

                {transfer.status === "requested" ? (
                  <>
                    {capabilities.canApprove ? (
                      <>
                        <TransitionButton
                          id={transfer.id}
                          action="approve"
                          label="Approve"
                        />
                        <TransitionButton
                          id={transfer.id}
                          action="reject"
                          label="Reject"
                          withReason
                        />
                      </>
                    ) : null}
                    {capabilities.canExecute ? (
                      <CancelButton id={transfer.id} />
                    ) : null}
                  </>
                ) : null}

                {transfer.status === "approved" && capabilities.canExecute ? (
                  <>
                    <ActionForm
                      action={reserveTransferAction}
                      id={transfer.id}
                      label="Start picking"
                    />
                    <CancelButton id={transfer.id} />
                  </>
                ) : null}

                {transfer.status === "picking" && capabilities.canExecute ? (
                  <>
                    <TransitionButton
                      id={transfer.id}
                      action="pack"
                      label="Mark packed"
                    />
                    <CancelButton id={transfer.id} />
                  </>
                ) : null}

                {transfer.status === "packed" && capabilities.canExecute ? (
                  <ActionForm
                    action={dispatchTransferAction}
                    id={transfer.id}
                    label="Dispatch"
                  />
                ) : null}

                {transfer.status === "reserved" && capabilities.canExecute ? (
                  <>
                    <ActionForm
                      action={dispatchTransferAction}
                      id={transfer.id}
                      label="Dispatch"
                    />
                    <CancelButton id={transfer.id} />
                  </>
                ) : null}
              </>
            }
          />
        </div>
      </div>

      <Panel>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 text-[13px] sm:grid-cols-3 sm:px-5 lg:grid-cols-5">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Created
            </dt>
            <dd className="mt-1">{formatDateTime(transfer.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Dispatched
            </dt>
            <dd className="mt-1">
              {transfer.dispatchedAt
                ? formatDateTime(transfer.dispatchedAt)
                : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Received
            </dt>
            <dd className="mt-1">
              {transfer.receivedAt ? formatDateTime(transfer.receivedAt) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Still in transit
            </dt>
            <dd className="mt-1 tabular-nums">
              <span className={inTransitQty > 0 ? "text-warning" : ""}>
                {inTransitQty} pcs
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Lines / units
            </dt>
            <dd className="mt-1 tabular-nums">
              {transfer.lines.length} · {transfer.totalQty} pcs
            </dd>
          </div>
        </dl>
        {transfer.reason ? (
          <p className="border-border text-muted-foreground border-t px-4 py-3 text-[12.5px] sm:px-5">
            {transfer.reason}
          </p>
        ) : null}
        {transfer.status === "reserved" ? (
          <p className="border-warning/20 bg-warning-soft text-warning border-t px-4 py-3 text-[12px] sm:px-5">
            {transfer.totalQty} pcs are reserved at{" "}
            {transfer.sourceLocationName}. Dispatching takes them out of that
            location into in-transit; the destination then receives them.
          </p>
        ) : null}
        {open ? (
          <p className="border-info/20 bg-info-soft text-info border-t px-4 py-3 text-[12px] sm:px-5">
            {inTransitQty} pcs are in transit. Receiving records what arrived
            (sellable or damaged); closing short returns the remainder to{" "}
            {transfer.sourceLocationName}.
          </p>
        ) : null}
      </Panel>

      <Panel>
        <PanelHeader
          title="Lines"
          description="Requested is what the source was asked to send. Dispatched is what actually left the source. Received is what arrived sellable at the destination, and damaged is what arrived unusable. Returned went back to the source when the transfer was closed short."
        />
        <DataTable
          columns={lineColumns}
          rows={transfer.lines}
          getKey={(line) => line.id}
          caption="Transfer lines"
          emptyTitle="No lines on this transfer"
        />
      </Panel>

      {open && capabilities.canReceive && receiveLines.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Receive goods"
            description="Received units become sellable; damaged units are stored as damaged. Partial receipts are allowed."
          />
          <div className="px-4 py-4 sm:px-5">
            <ReceiveForm transferId={transfer.id} lines={receiveLines} />
          </div>
        </Panel>
      ) : null}

      {open && capabilities.canClose ? (
        <Panel>
          <PanelHeader
            title="Close with discrepancy"
            description="Any stock still in transit is returned to the source and recorded as an open discrepancy."
          />
          <form
            action={closeTransferAction}
            className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:items-center sm:px-5"
          >
            <input type="hidden" name="transferId" value={transfer.id} />
            <input
              name="reason"
              required
              placeholder="Reason for closing short"
              maxLength={300}
              className={`${inputClass} sm:max-w-xs`}
            />
            <button type="submit" className={secondaryButtonClass}>
              Close transfer
            </button>
          </form>
        </Panel>
      ) : null}

      {transfer.discrepancies.length > 0 ? (
        <Panel>
          <PanelHeader
            title="Discrepancies"
            description="Unresolved shortages stay visible until someone reconciles them."
          />
          <ul className="divide-border divide-y">
            {transfer.discrepancies.map((item) => (
              <li
                key={item.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-medium tabular-nums">
                    {item.qty} units
                    <span className="text-muted-foreground ml-2 font-normal">
                      {item.reason}
                    </span>
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                    {formatDateTime(item.createdAt)}
                  </p>
                </div>
                <StatusBadge status={item.status} />
                {item.status === "open" && capabilities.canClose ? (
                  <form
                    action={resolveDiscrepancyAction}
                    className="flex items-center gap-2"
                  >
                    <input type="hidden" name="discrepancyId" value={item.id} />
                    <input
                      type="hidden"
                      name="transferId"
                      value={transfer.id}
                    />
                    <input
                      name="reason"
                      required
                      minLength={3}
                      maxLength={300}
                      placeholder="Resolution"
                      className={`${inputClass} h-8 w-40`}
                    />
                    <button
                      type="submit"
                      className={`${secondaryButtonClass} h-8 px-2.5 text-[12px]`}
                    >
                      Resolve
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {transfer.receipts.length > 0 ? (
        <Panel>
          <PanelHeader title="Receipts" />
          <ul className="divide-border divide-y text-[12.5px]">
            {transfer.receipts.map((receipt) => (
              <li
                key={receipt.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 sm:px-5"
              >
                <span className="font-mono font-medium">
                  {receipt.receiptNo}
                </span>
                <span className="text-muted-foreground">
                  {formatDateTime(receipt.receivedAt)}
                </span>
                {receipt.notes ? (
                  <span className="text-muted-foreground">{receipt.notes}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function ActionForm({
  action,
  id,
  label,
}: {
  action: (formData: FormData) => Promise<void>;
  id: string;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={buttonClass}>
        {label}
      </button>
    </form>
  );
}

function TransitionButton({
  id,
  action,
  label,
  withReason,
}: {
  id: string;
  action: "submit" | "approve" | "reject" | "pack";
  label: string;
  withReason?: boolean;
}) {
  return (
    <form
      action={transitionTransferAction}
      className="flex w-full items-center gap-2 sm:w-auto"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      {withReason ? (
        <input
          name="reason"
          required
          minLength={3}
          maxLength={300}
          placeholder="Reason"
          className={`${inputClass} h-9 w-full sm:w-40`}
        />
      ) : null}
      <button type="submit" className={buttonClass}>
        {label}
      </button>
    </form>
  );
}

function CancelButton({ id }: { id: string }) {
  return (
    <form action={cancelTransferAction}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={dangerButtonClass}>
        Cancel
      </button>
    </form>
  );
}
