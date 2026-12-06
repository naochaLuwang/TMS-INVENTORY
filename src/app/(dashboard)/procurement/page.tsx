import Link from "next/link";
import {
  listGoodsReceipts,
  listPurchaseOrders,
  listPurchaseReturns,
  listRequisitions,
  listSuppliers,
} from "@/modules/procurement/server";
import { secondaryLinkClass } from "@/components/shared/form";

export default async function ProcurementPage() {
  const [suppliers, requisitions, orders, receipts, returns] =
    await Promise.all([
      listSuppliers(),
      listRequisitions(),
      listPurchaseOrders(),
      listGoodsReceipts(),
      listPurchaseReturns(),
    ]);

  const cards = [
    {
      href: "/procurement/suppliers",
      title: "Suppliers",
      value: suppliers.filter((supplier) => supplier.isActive).length,
      hint: "Active suppliers",
    },
    {
      href: "/procurement/requisitions",
      title: "Requisitions",
      value: requisitions.filter((row) => row.status === "submitted").length,
      hint: "Awaiting approval",
    },
    {
      href: "/procurement/purchase-orders",
      title: "Purchase orders",
      value: orders.filter((row) =>
        ["submitted", "approved", "ordered", "partially_received"].includes(
          row.status,
        ),
      ).length,
      hint: "Open orders",
    },
    {
      href: "/procurement/goods-receipts",
      title: "Goods receipts",
      value: receipts.filter((row) => row.status === "draft").length,
      hint: "Draft receipts to post",
    },
    {
      href: "/procurement/returns",
      title: "Purchase returns",
      value: returns.filter((row) => row.status === "draft").length,
      hint: "Draft returns to post",
    },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Procurement</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Suppliers, requisitions, purchase orders, receipts and returns. Only
          posted receipts and returns change stock.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="bg-surface hover:border-border-strong rounded-md border px-4 py-4"
          >
            <p className="text-muted-foreground text-[13px]">{card.title}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {card.value}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">{card.hint}</p>
          </Link>
        ))}
      </div>

      <section className="bg-surface rounded-md border p-4">
        <h2 className="text-sm font-semibold">Quick actions</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link
            href="/procurement/suppliers/new"
            className={secondaryLinkClass}
          >
            Add supplier
          </Link>
          <Link
            href="/procurement/purchase-orders/new"
            className={secondaryLinkClass}
          >
            New purchase order
          </Link>
          <Link
            href="/procurement/requisitions/new"
            className={secondaryLinkClass}
          >
            New requisition
          </Link>
        </div>
      </section>
    </div>
  );
}
