"use client";

import { useActionState } from "react";
import {
  quarantineStockAction,
  type FormState,
} from "@/modules/inventory/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
} from "@/components/shared/form";
import {
  StockLineFields,
  type CatalogOption,
  type LocationOption,
} from "../stock-line-fields";

const initialState: FormState = {};

export function QuarantineForm({
  locations,
  catalog,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
}) {
  const [state, action, pending] = useActionState(
    quarantineStockAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-6">
      <StockLineFields
        idPrefix="quarantine"
        locations={locations}
        catalog={catalog}
        batchHint="Suspect or expired batches can be quarantined."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Quantity" htmlFor="quarantine-qty">
          <input
            id="quarantine-qty"
            name="qty"
            type="number"
            min={1}
            step={1}
            required
            inputMode="numeric"
            className={inputClass}
          />
        </Field>
        <div className="sm:col-span-2">
          <Field
            label="Reason"
            htmlFor="quarantine-reason"
            hint="Shown on the ledger and audit trail."
          >
            <input
              id="quarantine-reason"
              name="reason"
              required
              minLength={3}
              maxLength={300}
              className={inputClass}
            />
          </Field>
        </div>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Quarantining…" : "Move to quarantine"}
      </button>
    </form>
  );
}
