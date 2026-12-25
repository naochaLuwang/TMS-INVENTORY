"use client";

import { useActionState, useState } from "react";
import { startCountAction, type FormState } from "@/modules/inventory/actions";
import type { CountAssociateOption } from "@/modules/inventory/server";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import type { LocationOption } from "../stock-line-fields";

const initialState: FormState = {};

export function CountStartForm({
  locations,
  associates,
  brands,
}: {
  locations: LocationOption[];
  associates: CountAssociateOption[];
  brands: string[];
}) {
  const [state, action, pending] = useActionState(
    startCountAction,
    initialState,
  );
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");

  const locationAssociates = associates.filter(
    (a) => a.locationIds.length === 0 || a.locationIds.includes(locationId),
  );

  return (
    <form
      action={action}
      className="grid gap-4 px-4 py-4 sm:grid-cols-2 sm:px-5"
    >
      <Field label="Location" htmlFor="count-location">
        <select
          id="count-location"
          name="locationId"
          required
          className={selectClass}
          value={locationId}
          onChange={(e) => setLocationId(e.target.value)}
        >
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.code} · {location.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Assign to associate (optional)"
        htmlFor="count-assigned-to"
        hint="Assign this count section to a specific staff member."
      >
        <select
          id="count-assigned-to"
          name="assignedTo"
          className={selectClass}
          defaultValue=""
        >
          <option value="">Anyone at location</option>
          {locationAssociates.map((associate) => (
            <option key={associate.id} value={associate.id}>
              {associate.name}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Section / aisle (optional)"
        htmlFor="count-section"
        hint="e.g. Skincare Aisle, Lipstick Wall, Shelf B2"
      >
        <input
          id="count-section"
          name="sectionLabel"
          maxLength={80}
          placeholder="e.g. Skincare Aisle"
          className={inputClass}
        />
      </Field>
      <Field
        label="Brand (optional)"
        htmlFor="count-brand"
        hint="Count only products from one brand, or leave on All brands."
      >
        <select
          id="count-brand"
          name="brandFilter"
          className={selectClass}
          defaultValue=""
        >
          <option value="">All brands</option>
          {brands.map((brand) => (
            <option key={brand} value={brand}>
              {brand}
            </option>
          ))}
        </select>
      </Field>
      <Field
        label="Notes (optional)"
        htmlFor="count-notes"
        hint="Leave blank for a routine cycle count."
      >
        <input
          id="count-notes"
          name="notes"
          maxLength={300}
          className={inputClass}
        />
      </Field>
      <div className="space-y-3 sm:col-span-2">
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            name="isBlind"
            value="on"
            className="border-border accent-accent size-4 rounded"
          />
          <span>
            Blind count{" "}
            <span className="text-muted-foreground text-[12px]">
              (hide expected system quantities while counting)
            </span>
          </span>
        </label>
        <FormError error={state.error} correlationId={state.correlationId} />
        <button
          type="submit"
          disabled={pending}
          className={`${primaryButtonClass} w-full sm:w-auto`}
        >
          {pending ? "Starting…" : "Start count"}
        </button>
      </div>
    </form>
  );
}
