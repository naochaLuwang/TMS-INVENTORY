"use client";

import { useActionState, useState } from "react";
import {
  handoverPickupAction,
  releasePickupAction,
  reservePickupAction,
} from "@/modules/pos/pickup-actions";
import type { FormState } from "@/modules/pos/actions";
import type { PickupFulfillment } from "@/modules/pos/pickup";
import { formatMoney } from "@/lib/format";
import {
  dangerButtonClass,
  Field,
  FormError,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";

const initialState: FormState = {};

export function PickupFulfillmentPanel({
  externalOrderId,
  orderStatus,
  paymentStatus,
  orderTotal,
  items,
  branches,
  defaultBranchId,
  fulfillment,
}: {
  externalOrderId: string;
  orderStatus: string;
  paymentStatus: string;
  orderTotal: number;
  items: {
    barcode: string | null;
    sku: string | null;
    name: string;
    qty: number;
  }[];
  branches: { id: string; code: string; name: string }[];
  defaultBranchId: string;
  fulfillment: PickupFulfillment | null;
}) {
  const [branchId, setBranchId] = useState(
    fulfillment?.locationId ?? defaultBranchId,
  );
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

  const missingBarcode = items.some((i) => !i.barcode);
  const linesJson = JSON.stringify(
    items
      .filter((i) => i.barcode)
      .map((i) => ({ barcode: i.barcode!, qty: i.qty })),
  );

  const isPaid = paymentStatus === "paid";
  const isPickedUp =
    fulfillment?.status === "picked_up" || orderStatus === "picked_up";
  const isCancelled =
    fulfillment?.status === "cancelled" ||
    orderStatus === "cancelled" ||
    orderStatus === "no_show";
  const isReserved =
    fulfillment?.status === "reserved" ||
    fulfillment?.status === "ready_for_pickup";

  return (
    <Panel className="no-print">
      <PanelHeader
        title="Click & Collect fulfillment"
        description="Reserve branch stock (FEFO) and deduct when the customer collects."
        actions={
          fulfillment ? <StatusBadge status={fulfillment.status} /> : null
        }
      />
      <div className="space-y-4 px-4 py-4 sm:px-5">
        {branches.length === 0 ? (
          <p className="text-muted-foreground text-[12.5px]">
            No branch currently has Store Pickup enabled. Enable it in{" "}
            <a href="/locations" className="text-accent hover:underline">
              Locations
            </a>
            .
          </p>
        ) : isPickedUp ? (
          <p className="text-success text-[12.5px] font-medium">
            Picked up and stock deducted.
            {fulfillment && fulfillment.collectedAmount > 0
              ? ` Collected ${formatMoney(fulfillment.collectedAmount)} (${fulfillment.collectedMethod?.toUpperCase() ?? "—"}).`
              : ""}
          </p>
        ) : isCancelled ? (
          <p className="text-muted-foreground text-[12.5px]">
            Order is {orderStatus.replaceAll("_", " ")}; any reserved stock has
            been released.
          </p>
        ) : !isReserved ? (
          <form action={reserveAction} className="space-y-3">
            <input
              type="hidden"
              name="externalOrderId"
              value={externalOrderId}
            />
            <input type="hidden" name="paymentStatus" value={paymentStatus} />
            <input type="hidden" name="lines" value={linesJson} />

            <Field label="Pickup branch" htmlFor="pickup-branch">
              <select
                id="pickup-branch"
                name="locationId"
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className={selectClass}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} · {b.name}
                  </option>
                ))}
              </select>
            </Field>

            {missingBarcode ? (
              <p className="text-warning text-[12px]">
                One or more items do not have a barcode on the online variant;
                cannot reserve automatically.
              </p>
            ) : null}

            <FormError
              error={reserveState.error}
              correlationId={reserveState.correlationId}
            />

            <button
              type="submit"
              disabled={reservePending || missingBarcode}
              className={primaryButtonClass}
            >
              {reservePending
                ? "Reserving…"
                : "Reserve stock & mark Ready for Pickup"}
            </button>
          </form>
        ) : (
          <div className="space-y-4">
            <form action={handoverAction} className="space-y-3">
              <input
                type="hidden"
                name="externalOrderId"
                value={externalOrderId}
              />
              <input
                type="hidden"
                name="locationId"
                value={fulfillment!.locationId}
              />
              <input
                type="hidden"
                name="collectedAmount"
                value={isPaid ? 0 : orderTotal}
              />

              {!isPaid ? (
                <div className="border-warning/30 bg-warning-soft/40 space-y-2 rounded-md border p-3">
                  <p className="text-[12.5px] font-medium">
                    Pay at Store: collect {formatMoney(orderTotal)} before
                    handover
                  </p>
                  <Field label="Payment method" htmlFor="pickup-pay-method">
                    <select
                      id="pickup-pay-method"
                      name="collectedMethod"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                      className={selectClass}
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                      <option value="card">Card</option>
                    </select>
                  </Field>
                </div>
              ) : (
                <p className="text-success text-[12.5px] font-medium">
                  Prepaid online — verify pickup ID and hand over.
                </p>
              )}

              <FormError
                error={handoverState.error}
                correlationId={handoverState.correlationId}
              />

              <button
                type="submit"
                disabled={handoverPending}
                className={primaryButtonClass}
              >
                {handoverPending
                  ? "Completing…"
                  : "Confirm pickup & deduct stock"}
              </button>
            </form>

            <form
              action={releaseAction}
              className="border-border border-t pt-3"
            >
              <input
                type="hidden"
                name="externalOrderId"
                value={externalOrderId}
              />
              <input type="hidden" name="nextWebsiteStatus" value="no_show" />
              <FormError
                error={releaseState.error}
                correlationId={releaseState.correlationId}
              />
              <button
                type="submit"
                disabled={releasePending}
                className={dangerButtonClass}
              >
                {releasePending
                  ? "Releasing…"
                  : "Mark No-Show & release reserved stock"}
              </button>
            </form>
          </div>
        )}
      </div>
    </Panel>
  );
}
