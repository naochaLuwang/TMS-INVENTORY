"use client";

import { useActionState, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  returnSaleAction,
  voidSaleAction,
  type FormState,
} from "@/modules/pos/actions";
import { round2 } from "@/modules/pos/totals";
import { formatMoney } from "@/lib/format";
import {
  dangerButtonClass,
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  selectClass,
} from "@/components/shared/form";
import { Panel, PanelHeader } from "@/components/ui/panel";

const initialState: FormState = {};

export type ReturnableLine = {
  id: string;
  sku: string;
  productName: string;
  variantName: string;
  qty: number;
  lineTotal: number;
  returnedQty: number;
  refundedAmount: number;
};

type TenderRow = {
  method: "cash" | "upi" | "card" | "mwallet";
  amount: string;
  reference: string;
};

const BASE_METHODS: TenderRow["method"][] = ["cash", "upi", "card"];
const WALLET_METHODS: TenderRow["method"][] = [
  "cash",
  "upi",
  "card",
  "mwallet",
];

function formatMethodLabel(method: TenderRow["method"]) {
  if (method === "mwallet") return "MWALLET (Online Wallet)";
  return method.toUpperCase();
}

export function VoidSaleForm({ saleId }: { saleId: string }) {
  const [state, action, pending] = useActionState(voidSaleAction, initialState);

  return (
    <Panel>
      <PanelHeader
        title="Void sale"
        description="Voiding restores every sold unit to its original batch and excludes the sale from shift cash. Only sales from the current open shift with no returns can be voided."
      />
      <form action={action} className="space-y-3 px-4 py-4 sm:px-5">
        <input type="hidden" name="saleId" value={saleId} />
        <Field label="Reason" htmlFor="void-reason">
          <input
            id="void-reason"
            name="reason"
            required
            minLength={3}
            maxLength={200}
            placeholder="e.g. duplicate ring"
            className={inputClass}
          />
        </Field>
        <FormError error={state.error} correlationId={state.correlationId} />
        <button type="submit" disabled={pending} className={dangerButtonClass}>
          {pending ? "Voiding…" : "Void sale and restore stock"}
        </button>
      </form>
    </Panel>
  );
}

export function ReturnSaleForm({
  saleId,
  lines,
  canRefundToWallet = false,
}: {
  saleId: string;
  lines: ReturnableLine[];
  canRefundToWallet?: boolean;
}) {
  const methods = canRefundToWallet ? WALLET_METHODS : BASE_METHODS;
  const [state, action, pending] = useActionState(
    returnSaleAction,
    initialState,
  );
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [tenders, setTenders] = useState<TenderRow[]>([
    { method: "cash", amount: "", reference: "" },
  ]);

  function remaining(line: ReturnableLine) {
    return line.qty - line.returnedQty;
  }

  function refundFor(line: ReturnableLine, qty: number) {
    if (qty <= 0) return 0;
    if (qty === remaining(line)) {
      return round2(line.lineTotal - line.refundedAmount);
    }
    return round2((line.lineTotal * qty) / line.qty);
  }

  const selected = lines
    .map((line) => ({
      line,
      qty: Math.trunc(Number(quantities[line.id]) || 0),
    }))
    .filter((entry) => entry.qty > 0);

  const total = round2(
    selected.reduce((sum, entry) => sum + refundFor(entry.line, entry.qty), 0),
  );
  const payable = tenders.length === 1;
  const tenderTotal = payable
    ? total
    : round2(
        tenders.reduce((sum, tender) => sum + (Number(tender.amount) || 0), 0),
      );
  const tenderMismatch = !payable && Math.abs(tenderTotal - total) > 0.001;

  const linesPayload = JSON.stringify(
    selected.map((entry) => ({
      saleLineId: entry.line.id,
      qty: entry.qty,
    })),
  );
  const tenderPayload = JSON.stringify(
    tenders.map((tender) => ({
      method: tender.method,
      amount: payable ? total : Number(tender.amount),
      ...(tender.reference.trim()
        ? { reference: tender.reference.trim() }
        : {}),
    })),
  );

  function addTender() {
    setTenders((current) =>
      current.length === 1
        ? [
            { ...current[0], amount: total.toFixed(2) },
            { method: "cash", amount: "", reference: "" },
          ]
        : [...current, { method: "cash", amount: "", reference: "" }],
    );
  }

  return (
    <Panel>
      <PanelHeader
        title="Return items"
        description="Choose quantities to return; the refund is prorated to the line total and the stock goes back to its original batch. Expired batches are restocked as expired."
      />
      <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
        <input type="hidden" name="saleId" value={saleId} />
        <input type="hidden" name="lines" value={linesPayload} />
        <input type="hidden" name="tenders" value={tenderPayload} />

        <ul className="divide-border divide-y">
          {lines.map((line) => {
            const left = remaining(line);
            const chosen = Math.trunc(Number(quantities[line.id]) || 0);
            const refund = refundFor(line, chosen);
            return (
              <li
                key={line.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-[12.5px] font-medium">
                    {line.productName}
                  </p>
                  <p className="text-muted-foreground font-mono text-[11px]">
                    {line.sku}
                    {line.variantName !== line.productName
                      ? ` · ${line.variantName}`
                      : ""}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-[11.5px]">
                    Sold {line.qty} · already returned {line.returnedQty} ·{" "}
                    {left} returnable
                  </p>
                </div>
                <div className="flex items-end gap-3">
                  {chosen > 0 ? (
                    <span className="text-muted-foreground text-[12px] tabular-nums">
                      Refund {formatMoney(refund)}
                    </span>
                  ) : null}
                  <div>
                    <label
                      htmlFor={`return-qty-${line.id}`}
                      className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                    >
                      Return qty
                    </label>
                    <input
                      id={`return-qty-${line.id}`}
                      type="number"
                      min={0}
                      max={left}
                      step={1}
                      value={quantities[line.id] ?? ""}
                      disabled={left <= 0}
                      onChange={(event) => {
                        const next = Math.trunc(
                          Number(event.target.value) || 0,
                        );
                        setQuantities((current) => ({
                          ...current,
                          [line.id]: String(Math.min(left, Math.max(0, next))),
                        }));
                      }}
                      placeholder="0"
                      className={`${inputClass} mt-1 h-8 w-20 text-right`}
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="border-border border-t pt-3">
          <p className="text-[13px] font-semibold tabular-nums">
            Refund total: {formatMoney(total)}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-medium">Refund to</p>
            <button
              type="button"
              onClick={addTender}
              className="text-accent text-[12px] font-medium hover:underline"
            >
              + Split refund
            </button>
          </div>
          {tenders.map((tender, index) => (
            <div key={index} className="flex items-end gap-2">
              <div className="w-24">
                <label
                  htmlFor={`refund-method-${index}`}
                  className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                >
                  Method
                </label>
                <select
                  id={`refund-method-${index}`}
                  value={tender.method}
                  onChange={(event) =>
                    setTenders((current) =>
                      current.map((row, position) =>
                        position === index
                          ? {
                              ...row,
                              method: event.target.value as TenderRow["method"],
                            }
                          : row,
                      ),
                    )
                  }
                  className={`${selectClass} mt-1 h-8`}
                >
                  {methods.map((method) => (
                    <option key={method} value={method}>
                      {formatMethodLabel(method)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="w-24">
                <label
                  htmlFor={`refund-amount-${index}`}
                  className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                >
                  Amount
                </label>
                {payable ? (
                  <p
                    id={`refund-amount-${index}`}
                    className="mt-2 text-[12.5px] tabular-nums"
                  >
                    {formatMoney(total)}
                  </p>
                ) : (
                  <input
                    id={`refund-amount-${index}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={tender.amount}
                    onChange={(event) =>
                      setTenders((current) =>
                        current.map((row, position) =>
                          position === index
                            ? { ...row, amount: event.target.value }
                            : row,
                        ),
                      )
                    }
                    className={`${inputClass} mt-1 h-8`}
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={`refund-ref-${index}`}
                  className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase"
                >
                  Ref
                </label>
                <input
                  id={`refund-ref-${index}`}
                  value={tender.reference}
                  onChange={(event) =>
                    setTenders((current) =>
                      current.map((row, position) =>
                        position === index
                          ? { ...row, reference: event.target.value }
                          : row,
                      ),
                    )
                  }
                  placeholder="Optional"
                  className={`${inputClass} mt-1 h-8`}
                />
              </div>
              {tenders.length > 1 ? (
                <button
                  type="button"
                  aria-label="Remove refund tender"
                  onClick={() =>
                    setTenders((current) =>
                      current.filter((_, position) => position !== index),
                    )
                  }
                  className="text-muted-foreground hover:text-danger mb-1.5 rounded p-1"
                >
                  <Trash2 className="size-3.5" aria-hidden />
                </button>
              ) : null}
            </div>
          ))}
          {tenderMismatch ? (
            <p role="alert" className="text-danger text-[12px]">
              Refund tenders total {formatMoney(tenderTotal)} but the refund is{" "}
              {formatMoney(total)}.
            </p>
          ) : null}
        </div>

        <Field label="Reason" htmlFor="return-reason">
          <input
            id="return-reason"
            name="reason"
            required
            minLength={3}
            maxLength={200}
            placeholder="e.g. customer changed mind"
            className={inputClass}
          />
        </Field>

        <FormError error={state.error} correlationId={state.correlationId} />
        <button
          type="submit"
          disabled={pending || total <= 0 || tenderMismatch}
          className={primaryButtonClass}
        >
          {pending ? "Processing return…" : `Refund ${formatMoney(total)}`}
        </button>
      </form>
    </Panel>
  );
}
