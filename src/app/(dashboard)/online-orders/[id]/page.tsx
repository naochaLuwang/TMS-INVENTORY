import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  getOnlineOrder,
  onlineOrderStatusLabel,
  resolveWebsiteOrderIdFromHold,
} from "@/modules/integrations/online-orders";
import {
  listLocationPickupFlags,
  listLocations,
} from "@/modules/locations/server";
import {
  branchMatchesLabel,
  getDeliveryFulfillment,
  getPickupFulfillment,
} from "@/modules/pos/pickup";
import { formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, secondaryLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { ConvertToPosButton } from "./convert-button";
import { DeliveryFulfillmentPanel } from "./delivery-panel";
import { PickupFulfillmentPanel } from "./pickup-panel";

function shortId(id: string) {
  return id.slice(0, 8).toUpperCase();
}

export default async function OnlineOrderInvoicePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("pos.read");
  const { id } = await params;
  const [order, allLocations, pickupFlags] = await Promise.all([
    getOnlineOrder(id),
    listLocations(),
    listLocationPickupFlags(),
  ]);
  if (!order) {
    const resolvedOrderId = await resolveWebsiteOrderIdFromHold(id);
    if (resolvedOrderId && resolvedOrderId !== id) {
      redirect(`/online-orders/${encodeURIComponent(resolvedOrderId)}`);
    }
    notFound();
  }

  const pickupBranches = allLocations.filter(
    (l) => l.type === "branch" && l.is_active && pickupFlags.get(l.id),
  );
  const matchedBranch =
    pickupBranches.find((b) => branchMatchesLabel(b, order.shippingLabel)) ??
    pickupBranches[0];
  const [fulfillment, deliveryFulfillment] =
    order.orderType === "pickup"
      ? [await getPickupFulfillment(order.id), null]
      : [null, await getDeliveryFulfillment(order.id)];
  const convertLocationId =
    (order.orderType === "pickup"
      ? (fulfillment?.locationId ?? matchedBranch?.id)
      : deliveryFulfillment?.locationId) ?? null;
  const convertLocation = allLocations.find((l) => l.id === convertLocationId);

  const address = [
    order.address.street,
    order.address.city,
    order.address.state,
    order.address.pincode,
  ].filter(Boolean);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="no-print">
        <Link href="/online-orders" className={backLinkClass}>
          ← Online orders
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Online order"
            title={`#${shortId(order.id)}`}
            meta={
              <>
                <StatusBadge
                  status={order.status}
                  label={onlineOrderStatusLabel(order.status)}
                />
                <span>{formatDateTime(order.createdAt)}</span>
                <span>
                  {order.orderType === "pickup" ? "Pickup" : "Delivery"}
                </span>
              </>
            }
            actions={
              <>
                <a
                  href={`/online-orders/labels?ids=${order.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className={secondaryLinkClass}
                >
                  Print label
                </a>
                {order.status === "pending" &&
                can(viewer, "pos.sell") &&
                convertLocationId &&
                convertLocation ? (
                  <ConvertToPosButton
                    orderId={order.id}
                    locationId={convertLocationId}
                    locationCode={convertLocation.code}
                  />
                ) : null}
              </>
            }
          />
        </div>
      </div>

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-border flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              The Makeup Store
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] tracking-[0.1em] uppercase">
              Website order invoice
            </p>
            <p className="text-muted-foreground mt-1 text-[11.5px]">
              Store copy · not a GST tax invoice
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[13px] font-semibold">
              #{shortId(order.id)}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px]">
              {formatDateTime(order.createdAt)}
            </p>
            <div className="mt-1 flex justify-end">
              <StatusBadge
                status={order.status}
                label={onlineOrderStatusLabel(order.status)}
              />
            </div>
          </div>
        </header>

        <dl className="mt-4 grid gap-4 text-[12.5px] sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Customer
            </dt>
            <dd className="mt-1">{order.address.name ?? "Guest"}</dd>
            {order.address.phone ? (
              <dd className="text-muted-foreground">{order.address.phone}</dd>
            ) : null}
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              {order.orderType === "pickup" ? "Pickup details" : "Ship to"}
            </dt>
            {address.length > 0 ? (
              <dd className="mt-1">{address.join(", ")}</dd>
            ) : (
              <dd className="text-muted-foreground mt-1">No address saved</dd>
            )}
          </div>
        </dl>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-[12.5px]">
            <thead>
              <tr className="border-border border-y">
                <th className="text-muted-foreground bg-surface-muted py-2 pl-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                  Item
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Qty
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Price
                </th>
                <th className="text-muted-foreground bg-surface-muted py-2 pr-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                  Amount
                </th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, index) => (
                <tr key={index} className="border-border border-b">
                  <td className="py-2 pl-2">
                    <p className="font-medium">{item.name}</p>
                    <p className="text-muted-foreground font-mono text-[11px]">
                      {[item.variantTitle, item.sku]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </td>
                  <td className="py-2 text-right tabular-nums">{item.qty}</td>
                  <td className="py-2 text-right tabular-nums">
                    {formatMoney(item.unitPrice)}
                    {item.mrp !== null && item.mrp > item.unitPrice ? (
                      <span className="text-muted-foreground ml-1 text-[10.5px] line-through">
                        {formatMoney(item.mrp)}
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-2 text-right font-medium tabular-nums">
                    {formatMoney(item.unitPrice * item.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="mt-4 ml-auto max-w-xs space-y-1 text-[12.5px]">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Items subtotal</dt>
            <dd className="tabular-nums">{formatMoney(order.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Shipping</dt>
            <dd className="tabular-nums">
              {order.shippingPrice > 0
                ? formatMoney(order.shippingPrice)
                : "Free"}
            </dd>
          </div>
          {order.promoDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                Promo{order.promoCode ? ` (${order.promoCode})` : ""}
              </dt>
              <dd className="tabular-nums">
                −{formatMoney(order.promoDiscount)}
              </dd>
            </div>
          ) : null}
          {order.bxgyDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Buy X Get Y</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.bxgyDiscount)}
              </dd>
            </div>
          ) : null}
          {order.manualDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Manual discount</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.manualDiscount)}
              </dd>
            </div>
          ) : null}
          {order.coinDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">M Coins</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.coinDiscount)}
              </dd>
            </div>
          ) : null}
          {order.walletDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Store wallet</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.walletDiscount)}
              </dd>
            </div>
          ) : null}
          {order.giftCardDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Gift card</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.giftCardDiscount)}
              </dd>
            </div>
          ) : null}
          {order.pointsDiscount > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Points discount</dt>
              <dd className="tabular-nums">
                −{formatMoney(order.pointsDiscount)}
              </dd>
            </div>
          ) : null}
          {order.additionalCharges > 0 ? (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">
                {order.additionalChargesLabel ?? "Additional charges"}
              </dt>
              <dd className="tabular-nums">
                {formatMoney(order.additionalCharges)}
              </dd>
            </div>
          ) : null}
          <div className="border-border flex justify-between border-t pt-1 text-[14px] font-semibold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatMoney(order.total)}</dd>
          </div>
        </dl>

        {order.manualDiscountReason || order.discountRemark ? (
          <div className="border-border text-muted-foreground mt-3 space-y-1 border-t pt-3 text-[11.5px]">
            {order.manualDiscountReason ? (
              <p>Manual discount: {order.manualDiscountReason}</p>
            ) : null}
            {order.discountRemark ? (
              <p>Discount remark: {order.discountRemark}</p>
            ) : null}
          </div>
        ) : null}

        <dl className="border-border mt-4 grid gap-3 border-t pt-4 text-[12.5px] sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Payment
            </dt>
            <dd className="mt-1 flex flex-wrap items-center gap-1.5">
              <StatusBadge status={order.paymentStatus} />
              <span className="uppercase">{order.paymentMethod}</span>
            </dd>
            {order.razorpayPaymentId ? (
              <dd className="text-muted-foreground mt-1 font-mono text-[10.5px] break-all">
                Razorpay: {order.razorpayPaymentId}
              </dd>
            ) : null}
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Fulfillment
            </dt>
            <dd className="mt-1">
              {order.orderType === "pickup" ? "Store pickup" : "Home delivery"}
            </dd>
            {order.shippingLabel ? (
              <dd className="text-muted-foreground mt-1 text-[11.5px]">
                {order.shippingLabel}
              </dd>
            ) : null}
          </div>
        </dl>

        {order.editPaidAmount > 0 ||
        order.editBalanceDue > 0 ||
        order.editRefundDue > 0 ? (
          <dl className="border-border mt-3 grid gap-2 border-t pt-3 text-[12px] sm:grid-cols-3">
            {order.editPaidAmount > 0 ? (
              <div>
                <dt className="text-muted-foreground">Paid on edit</dt>
                <dd className="tabular-nums">
                  {formatMoney(order.editPaidAmount)}
                </dd>
              </div>
            ) : null}
            {order.editBalanceDue > 0 ? (
              <div>
                <dt className="text-muted-foreground">Balance due</dt>
                <dd className="tabular-nums">
                  {formatMoney(order.editBalanceDue)}
                </dd>
              </div>
            ) : null}
            {order.editRefundDue > 0 ? (
              <div>
                <dt className="text-muted-foreground">Refund due</dt>
                <dd className="tabular-nums">
                  {formatMoney(order.editRefundDue)}
                </dd>
              </div>
            ) : null}
          </dl>
        ) : null}
      </article>

      {order.orderType === "pickup" && can(viewer, "pos.sell") ? (
        <PickupFulfillmentPanel
          externalOrderId={order.id}
          orderStatus={order.status}
          paymentStatus={order.paymentStatus}
          orderTotal={order.total}
          items={order.items}
          branches={pickupBranches}
          defaultBranchId={matchedBranch?.id ?? ""}
          fulfillment={fulfillment}
        />
      ) : null}

      {order.orderType !== "pickup" &&
      deliveryFulfillment &&
      can(viewer, "pos.sell") ? (
        <DeliveryFulfillmentPanel
          externalOrderId={order.id}
          fulfillment={deliveryFulfillment}
        />
      ) : null}
    </div>
  );
}
