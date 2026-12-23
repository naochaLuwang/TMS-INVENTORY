"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  createPosPromoAction,
  updatePosPromoAction,
  type FormState,
} from "@/modules/pos/actions";
import type { AdminPosPromo } from "@/modules/pos/server";
import type { PromoType } from "@/modules/pos/promos";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

function toDatetimeLocal(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const ist = new Date(date.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

export function PromoForm({
  locations,
  promo,
}: {
  locations: { id: string; code: string; name: string }[];
  promo?: AdminPosPromo;
}) {
  const isEdit = Boolean(promo);
  const [promoType, setPromoType] = useState<PromoType>(
    promo?.promoType ?? "bogo",
  );
  const [state, action, pending] = useActionState(
    isEdit ? updatePosPromoAction : createPosPromoAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4">
      {promo ? <input type="hidden" name="promoId" value={promo.id} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Promo name" htmlFor="promo-name">
          <input
            id="promo-name"
            name="name"
            required
            maxLength={100}
            defaultValue={promo?.name ?? ""}
            placeholder="e.g. Buy 2 Get 1 Free · Lipsticks"
            className={inputClass}
          />
        </Field>

        <Field
          label="Rule type"
          htmlFor="promo-type"
          hint="Auto-promos never stack with coupons or each other."
        >
          <select
            id="promo-type"
            name="promoType"
            value={promoType}
            onChange={(e) => setPromoType(e.target.value as PromoType)}
            className={selectClass}
          >
            <option value="bogo">Buy X Get Y (BOGO)</option>
            <option value="threshold_amount">
              Bill Threshold — Flat ₹ Off
            </option>
            <option value="threshold_percent">Bill Threshold — % Off</option>
            <option value="brand_percent">Brand % Off</option>
            <option value="category_percent">Category % Off</option>
          </select>
        </Field>

        {promoType === "bogo" ? (
          <>
            <Field label="Buy qty" htmlFor="promo-buy-qty">
              <input
                id="promo-buy-qty"
                name="buyQty"
                type="number"
                min="1"
                step="1"
                defaultValue={promo?.buyQty ?? 2}
                className={inputClass}
              />
            </Field>
            <Field label="Get qty (cheapest units)" htmlFor="promo-get-qty">
              <input
                id="promo-get-qty"
                name="getQty"
                type="number"
                min="1"
                step="1"
                defaultValue={promo?.getQty ?? 1}
                className={inputClass}
              />
            </Field>
            <Field
              label="Discount on free/get unit (%)"
              htmlFor="promo-get-pct"
              hint="100% = completely free; 50% = half price."
            >
              <input
                id="promo-get-pct"
                name="getDiscountPct"
                type="number"
                min="0"
                max="100"
                step="1"
                defaultValue={promo?.getDiscountPct ?? 100}
                className={inputClass}
              />
            </Field>
          </>
        ) : null}

        {promoType === "threshold_amount" ||
        promoType === "threshold_percent" ? (
          <Field label="Minimum bill subtotal (₹)" htmlFor="promo-min-bill">
            <input
              id="promo-min-bill"
              name="minBillTotal"
              type="number"
              min="0"
              step="1"
              defaultValue={promo?.minBillTotal ?? 1999}
              className={inputClass}
            />
          </Field>
        ) : null}

        {promoType !== "bogo" ? (
          <Field
            label={
              promoType === "threshold_amount"
                ? "Discount amount (₹)"
                : "Discount (%)"
            }
            htmlFor="promo-discount-val"
          >
            <input
              id="promo-discount-val"
              name="discountValue"
              type="number"
              min="0"
              max={promoType === "threshold_amount" ? undefined : 100}
              step="0.5"
              defaultValue={promo?.discountValue ?? 10}
              className={inputClass}
            />
          </Field>
        ) : null}

        {promoType === "bogo" || promoType === "brand_percent" ? (
          <Field
            label={
              promoType === "brand_percent"
                ? "Target brand name"
                : "Filter by brand (optional)"
            }
            htmlFor="promo-brand"
            hint="Exact brand name (case-insensitive)."
          >
            <input
              id="promo-brand"
              name="targetBrand"
              maxLength={80}
              required={promoType === "brand_percent"}
              defaultValue={promo?.targetBrand ?? ""}
              placeholder="e.g. Maybelline"
              className={inputClass}
            />
          </Field>
        ) : null}

        {promoType === "bogo" || promoType === "category_percent" ? (
          <Field
            label={
              promoType === "category_percent"
                ? "Target category name"
                : "Filter by category (optional)"
            }
            htmlFor="promo-category"
            hint="Exact category name (case-insensitive)."
          >
            <input
              id="promo-category"
              name="targetCategory"
              maxLength={80}
              required={promoType === "category_percent"}
              defaultValue={promo?.targetCategory ?? ""}
              placeholder="e.g. Lipsticks"
              className={inputClass}
            />
          </Field>
        ) : null}

        <Field label="Branch scope" htmlFor="promo-location">
          <select
            id="promo-location"
            name="locationId"
            defaultValue={promo?.locationId ?? ""}
            className={selectClass}
          >
            <option value="">All branches</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code} · {loc.name}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Starts at (optional)" htmlFor="promo-starts">
          <input
            id="promo-starts"
            name="startsAt"
            type="datetime-local"
            defaultValue={toDatetimeLocal(promo?.startsAt)}
            className={inputClass}
          />
        </Field>

        <Field label="Ends at (optional)" htmlFor="promo-ends">
          <input
            id="promo-ends"
            name="endsAt"
            type="datetime-local"
            defaultValue={toDatetimeLocal(promo?.endsAt)}
            className={inputClass}
          />
        </Field>
      </div>

      {isEdit ? (
        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={promo?.isActive ?? true}
            className="border-border accent-accent size-4 rounded"
          />
          <span>Active (auto-applies at POS)</span>
        </label>
      ) : null}

      <FormError error={state.error} correlationId={state.correlationId} />

      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : isEdit ? "Save promo" : "Create promo"}
        </button>
        <Link href="/admin/promos" className={secondaryLinkClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
