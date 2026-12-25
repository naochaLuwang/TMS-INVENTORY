import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { canAny, getViewer } from "@/lib/auth/viewer";
import {
  getTransfer,
  getTransferCapabilities,
} from "@/modules/transfers/server";
import {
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
import { CancelTransferButton } from "./cancel-transfer-button";

const lineColumns: Column<TransferLine>[] = [
  {
    key: "product",
    header: "Product",
    primary: true,
    cell: (line) => (
      <div className="min-w-0">
        <p className="text-[13px] font-medium break-words">
          {line.productName || line.variantName}
        </p>
        <p className="text-muted-foreground mt-0.5 text-[11.5px] break-words">
          <span className="font-mono">{line.sku}</span>
          {line.variantName && line.variantName !== line.productName
            ? ` · ${line.variantName}`
            : ""}
        </p>
      </div>
    ),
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
    cell: (line) => (
      <span className={line.returnedQty > 0 ? "text-warning" : ""}>
        {line.returnedQty}
      </span>
    ),
  },
  {
    key: "cost",
    header: "Unit cost",
    align: "right",
    cell: (line) => formatMoney(line.unitCost),
  },
];

function lineQtyClass(value: number) {
  return value > 0 ? "text-warning" : "";
}

function MobileLineCard({ line }: { line: TransferLine }) {
  return (
    <div className="px-4 py-4">
      <div className="min-w-0">
        <p className="text-[13px] font-medium break-words">
          {line.productName || line.variantName}
        </p>
        <p className="text-muted-foreground mt-0.5 text-[11.5px] break-words">
          <span className="font-mono">{line.sku}</span>
          {line.variantName && line.variantName !== line.productName
            ? ` · ${line.variantName}`
            : ""}
        </p>
        <p className="text-muted-foreground mt-1.5 text-[11.5px]">
          Batch{" "}
          <span className="text-foreground tabular-nums">
            {line.batchNo ?? "—"}
          </span>
          {line.expiryDate ? ` · ${formatDate(line.expiryDate)}` : ""}
        </p>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2.5">
        <div>
          <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
            Requested
          </dt>
          <dd className="mt-0.5 text-[12.5px] tabular-nums">
            {line.requestedQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
            Dispatched
          </dt>
          <dd className="mt-0.5 text-[12.5px] tabular-nums">
            {line.dispatchedQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
            Received
          </dt>
          <dd className="mt-0.5 text-[12.5px] tabular-nums">
            {line.receivedQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
            Damaged
          </dt>
          <dd
            className={`mt-0.5 text-[12.5px] tabular-nums ${lineQtyClass(line.damagedQty)}`}
          >
            {line.damagedQty}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
            Returned
          </dt>
          <dd
            className={`mt-0.5 text-[12.5px] tabular-nums ${lineQtyClass(line.returnedQty)}`}
          >
            {line.returnedQty}
          </dd>
        </div>
      </dl>
      <p className="text-muted-foreground mt-3 text-[11px]">
        Unit cost{" "}
        <span className="text-foreground tabular-nums">
          {formatMoney(line.unitCost)}
        </span>
      </p>
    </div>
  );
}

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
  const showInTransit = open || inTransitQty > 0;
  const receiveLines = transfer.lines
    .map((line) => ({
      id: line.id,
      sku: line.sku,
      productName: line.productName,
      variantName: line.variantName,
      batchNo: line.batchNo,
      outstanding: line.dispatchedQty - line.receivedQty - line.damagedQty,
    }))
    .filter((line) => line.outstanding > 0);
  const openDiscrepancies = transfer.discrepancies.filter(
    (item) => item.status === "open",
  );
  const openDiscrepancyQty = openDiscrepancies.reduce(
    (sum, item) => sum + item.qty,
    0,
  );
  const showCancel =
    capabilities.canExecute &&
    ["draft", "requested", "approved", "picking", "reserved"].includes(
      transfer.status,
    );
  const showReject = transfer.status === "requested" && capabilities.canApprove;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2">
          <PageHeader
            title={<span className="font-mono">{transfer.transferNo}</span>}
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
                <details className="relative">
                  <summary
                    className={`${secondaryButtonClass} h-11 cursor-pointer list-none gap-1 sm:h-9 [&::-webkit-details-marker]:hidden`}
                  >
                    Print & labels
                    <ChevronDown className="size-3.5" aria-hidden />
                  </summary>
                  <div className="border-border bg-surface shadow-raised absolute left-0 z-40 mt-1.5 w-44 rounded-md border py-1 sm:right-0 sm:left-auto">
                    <Link
                      href={`/transfers/${transfer.id}/pick-list`}
                      className="hover:bg-surface-muted flex min-h-11 items-center px-3 text-[13px] sm:min-h-8 sm:text-[12.5px]"
                    >
                      Pick list
                    </Link>
                    <Link
                      href={`/transfers/${transfer.id}/challan`}
                      className="hover:bg-surface-muted flex min-h-11 items-center px-3 text-[13px] sm:min-h-8 sm:text-[12.5px]"
                    >
                      Print challan
                    </Link>
                    <Link
                      href={`/transfers/${transfer.id}/carton-labels`}
                      className="hover:bg-surface-muted flex min-h-11 items-center px-3 text-[13px] sm:min-h-8 sm:text-[12.5px]"
                    >
                      Carton labels
                    </Link>
                  </div>
                </details>
                {showCancel ? (
                  <CancelTransferButton
                    id={transfer.id}
                    transferNo={transfer.transferNo}
                  />
                ) : null}

                {showReject ? (
                  <details className="relative">
                    <summary
                      className={`${secondaryButtonClass} h-11 cursor-pointer list-none sm:h-9 [&::-webkit-details-marker]:hidden`}
                    >
                      Reject
                    </summary>
                    <form
                      action={transitionTransferAction}
                      className="border-border bg-surface shadow-raised fixed inset-x-4 top-24 z-50 flex flex-col gap-2 rounded-md border p-3 sm:absolute sm:inset-x-auto sm:top-auto sm:right-0 sm:mt-1.5 sm:w-72"
                    >
                      <input type="hidden" name="id" value={transfer.id} />
                      <input type="hidden" name="action" value="reject" />
                      <label
                        htmlFor="reject-reason"
                        className="text-[12px] font-medium"
                      >
                        Reason
                      </label>
                      <input
                        id="reject-reason"
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        className={`${inputClass} min-h-11 sm:min-h-0`}
                      />
                      <button
                        type="submit"
                        className={`${dangerButtonClass} min-h-11 w-full sm:min-h-0`}
                      >
                        Reject transfer
                      </button>
                    </form>
                  </details>
                ) : null}

                {transfer.status === "draft" && capabilities.canExecute ? (
                  <TransitionButton
                    id={transfer.id}
                    action="submit"
                    label="Submit"
                  />
                ) : null}

                {transfer.status === "requested" && capabilities.canApprove ? (
                  <TransitionButton
                    id={transfer.id}
                    action="approve"
                    label="Approve"
                  />
                ) : null}

                {transfer.status === "approved" && capabilities.canExecute ? (
                  <ActionForm
                    action={reserveTransferAction}
                    id={transfer.id}
                    label="Start picking"
                  />
                ) : null}

                {transfer.status === "picking" && capabilities.canExecute ? (
                  <TransitionButton
                    id={transfer.id}
                    action="pack"
                    label="Mark packed"
                  />
                ) : null}

                {["packed", "reserved"].includes(transfer.status) &&
                capabilities.canExecute ? (
                  <ActionForm
                    action={dispatchTransferAction}
                    id={transfer.id}
                    label="Dispatch"
                  />
                ) : null}
              </>
            }
          />
        </div>
      </div>

      <Panel>
        <dl
          className={`grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 text-[13px] sm:px-5 ${
            showInTransit ? "sm:grid-cols-4" : "sm:grid-cols-3"
          }`}
        >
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
          {showInTransit ? (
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
          ) : null}
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Lines / units
            </dt>
            <dd className="mt-1 tabular-nums">
              {transfer.lines.length}{" "}
              {transfer.lines.length === 1 ? "line" : "lines"} ·{" "}
              {transfer.totalQty} pcs
            </dd>
          </div>
        </dl>
        {transfer.reason ? (
          <p className="border-border text-muted-foreground border-t px-4 py-3 text-[12.5px] sm:px-5">
            <span className="text-foreground font-medium">Reason:</span>{" "}
            {transfer.reason}
          </p>
        ) : null}
      </Panel>

      {openDiscrepancies.length > 0 ? (
        <a
          href="#discrepancies"
          className="border-warning/25 bg-warning-soft text-warning flex min-h-11 items-center justify-between gap-3 rounded-lg border px-4 py-3 text-[12.5px] font-medium"
        >
          <span>
            {openDiscrepancies.length} open{" "}
            {openDiscrepancies.length === 1 ? "discrepancy" : "discrepancies"} ·{" "}
            {openDiscrepancyQty} pcs
          </span>
          <span className="whitespace-nowrap">Review →</span>
        </a>
      ) : null}

      {open && !capabilities.canReceive && receiveLines.length > 0 ? (
        <p className="border-info/20 bg-info-soft text-info rounded-lg border px-4 py-3 text-[12.5px]">
          Waiting for {transfer.destinationLocationName} to receive.
        </p>
      ) : null}

      {open && capabilities.canReceive && receiveLines.length > 0 ? (
        <Panel>
          <PanelHeader title="Receive goods" />
          <div className="px-4 py-4 sm:px-5">
            <ReceiveForm transferId={transfer.id} lines={receiveLines} />
          </div>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader title="Lines" />
        <DataTable
          columns={lineColumns}
          rows={transfer.lines}
          getKey={(line) => line.id}
          caption="Transfer lines"
          emptyTitle="No lines on this transfer"
          mobileRow={(line) => <MobileLineCard line={line} />}
        />
      </Panel>

      {open && capabilities.canClose ? (
        <details className="group bg-surface shadow-card overflow-hidden rounded-lg border">
          <summary className="hover:bg-surface-muted flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13px] font-medium transition-colors sm:px-5 [&::-webkit-details-marker]:hidden">
            <span className="text-danger">Close transfer short</span>
            <ChevronDown
              className="text-muted-foreground size-4 transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <form
            action={closeTransferAction}
            className="border-border space-y-3 border-t px-4 py-4 sm:px-5"
          >
            <input type="hidden" name="transferId" value={transfer.id} />
            {inTransitQty > 0 ? (
              <p className="text-muted-foreground text-[12px]">
                Remaining {inTransitQty} pcs returns to{" "}
                {transfer.sourceLocationName} and records an open discrepancy.
              </p>
            ) : null}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="close-reason"
                  className="text-[12px] font-medium"
                >
                  Reason
                </label>
                <input
                  id="close-reason"
                  name="reason"
                  required
                  maxLength={300}
                  className={`${inputClass} mt-1 min-h-11 sm:min-h-0`}
                />
              </div>
              <button
                type="submit"
                className={`${dangerButtonClass} min-h-11 w-full sm:min-h-0 sm:w-auto`}
              >
                Close transfer
              </button>
            </div>
          </form>
        </details>
      ) : null}

      {transfer.discrepancies.length > 0 ? (
        <div id="discrepancies" className="scroll-mt-20">
          <Panel>
            <PanelHeader title="Discrepancies" />
            <ul className="divide-border divide-y">
              {transfer.discrepancies.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[13px] font-medium tabular-nums">
                        {item.qty} {item.qty === 1 ? "unit" : "units"}
                      </p>
                      <StatusBadge status={item.status} />
                    </div>
                    <p className="text-muted-foreground mt-1 text-[12px] break-words">
                      {item.reason}
                    </p>
                    <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                      {formatDateTime(item.createdAt)}
                    </p>
                  </div>
                  {item.status === "open" && capabilities.canClose ? (
                    <form
                      action={resolveDiscrepancyAction}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <input
                        type="hidden"
                        name="discrepancyId"
                        value={item.id}
                      />
                      <input
                        type="hidden"
                        name="transferId"
                        value={transfer.id}
                      />
                      <label htmlFor={`resolve-${item.id}`} className="sr-only">
                        Resolution
                      </label>
                      <input
                        id={`resolve-${item.id}`}
                        name="reason"
                        required
                        minLength={3}
                        maxLength={300}
                        placeholder="Resolution"
                        className={`${inputClass} min-h-11 sm:min-h-0 sm:w-40`}
                      />
                      <button
                        type="submit"
                        className={`${secondaryButtonClass} min-h-11 w-full sm:min-h-0 sm:w-auto`}
                      >
                        Resolve
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
            <div className="border-border bg-surface-muted/40 flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[12px] sm:px-5">
              <span className="text-muted-foreground">
                Move damaged stock to quarantine or record a shortage
                adjustment:
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/stock/quarantine"
                  className="text-accent font-medium hover:underline"
                >
                  Quarantine damaged →
                </Link>
                <Link
                  href="/stock/adjustment"
                  className="text-accent font-medium hover:underline"
                >
                  New adjustment →
                </Link>
              </div>
            </div>
          </Panel>
        </div>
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
      <button type="submit" className={`${buttonClass} min-h-11 sm:min-h-0`}>
        {label}
      </button>
    </form>
  );
}

function TransitionButton({
  id,
  action,
  label,
}: {
  id: string;
  action: "submit" | "approve" | "pack";
  label: string;
}) {
  return (
    <form action={transitionTransferAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button type="submit" className={`${buttonClass} min-h-11 sm:min-h-0`}>
        {label}
      </button>
    </form>
  );
}
