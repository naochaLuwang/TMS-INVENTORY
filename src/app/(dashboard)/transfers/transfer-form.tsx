"use client";

import { useActionState } from "react";
import {
  createTransferAction,
  type FormState,
} from "@/modules/transfers/actions";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
} from "@/components/shared/form";
import type { CatalogOption, LocationOption } from "../stock/stock-line-fields";
import { TransferLines } from "./transfer-lines";

const initialState: FormState = {};

export function TransferForm({
  locations,
  catalog,
}: {
  locations: LocationOption[];
  catalog: CatalogOption[];
}) {
  const [state, action, pending] = useActionState(
    createTransferAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="From location" htmlFor="sourceLocationId">
          <select
            id="sourceLocationId"
            name="sourceLocationId"
            required
            className={selectClass}
            defaultValue={locations[0]?.id}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="To location" htmlFor="destinationLocationId">
          <select
            id="destinationLocationId"
            name="destinationLocationId"
            required
            className={selectClass}
            defaultValue={locations[1]?.id ?? locations[0]?.id}
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.code} · {location.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reference (optional)" htmlFor="referenceNo">
          <input
            id="referenceNo"
            name="referenceNo"
            maxLength={80}
            className={inputClass}
          />
        </Field>
        <Field label="Reason (optional)" htmlFor="reason">
          <input
            id="reason"
            name="reason"
            maxLength={300}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-[13px] font-medium">Lines</p>
        <TransferLines catalog={catalog} />
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create draft transfer"}
      </button>
    </form>
  );
}
