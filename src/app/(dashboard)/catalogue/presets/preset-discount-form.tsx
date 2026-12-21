"use client";

import { useActionState } from "react";
import {
  setCatalogPresetDiscountAction,
  type FormState,
} from "@/modules/catalog/actions";
import { inputClass, secondaryButtonClass } from "@/components/shared/form";

const initialState: FormState = {};

export function PresetDiscountForm({
  entity,
  id,
  name,
  currentPercent,
}: {
  entity: "brand" | "category";
  id: string;
  name: string;
  currentPercent: number | null;
}) {
  const [state, action, pending] = useActionState(
    setCatalogPresetDiscountAction,
    initialState,
  );
  const inputId = `preset-${entity}-${id}`;

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="entity" value={entity} />
      <input type="hidden" name="id" value={id} />
      <label htmlFor={inputId} className="sr-only">
        Preset discount percent for {name}
      </label>
      <input
        id={inputId}
        name="presetDiscountPercent"
        type="number"
        min={0}
        max={100}
        step="0.01"
        inputMode="decimal"
        defaultValue={currentPercent ?? ""}
        placeholder="None"
        className={`${inputClass} h-8 w-24 text-right tabular-nums`}
      />
      <span className="text-muted-foreground text-[12px]">%</span>
      <button
        type="submit"
        disabled={pending}
        className={`${secondaryButtonClass} h-8 px-2.5 text-[11.5px]`}
      >
        {pending ? "Saving…" : "Save"}
      </button>
      {state.error ? (
        <p role="alert" className="text-danger w-full text-[11px]">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p className="text-success w-full text-[11px]" role="status">
          Saved. Blank inherits; 0 disables.
        </p>
      ) : null}
    </form>
  );
}
