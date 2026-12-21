"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { PackageCheck, X } from "lucide-react";
import {
  handoverPickupAction,
  releasePickupAction,
  reservePickupAction,
} from "@/modules/pos/pickup-actions";
import type { FormState } from "@/modules/pos/actions";
import type { BranchPickupOrder } from "@/modules/pos/pickup";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { StatusBadge } from "@/components/ui/status-badge";

const initialState: FormState = {};

function PickupOrderCard({
  order,
  locationId,
  shiftId,
}: {
  order: BranchPickupOrder;
  locationId: string;
  shiftId: string | null;
}) {
  const [payMethod, setPayMethod] = useState("cash");
  const [reserveState, reserveAction, reservePending] = useActionState(
    reservePickupAction,
    initialState,
  );
  const [handoverState, handoverAction, handoverPending] = useActionState(
    handoverPickupAction,
    initialState,
  );
  const [releaseState, releaseAction, releasePending] = useActionState(
    releasePickupAction,
    initialState,
  );

  const isPaid = order.paymentStatus === "paid";
  const isReserved =
    order.fulfillmentStatus === "reserved" ||
    order.fulfillmentStatus === "ready_for_pickup";
  const missingBarcode = order.items.some((i) => !i.barcode);
  const linesJson = JSON.stringify(
    order.items
      .filter((i) => i.barcode)
      .map((i) => ({ barcode: i.barcode!, qty: i.qty })),
  );
  const error = reserveState.error || handoverState.error || releaseState.error;

  return (
    <div className="border-border bg-surface space-y-2.5 rounded-lg border p-3.5 text-[12.5px]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link
            href={`/online-orders/${order.id}`}
            className="font-mono text-[13px] font-semibold hover:underline"
          >
            #{order.id.slice(0, 8).toUpperCase()}
          </Link>
          <p className="text-muted-foreground text-[11px]">
            {order.customerName ?? "Customer"}
            {order.customerPhone ? ` · ${order.customerPhone}` : ""} ·{" "}
            {formatDateTime(order.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <StatusBadge status={order.fulfillmentStatus ?? order.status} />
          <span className="font-semibold tabular-nums">
            {formatMoney(order.total)}
          </span>
        </div>
      </div>

      <ul className="text-muted-foreground space-y-0.5 text-[11.5px]">
        {order.items.map((item, idx) => (
          <li key={`${item.barcode ?? item.sku ?? idx}`}>
            {item.qty}× {item.name}
            {item.barcode ? ` (${item.barcode})` : ""}
          </li>
        ))}
      </ul>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <span
          className={`text-[11px] font-medium ${isPaid ? "text-success" : "text-warning"}`}
        >
          {isPaid
            ? "Prepaid online"
            : `Pay at store · ${formatMoney(order.total)}`}
        </span>

        {!isReserved ? (
          <form action={reserveAction}>
            <input type="hidden" name="externalOrderId" value={order.id} />
            <input type="hidden" name="locationId" value={locationId} />
            <input
              type="hidden"
              name="paymentStatus"
              value={order.paymentStatus}
            />
            <input type="hidden" name="lines" value={linesJson} />
            <button
              type="submit"
              disabled={reservePending || missingBarcode}
              className={primaryButtonClass}
            >
              {reservePending ? "Reserving…" : "Reserve & Ready"}
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <form
              action={handoverAction}
              className="flex flex-wrap items-center gap-1.5"
            >
              <input type="hidden" name="externalOrderId" value={order.id} />
              <input type="hidden" name="locationId" value={locationId} />
              {shiftId ? (
                <input type="hidden" name="shiftId" value={shiftId} />
              ) : null}
              <input
                type="hidden"
                name="collectedAmount"
                value={isPaid ? 0 : order.total}
              />
              {!isPaid ? (
                <select
                  name="collectedMethod"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  className={`${selectClass} h-8 w-24 text-[11.5px]`}
                >
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="card">Card</option>
                </select>
              ) : null}
              <button
                type="submit"
                disabled={handoverPending}
                className={primaryButtonClass}
              >
                {handoverPending ? "…" : "Hand over"}
              </button>
            </form>
            <form action={releaseAction}>
              <input type="hidden" name="externalOrderId" value={order.id} />
              <input type="hidden" name="nextWebsiteStatus" value="no_show" />
              <button
                type="submit"
                disabled={releasePending}
                className="border-border text-muted-foreground hover:text-danger h-8 rounded-md border px-2 text-[11.5px]"
              >
                No-show
              </button>
            </form>
          </div>
        )}
      </div>

      {error ? <p className="text-danger text-[11px]">{error}</p> : null}
    </div>
  );
}

export function PickupQueueDrawer({
  orders,
  locationId,
  locationName,
  shiftId,
}: {
  orders: BranchPickupOrder[];
  locationId: string;
  locationName: string;
  shiftId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const needle = q.trim().toLowerCase();
  const filtered = needle
    ? orders.filter(
        (o) =>
          o.id.toLowerCase().includes(needle) ||
          (o.customerName ?? "").toLowerCase().includes(needle) ||
          (o.customerPhone ?? "").includes(needle),
      )
    : orders;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={secondaryLinkClass}
      >
        <PackageCheck className="size-3.5" aria-hidden />
        <span>Pickups ({orders.length})</span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Store pickups"
          className="fixed inset-0 z-50 flex justify-end bg-black/40"
        >
          <div className="bg-background border-border flex h-full w-full max-w-lg flex-col border-l shadow-xl">
            <div className="border-border flex items-center justify-between gap-3 border-b px-4 py-3">
              <div>
                <h2 className="text-[15px] font-semibold">
                  Click &amp; Collect · {locationName}
                </h2>
                <p className="text-muted-foreground text-[11.5px]">
                  Reserve branch stock or hand over ready pickup orders.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="text-muted-foreground hover:text-foreground rounded p-1"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="border-border border-b px-4 py-2.5">
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search order #, customer name or phone…"
                className={inputClass}
              />
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-4">
              {filtered.length === 0 ? (
                <p className="text-muted-foreground py-8 text-center text-[12.5px]">
                  No active pickup orders for this branch.
                </p>
              ) : (
                filtered.map((order) => (
                  <PickupOrderCard
                    key={order.id}
                    order={order}
                    locationId={locationId}
                    shiftId={shiftId}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
