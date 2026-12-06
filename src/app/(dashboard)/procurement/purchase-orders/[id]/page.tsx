import Link from "next/link";
import { notFound } from "next/navigation";
import { getPurchaseOrder } from "@/modules/procurement/server";
import { transitionPurchaseOrderAction } from "@/modules/procurement/actions";
import { formatDate, formatLabel, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  inputClass,
} from "@/components/shared/form";

export default async function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await getPurchaseOrder(id);
  if (!order) notFound();

  const canReceive = ["approved", "ordered", "partially_received"].includes(
    order.status,
  );

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement/purchase-orders" className={backLinkClass}>
          ← Purchase orders
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {order.poNo}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {order.supplierName} · {order.locationName} ·{" "}
              {formatLabel(order.status)}
            </p>
          </div>
          {canReceive ? (
            <Link
              href={`/procurement/purchase-orders/${order.id}/receive`}
              className={buttonClass}
            >
              Receive goods
            </Link>
          ) : null}
        </div>
      </div>

      <section className="bg-surface rounded-md border p-4">
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-muted-foreground text-xs">Order date</p>
            <p>{formatDate(order.orderDate)}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Expected</p>
            <p>{formatDate(order.expectedDate)}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Value</p>
            <p className="tabular-nums">{formatMoney(order.totalValue)}</p>
          </div>
        </div>
        {order.terms || order.notes ? (
          <p className="text-muted-foreground mt-3 text-sm">
            {order.terms ?? ""} {order.notes ?? ""}
          </p>
        ) : null}
      </section>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Lines</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                <th className="px-4 py-2 font-medium">SKU</th>
                <th className="px-4 py-2 font-medium">Product</th>
                <th className="px-4 py-2 text-right font-medium">Ordered</th>
                <th className="px-4 py-2 text-right font-medium">Received</th>
                <th className="px-4 py-2 text-right font-medium">Accepted</th>
                <th className="px-4 py-2 text-right font-medium">Damaged</th>
                <th className="px-4 py-2 text-right font-medium">Rejected</th>
                <th className="px-4 py-2 text-right font-medium">Unit cost</th>
              </tr>
            </thead>
            <tbody>
              {order.lines.map((line) => (
                <tr
                  key={line.id}
                  className="border-border border-b last:border-0"
                >
                  <td className="px-4 py-2.5 tabular-nums">{line.sku}</td>
                  <td className="px-4 py-2.5">{line.variantName}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.orderedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.receivedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.acceptedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.damagedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {line.rejectedQty}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">
                    {formatMoney(line.unitCost)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-surface rounded-md border p-4">
        <h2 className="text-sm font-semibold">Actions</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {order.status === "draft" ? (
            <TransitionButton id={order.id} action="submit" label="Submit" />
          ) : null}
          {order.status === "submitted" ? (
            <TransitionButton id={order.id} action="approve" label="Approve" />
          ) : null}
          {order.status === "approved" ? (
            <TransitionButton
              id={order.id}
              action="order"
              label="Mark ordered"
            />
          ) : null}
          {["draft", "submitted", "approved", "ordered"].includes(
            order.status,
          ) ? (
            <form
              action={transitionPurchaseOrderAction}
              className="flex items-center gap-1"
            >
              <input type="hidden" name="id" value={order.id} />
              <input type="hidden" name="action" value="cancel" />
              <input
                name="reason"
                placeholder="Cancellation reason"
                maxLength={300}
                className={`${inputClass} h-9 w-48`}
              />
              <button
                type="submit"
                className="border-border hover:bg-surface-muted h-9 rounded-md border px-3 text-sm"
              >
                Cancel
              </button>
            </form>
          ) : null}
          {["received", "partially_received"].includes(order.status) ? (
            <TransitionButton id={order.id} action="close" label="Close" />
          ) : null}
        </div>
      </section>
    </div>
  );
}

function TransitionButton({
  id,
  action,
  label,
}: {
  id: string;
  action: string;
  label: string;
}) {
  return (
    <form action={transitionPurchaseOrderAction}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <button
        type="submit"
        className="bg-primary text-primary-foreground h-9 rounded-md px-3 text-sm font-medium"
      >
        {label}
      </button>
    </form>
  );
}
