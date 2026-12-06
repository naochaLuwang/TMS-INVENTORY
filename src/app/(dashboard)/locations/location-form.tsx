"use client";

import { useActionState } from "react";
import {
  createLocationAction,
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

export function LocationForm() {
  const [state, action, pending] = useActionState(
    createLocationAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Code" htmlFor="code" hint="A–Z, 0–9 and hyphens.">
          <input
            id="code"
            name="code"
            required
            maxLength={32}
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
            className={inputClass}
            placeholder="Main Warehouse"
          />
        </Field>
        <Field label="Type" htmlFor="type">
          <select
            id="type"
            name="type"
            className={selectClass}
            defaultValue="warehouse"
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
            className={inputClass}
          />
        </Field>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />

      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? "Creating..." : "Create location"}
      </button>
    </form>
  );
}
