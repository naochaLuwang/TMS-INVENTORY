"use client";

import { useState, useTransition } from "react";
import { quickSetCatalogPresetDiscountAction } from "@/modules/catalog/actions";
import { inputClass, secondaryButtonClass } from "@/components/shared/form";

const QUICK_PERCENTS = [5, 10, 15, 20, 25];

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
        <div className="hidden items-center gap-1 sm:flex">
          {QUICK_PERCENTS.map((pct) => {
            const active = currentPercent === pct;
            return (
              <button
                key={pct}
                type="button"
                disabled={pending}
                onClick={() => applyPercent(pct)}
                className={`rounded border px-2 py-1 text-[11px] font-medium tabular-nums transition-colors ${
                  active
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-border bg-surface hover:bg-surface-muted text-muted-foreground"
                }`}
              >
                {pct}%
              </button>
            );
          })}
          {currentPercent !== null ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => applyPercent(null)}
              className="border-border hover:bg-surface-muted text-muted-foreground rounded border px-2 py-1 text-[11px]"
              title="Clear override and inherit from parent"
            >
              Clear
            </button>
          ) : null}
        </div>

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
          onChange={(e) => setValue(e.target.value)}
          placeholder="Inherit"
          className={`${inputClass} h-8 w-20 text-right text-[12.5px] tabular-nums`}
        />
        <span className="text-muted-foreground text-[12px]">%</span>
        <button
          type="submit"
          disabled={pending}
          className={`${secondaryButtonClass} h-8 px-2.5 text-[11.5px]`}
        >
          {pending ? "…" : "Save"}
        </button>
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
