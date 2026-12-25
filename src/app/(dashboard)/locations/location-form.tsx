"use client";

import { useActionState } from "react";
import {
  createLocationAction,
  updateLocationAction,
  type FormState,
} from "@/modules/locations/actions";
import { locationTypes } from "@/modules/locations/schemas";
import {
  buttonClass,
  Field,
  FormError,
  inputClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export type EditableLocation = {
  id: string;
  code: string;
  name: string;
  type: string;
  address: string | null;
  is_active: boolean;
  online_fulfillment_enabled: boolean;
};

export function LocationForm({ location }: { location?: EditableLocation }) {
  const isEdit = Boolean(location);
  const [state, action, pending] = useActionState(
    isEdit ? updateLocationAction : createLocationAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      {location ? (
        <input type="hidden" name="locationId" value={location.id} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" htmlFor="code" hint="A–Z, 0–9 and hyphens.">
          <input
            id="code"
            name="code"
            required
            maxLength={32}
            defaultValue={location?.code ?? ""}
            className={inputClass}
            placeholder="MAIN-WH"
          />
        </Field>
        <Field label="Name" htmlFor="name">
          <input
            id="name"
            name="name"
            required
            maxLength={120}
            defaultValue={location?.name ?? ""}
            className={inputClass}
            placeholder="Main Warehouse"
          />
        </Field>
        <Field label="Type" htmlFor="type">
          <select
            id="type"
            name="type"
            className={selectClass}
            defaultValue={location?.type ?? "warehouse"}
          >
            {locationTypes.map((type) => (
              <option key={type} value={type}>
                {type.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Address (optional)" htmlFor="address">
          <input
            id="address"
            name="address"
            maxLength={300}
            defaultValue={location?.address ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      {isEdit ? (
        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-2.5 text-[13px]">
            <input
              type="checkbox"
              name="onlineFulfillmentEnabled"
              defaultChecked={location?.online_fulfillment_enabled ?? false}
              className="border-border accent-accent mt-0.5 size-4 rounded"
            />
            <span>
              <span className="font-medium">Online fulfillment enabled</span>
              <span className="text-muted-foreground block text-[11.5px]">
                Include this location&apos;s sellable stock when syncing
                availability to the online store.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-[13px]">
            <input
              type="checkbox"
              name="isActive"
              defaultChecked={location?.is_active ?? true}
              className="border-border accent-accent mt-0.5 size-4 rounded"
            />
            <span>
              <span className="font-medium">Active location</span>
              <span className="text-muted-foreground block text-[11.5px]">
                Inactive locations are hidden from transfers, POS, and stock
                selections.
              </span>
            </span>
          </label>
        </div>
      ) : null}

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending
          ? isEdit
            ? "Saving..."
            : "Creating..."
          : isEdit
            ? "Save location"
            : "Create location"}
      </button>
    </form>
  );
}
