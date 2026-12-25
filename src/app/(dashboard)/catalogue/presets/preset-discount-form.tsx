"use client";

import { useState, useTransition } from "react";
import { quickSetCatalogPresetDiscountAction } from "@/modules/catalog/actions";
import { inputClass, secondaryButtonClass } from "@/components/shared/form";

export function PresetDiscountForm({
  entity,
  id,
  name,
  currentPercent,
  onSaved,
}: {
  entity: "brand" | "category" | "product" | "variant";
  id: string;
  name: string;
  currentPercent: number | null;
  onSaved?: (next: number | null) => void;
}) {
  const [value, setValue] = useState(
    currentPercent == null ? "" : String(currentPercent),
  );
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const inputId = `preset-${entity}-${id}`;

  function applyPercent(next: number | null) {
    setError(null);
    setSavedMsg(null);
    setValue(next == null ? "" : String(next));
    startTransition(async () => {
      const res = await quickSetCatalogPresetDiscountAction({
        entity,
        id,
        presetDiscountPercent: next,
      });
      if (res.error) {
        setError(res.error);
      } else {
        setSavedMsg(next == null ? "Cleared" : `Saved ${next}%`);
        onSaved?.(next);
      }
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = value.trim();
    if (trimmed === "") {
      applyPercent(null);
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 100) {
      setError("Enter a percentage between 0 and 100.");
      return;
    }
    applyPercent(Math.round(num * 100) / 100);
  }

  return (
    <div className="space-y-1">
      <form
        onSubmit={handleSubmit}
        className="flex flex-wrap items-center gap-1.5"
      >
        <label htmlFor={inputId} className="sr-only">
          Preset discount percent for {name}
        </label>
        <input
          id={inputId}
          type="number"
          min={0}
          max={100}
          step="0.01"
          inputMode="decimal"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError(null);
            setSavedMsg(null);
          }}
          placeholder="Inherit"
          title="Blank inherits the preset; 0 disables the discount."
          className={`${inputClass} h-8 w-24 text-right text-[12.5px] tabular-nums`}
        />
        <span className="text-muted-foreground text-[12px]">%</span>
        <button
          type="submit"
          disabled={pending}
          className={`${secondaryButtonClass} h-8 px-2.5 text-[11.5px]`}
        >
          {pending ? "…" : "Save"}
        </button>
        {currentPercent !== null ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => applyPercent(null)}
            className="text-muted-foreground hover:text-foreground px-1.5 text-[11.5px] font-medium"
            title="Clear and inherit the applicable preset"
          >
            Clear
          </button>
        ) : null}
      </form>
      {error ? (
        <p role="alert" className="text-danger text-[11px]">
          {error}
        </p>
      ) : null}
      {savedMsg ? (
        <p className="text-success text-[11px]" role="status">
          {savedMsg}
        </p>
      ) : null}
    </div>
  );
}
