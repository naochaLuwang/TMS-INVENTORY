import Link from "next/link";
import { listPurchaseOrders } from "@/modules/procurement/server";
import { formatDate, formatLabel, formatMoney } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";

export default async function PurchaseOrdersPage() {
  const orders = await listPurchaseOrders();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Purchase orders
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Ordered quantities and receipts against them.
            </p>
          </div>
          <Link
            href="/procurement/purchase-orders/new"
            className={buttonLinkClass}
          >
            New purchase order
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        {orders.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No purchase orders yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">PO</th>
                  <th className="px-4 py-2 font-medium">Supplier</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Order date</th>
                  <th className="px-4 py-2 font-medium">Expected</th>
                  <th className="px-4 py-2 text-right font-medium">Lines</th>
                  <th className="px-4 py-2 text-right font-medium">Value</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order) => (
                  <tr
                    key={order.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      <Link
                        href={`/procurement/purchase-orders/${order.id}`}
                        className="hover:underline"
                      >
                        {order.poNo}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">{order.supplierName}</td>
                    <td className="px-4 py-2.5">{order.locationName}</td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDate(order.orderDate)}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDate(order.expectedDate)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {order.lineCount}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {formatMoney(order.totalValue)}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(order.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
