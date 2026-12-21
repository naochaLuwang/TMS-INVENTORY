"use client";

import { useActionState } from "react";
import { dispatchDeliveryAction } from "@/modules/pos/pickup-actions";
import type { FormState } from "@/modules/pos/actions";
import type { DeliveryFulfillment } from "@/modules/pos/pickup";
import { FormError, primaryButtonClass } from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";

const initialState: FormState = {};

export function DeliveryFulfillmentPanel({
  externalOrderId,
  fulfillment,
}: {
  externalOrderId: string;
  fulfillment: DeliveryFulfillment;
}) {
  const [state, action, pending] = useActionState(
    dispatchDeliveryAction,
    initialState,
  );

  return (
    <Panel className="no-print">
      <PanelHeader
        title="Warehouse delivery fulfillment"
        description="Stock reserved at Main Warehouse for this online delivery order."
        actions={<StatusBadge status={fulfillment.status} />}
      />
      <div className="px-4 py-4 sm:px-5">
        {fulfillment.status === "dispatched" ? (
          <p className="text-success text-[12.5px] font-medium">
            Dispatched and deducted from Main Warehouse.
          </p>
        ) : fulfillment.status === "cancelled" ? (
          <p className="text-muted-foreground text-[12.5px]">
            Reservation released.
          </p>
        ) : (
          <form action={action} className="space-y-3">
            <input
              type="hidden"
              name="externalOrderId"
              value={externalOrderId}
            />
            <FormError
              error={state.error}
              correlationId={state.correlationId}
            />
            <button
              type="submit"
              disabled={pending}
              className={primaryButtonClass}
            >
              {pending
                ? "Dispatching…"
                : "Confirm dispatch & deduct Main Warehouse stock"}
            </button>
          </form>
        )}
      </div>
    </Panel>
  );
}
