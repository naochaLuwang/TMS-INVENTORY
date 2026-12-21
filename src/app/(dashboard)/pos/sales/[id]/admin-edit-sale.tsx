"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { adminUpdateSaleAction } from "@/modules/pos/actions";
import type { PosSalesAssociateOption, SaleDetail } from "@/modules/pos/server";
import { formatMoney } from "@/lib/format";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  Field,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  selectClass,
} from "@/components/shared/form";

type EditableTender = {
  method: "cash" | "upi" | "card";
  amount: string;
  reference: string;
};

export function AdminEditSalePanel({
  sale,
  associates,
}: {
  sale: SaleDetail;
  associates: PosSalesAssociateOption[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [salesAssociateId, setSalesAssociateId] = useState(
    sale.salesAssociateId ?? "",
  );
  const [customerName, setCustomerName] = useState(sale.customerName ?? "");
  const [customerPhone, setCustomerPhone] = useState(sale.customerPhone ?? "");
  const [customerGstin, setCustomerGstin] = useState(sale.customerGstin ?? "");
  const [notes, setNotes] = useState(sale.notes ?? "");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const canEditTenders =
    sale.status === "completed" && sale.returns.length === 0;
  const loyaltyPaid = sale.tenders
    .filter((t) => t.method === "mwallet" || t.method === "mcoins")
    .reduce((s, t) => s + t.amount, 0);

  const [tenders, setTenders] = useState<EditableTender[]>(() => {
    const editable = sale.tenders.filter(
      (
        t,
      ): t is SaleDetail["tenders"][number] & {
        method: "cash" | "upi" | "card";
      } => t.method === "cash" || t.method === "upi" || t.method === "card",
    );
    return editable.map((t) => ({
      method: t.method,
      amount: String(t.amount),
      reference: t.reference ?? "",
    }));
  });

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSavedMsg(null);

    startTransition(async () => {
      const res = await adminUpdateSaleAction({
        saleId: sale.id,
        salesAssociateId: salesAssociateId || null,
        customerName,
        customerPhone,
        customerGstin,
        notes,
        tenders: canEditTenders
          ? tenders.map((t) => ({
              method: t.method,
              amount: Math.max(0, Number(t.amount) || 0),
              reference: t.reference,
            }))
          : undefined,
        reason,
      });

      if (!res.ok) {
        setError(res.error ?? "Failed to update bill.");
        return;
      }

      setReason("");
      setSavedMsg("Bill updated and logged.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Panel className="no-print">
      <PanelHeader
        title="Admin bill edit"
        description="Only owners/admins can edit associate, customer details, notes, or cash/UPI/card tenders after checkout. Every change is audit-logged."
        actions={
          <button
            type="button"
            onClick={() => {
              setOpen((v) => !v);
              setError(null);
              setSavedMsg(null);
            }}
            className={secondaryButtonClass}
          >
            <Pencil className="size-3.5" aria-hidden />
            {open ? "Close editor" : "Edit bill"}
          </button>
        }
      />

      {savedMsg && !open ? (
        <p className="text-success px-4 pb-3 text-[12.5px] font-medium sm:px-5">
          {savedMsg}
        </p>
      ) : null}

      {open ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 border-t px-4 py-4 sm:px-5"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Sales associate" htmlFor="admin-edit-assoc">
              <select
                id="admin-edit-assoc"
                value={salesAssociateId}
                onChange={(e) => setSalesAssociateId(e.target.value)}
                className={selectClass}
              >
                <option value="">Unassigned</option>
                {associates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Customer name" htmlFor="admin-edit-cname">
              <input
                id="admin-edit-cname"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Walk-in"
                className={inputClass}
              />
            </Field>

            <Field label="Customer phone" htmlFor="admin-edit-cphone">
              <input
                id="admin-edit-cphone"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="Phone number"
                className={inputClass}
              />
            </Field>

            <Field label="Customer GSTIN" htmlFor="admin-edit-cgstin">
              <input
                id="admin-edit-cgstin"
                value={customerGstin}
                onChange={(e) => setCustomerGstin(e.target.value)}
                placeholder="Optional GSTIN"
                className={`${inputClass} font-mono uppercase`}
              />
            </Field>
          </div>

          <Field label="Bill notes" htmlFor="admin-edit-notes">
            <input
              id="admin-edit-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes"
              className={inputClass}
            />
          </Field>

          {canEditTenders ? (
            <div className="border-border space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[12.5px] font-semibold">
                    Payment tenders (Bill total: {formatMoney(sale.grandTotal)})
                  </p>
                  {loyaltyPaid > 0 ? (
                    <p className="text-muted-foreground text-[11.5px]">
                      MWallet/MCoins locked: {formatMoney(loyaltyPaid)} · Max
                      cash/UPI/card:{" "}
                      {formatMoney(Math.max(0, sale.grandTotal - loyaltyPaid))}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setTenders((prev) => [
                      ...prev,
                      { method: "cash", amount: "0", reference: "" },
                    ])
                  }
                  className={secondaryButtonClass}
                >
                  <Plus className="size-3.5" aria-hidden />
                  Add tender
                </button>
              </div>

              {tenders.map((t, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 sm:grid-cols-[130px_130px_1fr_auto]"
                >
                  <select
                    value={t.method}
                    onChange={(e) =>
                      setTenders((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? {
                                ...row,
                                method: e.target.value as
                                  "cash" | "upi" | "card",
                              }
                            : row,
                        ),
                      )
                    }
                    className={selectClass}
                  >
                    <option value="cash">Cash</option>
                    <option value="upi">UPI</option>
                    <option value="card">Card</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={t.amount}
                    onChange={(e) =>
                      setTenders((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, amount: e.target.value } : row,
                        ),
                      )
                    }
                    placeholder="Amount"
                    className={`${inputClass} text-right tabular-nums`}
                  />
                  <input
                    value={t.reference}
                    onChange={(e) =>
                      setTenders((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, reference: e.target.value }
                            : row,
                        ),
                      )
                    }
                    placeholder="Reference (optional)"
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setTenders((prev) => prev.filter((_, i) => i !== idx))
                    }
                    aria-label="Remove tender"
                    className="text-muted-foreground hover:text-danger rounded px-2 py-1"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground text-[12px]">
              Tenders are locked because this bill is voided or has returns. For
              wrong items/quantities, use Void or Return / Exchange in POS.
            </p>
          )}

          <Field label="Reason for edit (required)" htmlFor="admin-edit-reason">
            <input
              id="admin-edit-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Wrong sales associate selected at billing"
              required
              minLength={3}
              className={inputClass}
            />
          </Field>

          {error ? <p className="text-danger text-[12.5px]">{error}</p> : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className={secondaryButtonClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending || reason.trim().length < 3}
              className={primaryButtonClass}
            >
              {pending ? "Saving…" : "Save changes"}
            </button>
          </div>
        </form>
      ) : null}
    </Panel>
  );
}
