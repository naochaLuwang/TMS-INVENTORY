"use client";

import Link from "next/link";
import { useActionState } from "react";
import {
  createPosCouponAction,
  updatePosCouponAction,
  type FormState,
} from "@/modules/pos/actions";
import type { PosCouponRow } from "@/modules/pos/server";
import {
  Field,
  FormError,
  inputClass,
  primaryButtonClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";

const initialState: FormState = {};

type LocationOption = {
  id: string;
  code: string;
  name: string;
};

export function CouponForm({
  locations,
  coupon,
}: {
  locations: LocationOption[];
  coupon?: PosCouponRow;
}) {
  const isEdit = Boolean(coupon);
  const [state, action, pending] = useActionState(
    isEdit ? updatePosCouponAction : createPosCouponAction,
    initialState,
  );

  return (
    <form action={action} className="space-y-4 px-4 py-4 sm:px-5">
      {coupon ? (
        <input type="hidden" name="couponId" value={coupon.id} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Coupon code" htmlFor="coupon-code">
          <input
            id="coupon-code"
            name="code"
            required
            maxLength={40}
            defaultValue={coupon?.code ?? ""}
            placeholder="WELCOME10"
            className={`${inputClass} font-mono uppercase`}
          />
        </Field>
        <Field label="Description (optional)" htmlFor="coupon-desc">
          <input
            id="coupon-desc"
            name="description"
            maxLength={120}
            defaultValue={coupon?.description ?? ""}
            placeholder="10% off on first purchase"
            className={inputClass}
          />
        </Field>
        <Field label="Discount type" htmlFor="coupon-type">
          <select
            id="coupon-type"
            name="discountType"
            defaultValue={coupon?.discountType ?? "percent"}
            className={selectClass}
          >
            <option value="percent">Percentage (%)</option>
            <option value="amount">Flat amount (₹)</option>
          </select>
        </Field>
        <Field label="Discount value" htmlFor="coupon-value">
          <input
            id="coupon-value"
            name="discountValue"
            type="number"
            min={0.01}
            step="0.01"
            required
            defaultValue={coupon?.discountValue ?? ""}
            placeholder="10"
            className={`${inputClass} tabular-nums`}
          />
        </Field>
        <Field label="Minimum bill (₹)" htmlFor="coupon-min">
          <input
            id="coupon-min"
            name="minBillAmount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={coupon?.minBillAmount ?? 0}
            className={`${inputClass} tabular-nums`}
          />
        </Field>
        <Field
          label="Max discount cap (₹, opt.)"
          htmlFor="coupon-max"
          hint="Useful for percentage coupons."
        >
          <input
            id="coupon-max"
            name="maxDiscountAmount"
            type="number"
            min={0}
            step="0.01"
            defaultValue={coupon?.maxDiscountAmount ?? ""}
            placeholder="No cap"
            className={`${inputClass} tabular-nums`}
          />
        </Field>
        <Field label="Branch scope" htmlFor="coupon-loc">
          <select
            id="coupon-loc"
            name="locationId"
            defaultValue={coupon?.locationId ?? ""}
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
        <Field
          label="Max uses (optional)"
          htmlFor="coupon-uses"
          hint={
            coupon
              ? `Used ${coupon.usedCount} time${coupon.usedCount === 1 ? "" : "s"} so far.`
              : "Leave blank for unlimited."
          }
        >
          <input
            id="coupon-uses"
            name="maxUses"
            type="number"
            min={1}
            step={1}
            defaultValue={coupon?.maxUses ?? ""}
            placeholder="Unlimited"
            className={`${inputClass} tabular-nums`}
          />
        </Field>
        <Field label="Valid from (optional)" htmlFor="coupon-start">
          <input
            id="coupon-start"
            name="startsAt"
            type="date"
            defaultValue={coupon?.startsAt ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Valid until (optional)" htmlFor="coupon-end">
          <input
            id="coupon-end"
            name="endsAt"
            type="date"
            defaultValue={coupon?.endsAt ?? ""}
            className={inputClass}
          />
        </Field>
      </div>

      {isEdit ? (
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={coupon?.isActive ?? true}
            className="accent-accent h-4 w-4 rounded"
          />
          Coupon is active
        </label>
      ) : null}

      <FormError error={state.error} correlationId={state.correlationId} />

      <div className="flex items-center gap-2">
        <button type="submit" disabled={pending} className={primaryButtonClass}>
          {pending ? "Saving…" : isEdit ? "Save coupon" : "Create coupon"}
        </button>
        <Link href="/admin/coupons" className={secondaryLinkClass}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
