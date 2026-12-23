"use client";

import { useActionState } from "react";
import { startCountAction, type FormState } from "@/modules/inventory/actions";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import type { LocationOption } from "../stock-line-fields";

const initialState: FormState = {};

export function CountStartForm({ locations }: { locations: LocationOption[] }) {
  const [state, action, pending] = useActionState(
    startCountAction,
    initialState,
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
          defaultValue={locations[0]?.id}
        >
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.code} · {location.name}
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
