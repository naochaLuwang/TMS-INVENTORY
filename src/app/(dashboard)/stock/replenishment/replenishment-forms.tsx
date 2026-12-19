"use client";

import { useActionState } from "react";
import {
  raiseReplenishmentAction,
  setReorderRuleAction,
  type FormState,
} from "@/modules/replenishment/actions";
import type { ReorderRuleRow } from "@/modules/replenishment/server";
import type { ReplenishmentSuggestion } from "@/modules/replenishment/server";
import type { NetworkLocation } from "@/modules/transfers/server";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

export function ReorderRuleForm({
  locationId,
  variants,
  rules,
  selectedRule,
}: {
  locationId: string;
  variants: { id: string; label: string }[];
  rules: ReorderRuleRow[];
  selectedRule: ReorderRuleRow | null;
}) {
  const [state, action, pending] = useActionState(
    setReorderRuleAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="locationId" value={locationId} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Product" htmlFor="rule-variant">
          <select
            id="rule-variant"
            name="variantId"
            required
            defaultValue={selectedRule?.variantId ?? ""}
            className={selectClass}
          >
            <option value="">Select a product…</option>
            {variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.label}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Reorder at"
          htmlFor="rule-point"
          hint="Suggest when available stock is at or below this."
        >
          <input
            id="rule-point"
            name="reorderPoint"
            type="number"
            min={0}
            step={1}
            required
            defaultValue={selectedRule?.reorderPoint ?? 5}
            className={inputClass}
          />
        </Field>
        <Field label="Fill up to" htmlFor="rule-target">
          <input
            id="rule-target"
            name="targetQty"
            type="number"
            min={1}
            step={1}
            required
            defaultValue={selectedRule?.targetQty ?? 10}
            className={inputClass}
          />
        </Field>
        <Field label="Active" htmlFor="rule-active">
          <input
            id="rule-active"
            name="isActive"
            type="checkbox"
            defaultChecked={selectedRule ? selectedRule.isActive : true}
            className="mt-2 size-4"
          />
        </Field>
      </div>
      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Saving…" : selectedRule ? "Update rule" : "Add rule"}
      </button>
      {rules.length > 0 && selectedRule ? (
        <p className="text-muted-foreground text-[11.5px]">
          Editing the rule for {selectedRule.sku}.
        </p>
      ) : null}
    </form>
  );
}

export function ReplenishRequestForm({
  destinationId,
  sources,
  suggestions,
}: {
  destinationId: string;
  sources: NetworkLocation[];
  suggestions: ReplenishmentSuggestion[];
}) {
  const [state, action, pending] = useActionState(
    raiseReplenishmentAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="destinationLocationId" value={destinationId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Request from" htmlFor="replenish-source">
          <select
            id="replenish-source"
            name="sourceLocationId"
            required
            defaultValue={sources[0]?.id}
            className={selectClass}
          >
            {sources.map((source) => (
              <option key={source.id} value={source.id}>
                {source.code} · {source.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reason" htmlFor="replenish-reason">
          <input
            id="replenish-reason"
            name="reason"
            required
            minLength={3}
            maxLength={300}
            defaultValue="Replenishment: below reorder point"
            className={inputClass}
          />
        </Field>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13px]">
          <caption className="sr-only">
            Products below their reorder point at this location
          </caption>
          <thead>
            <tr className="border-border border-b">
              <th scope="col" className="w-10 px-2 py-2">
                <span className="sr-only">Request</span>
              </th>
              <th
                scope="col"
                className="text-muted-foreground px-2 py-2 text-left text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Product
              </th>
              <th
                scope="col"
                className="text-muted-foreground px-2 py-2 text-right text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Available
              </th>
              <th
                scope="col"
                className="text-muted-foreground px-2 py-2 text-right text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Point → target
              </th>
              <th
                scope="col"
                className="text-muted-foreground px-2 py-2 text-right text-[11px] font-medium tracking-[0.08em] uppercase"
              >
                Request qty
              </th>
            </tr>
          </thead>
          <tbody>
            {suggestions.map((suggestion) => (
              <tr
                key={suggestion.variantId}
                className="border-border border-b last:border-0"
              >
                <td className="px-2 py-2">
                  <input
                    type="checkbox"
                    name="variant"
                    value={suggestion.variantId}
                    defaultChecked
                    aria-label={`Request ${suggestion.sku}`}
                    className="size-4"
                  />
                </td>
                <td className="px-2 py-2">
                  <p className="font-mono text-[12px] font-medium">
                    {suggestion.sku}
                  </p>
                  <p className="truncate">
                    {suggestion.productName}
                    {suggestion.variantName &&
                    suggestion.variantName !== suggestion.productName
                      ? ` · ${suggestion.variantName}`
                      : ""}
                  </p>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {suggestion.available}
                </td>
                <td className="text-muted-foreground px-2 py-2 text-right tabular-nums">
                  {suggestion.reorderPoint} → {suggestion.targetQty}
                </td>
                <td className="px-2 py-2 text-right">
                  <input
                    type="number"
                    name={`qty_${suggestion.variantId}`}
                    min={1}
                    max={suggestion.suggestedQty}
                    step={1}
                    defaultValue={suggestion.suggestedQty}
                    aria-label={`Quantity for ${suggestion.sku}`}
                    className={`${inputClass} w-20 text-right`}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <FormError error={state.error} correlationId={state.correlationId} />
      <button
        type="submit"
        disabled={pending}
        className={`${primaryButtonClass} w-full sm:w-auto`}
      >
        {pending ? "Requesting…" : "Request transfer"}
      </button>
    </form>
  );
}
