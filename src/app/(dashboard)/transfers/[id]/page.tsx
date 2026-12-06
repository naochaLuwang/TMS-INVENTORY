import Link from "next/link";
import { notFound } from "next/navigation";
import { getTransfer } from "@/modules/transfers/server";
import {
  cancelTransferAction,
  closeTransferAction,
  dispatchTransferAction,
  reserveTransferAction,
  resolveDiscrepancyAction,
  transitionTransferAction,
} from "@/modules/transfers/actions";
import {
  formatDate,
  formatDateTime,
  formatLabel,
  formatMoney,
} from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  inputClass,
} from "@/components/shared/form";
import { ReceiveForm } from "./receive-form";

export default async function TransferDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const transfer = await getTransfer(id);
  if (!transfer) notFound();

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
    <div className="space-y-6">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {transfer.transferNo}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {transfer.sourceLocationName} → {transfer.destinationLocationName}{" "}
              · {formatLabel(transfer.status)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/transfers/${transfer.id}/challan`}
              className="border-border hover:bg-surface-muted flex h-9 items-center rounded-md border px-3 text-sm"
            >
              Print challan
            </Link>
            {transfer.status === "draft" ? (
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
                <CancelButton id={transfer.id} />
              </>
            ) : null}
            {transfer.status === "approved" ? (
              <>
                <form action={reserveTransferAction}>
                  <input type="hidden" name="id" value={transfer.id} />
                  <button type="submit" className={buttonClass}>
                    Start picking
                  </button>
                </form>
                <CancelButton id={transfer.id} />
              </>
            ) : null}
            {transfer.status === "picking" ? (
              <>
                <TransitionButton
                  id={transfer.id}
                  action="pack"
                  label="Mark packed"
                />
                <CancelButton id={transfer.id} />
              </>
            ) : null}
            {transfer.status === "packed" ? (
              <form action={dispatchTransferAction}>
                <input type="hidden" name="id" value={transfer.id} />
                <button type="submit" className={buttonClass}>
                  Dispatch
                </button>
              </form>
            ) : null}
            {transfer.status === "reserved" ? (
              <>
                <form action={dispatchTransferAction}>
                  <input type="hidden" name="id" value={transfer.id} />
                  <button type="submit" className={buttonClass}>
                    Dispatch
                  </button>
                </form>
                <CancelButton id={transfer.id} />
              </>
            ) : null}
          </div>
        </div>
      </div>

      <section className="bg-surface rounded-md border p-4">
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <p className="text-muted-foreground text-xs">Created</p>
            <p>{formatDateTime(transfer.createdAt)}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Dispatched</p>
            <p>
              {transfer.dispatchedAt
                ? formatDateTime(transfer.dispatchedAt)
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Received</p>
            <p>
              {transfer.receivedAt ? formatDateTime(transfer.receivedAt) : "—"}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Reference</p>
            <p>{transfer.referenceNo ?? "—"}</p>
          </div>
        </div>
        {transfer.reason ? (
          <p className="text-muted-foreground mt-3 text-sm">
            {transfer.reason}
          </p>
        ) : null}
      </section>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Lines</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                <th className="px-4 py-2 font-medium">SKU</th>
                <th className="px-4 py-2 font-medium">Product</th>
                <th className="px-4 py-2 font-medium">Batch</th>
                <th className="px-4 py-2 text-right font-medium">Requested</th>
                <th className="px-4 py-2 text-right font-medium">Dispatched</th>
                <th className="px-4 py-2 text-right font-medium">Received</th>
                <th className="px-4 py-2 text-right font-medium">Damaged</th>
                <th className="px-4 py-2 text-right font-medium">Returned</th>
                <th className="px-4 py-2 text-right font-medium">Unit cost</th>
              </tr>
            </thead>
            <tbody>
              {transfer.lines.map((line) => (
                <tr
                  key={line.id}
                  className="border-border border-b last:border-0"
                >
                  <td className="px-4 py-2.5 tabular-nums">{line.sku}</td>
                  <td className="px-4 py-2.5">{line.variantName}</td>
                  <td className="px-4 py-2.5">
                    {line.batchNo ?? "—"}
                    {line.expiryDate ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {formatDate(line.expiryDate)}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.requestedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.dispatchedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.receivedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.damagedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.returnedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatMoney(line.unitCost)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {open && receiveLines.length > 0 ? (
        <section className="bg-surface rounded-md border p-4">
          <h2 className="text-sm font-semibold">Receive goods</h2>
          <p className="text-muted-foreground mt-1 mb-4 text-sm">
            Received units become sellable; damaged units are stored as damaged.
            Partial receipts are allowed.
          </p>
          <ReceiveForm transferId={transfer.id} lines={receiveLines} />
        </section>
      ) : null}

      {open ? (
        <section className="bg-surface rounded-md border p-4">
          <h2 className="text-sm font-semibold">Close with discrepancy</h2>
          <p className="text-muted-foreground mt-1 mb-3 text-sm">
            Any stock still in transit is returned to the source and recorded as
            an open discrepancy.
          </p>
          <form
            action={closeTransferAction}
            className="flex flex-wrap items-center gap-2"
          >
            <input type="hidden" name="transferId" value={transfer.id} />
            <input
              name="reason"
              required
              placeholder="Reason"
              maxLength={300}
              className={`${inputClass} h-9 w-64`}
            />
            <button
              type="submit"
              className="border-border hover:bg-surface-muted h-9 rounded-md border px-3 text-sm"
            >
              Close transfer
            </button>
          </form>
        </section>
      ) : null}

      {transfer.discrepancies.length > 0 ? (
        <section className="bg-surface rounded-md border p-4">
          <h2 className="text-sm font-semibold">Discrepancies</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {transfer.discrepancies.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2"
              >
                <span className="font-medium tabular-nums">
                  {item.qty} units
                </span>
                <span className="text-muted-foreground">{item.reason}</span>
                <span className="text-muted-foreground">
                  {formatLabel(item.status)}
                </span>
                {item.status === "open" ? (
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
                      className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-sm"
                    >
                      Resolve
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {transfer.receipts.length > 0 ? (
        <section className="bg-surface rounded-md border p-4">
          <h2 className="text-sm font-semibold">Receipts</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {transfer.receipts.map((receipt) => (
              <li key={receipt.id} className="flex flex-wrap gap-x-3 gap-y-1">
                <span className="font-medium">{receipt.receiptNo}</span>
                <span className="text-muted-foreground">
                  {formatDateTime(receipt.receivedAt)}
                </span>
                {receipt.notes ? (
                  <span className="text-muted-foreground">{receipt.notes}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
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
    <form action={transitionTransferAction} className="flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      {withReason ? (
        <input
          name="reason"
          required
          minLength={3}
          maxLength={300}
          placeholder="Reason"
          className={`${inputClass} h-9 w-40`}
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
      <button
        type="submit"
        className="border-border hover:bg-surface-muted h-9 rounded-md border px-3 text-sm"
      >
        Cancel
      </button>
    </form>
  );
}
