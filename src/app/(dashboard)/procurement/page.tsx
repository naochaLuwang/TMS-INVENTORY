import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listGoodsReceipts,
  listPurchaseOrders,
  listPurchaseReturns,
  listRequisitions,
  listSuppliers,
} from "@/modules/procurement/server";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { secondaryLinkClass } from "@/components/shared/form";

export default async function ProcurementPage() {
  const viewer = await requireCapability("procurement.read");
  const [suppliers, requisitions, orders, receipts, returns] =
    await Promise.all([
      listSuppliers(),
      listRequisitions(),
      listPurchaseOrders(),
      listGoodsReceipts(),
      listPurchaseReturns(),
    ]);

  const activeSuppliers = suppliers.filter((supplier) => supplier.isActive);
  const submittedRequisitions = requisitions.filter(
    (row) => row.status === "submitted",
  );
  const openOrders = orders.filter((row) =>
    ["submitted", "approved", "ordered", "partially_received"].includes(
      row.status,
    ),
  );
  const draftReceipts = receipts.filter((row) => row.status === "draft");
  const draftReturns = returns.filter((row) => row.status === "draft");

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Procurement"
        title="Procurement"
        subtitle="Suppliers, requisitions, purchase orders, receipts and returns. Only posted receipts and returns change stock."
        actions={
          can(viewer, "procurement.write") ? (
            <>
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
            </>
          ) : null
        }
      />

      <StatGrid>
        <Stat
          label="Active suppliers"
          value={activeSuppliers.length}
          hint={`${suppliers.length} total`}
          href="/procurement/suppliers"
        />
        <Stat
          label="Requisitions"
          value={submittedRequisitions.length}
          hint="Awaiting approval"
          href="/procurement/requisitions"
          tone={submittedRequisitions.length > 0 ? "warning" : "default"}
        />
        <Stat
          label="Open orders"
          value={openOrders.length}
          hint={`${orders.length} purchase orders`}
          href="/procurement/purchase-orders"
        />
        <Stat
          label="To post"
          value={draftReceipts.length + draftReturns.length}
          hint={`${draftReceipts.length} receipt${draftReceipts.length === 1 ? "" : "s"} · ${draftReturns.length} return${draftReturns.length === 1 ? "" : "s"}`}
          href="/procurement/goods-receipts"
          tone={
            draftReceipts.length + draftReturns.length > 0
              ? "warning"
              : "default"
          }
        />
      </StatGrid>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Inbound documents"
            description="Requisition → purchase order → goods receipt."
          />
          <ul className="divide-border divide-y text-[13px]">
            {[
              {
                href: "/procurement/requisitions",
                label: "Requisitions",
                value: requisitions.length,
              },
              {
                href: "/procurement/purchase-orders",
                label: "Purchase orders",
                value: orders.length,
              },
              {
                href: "/procurement/goods-receipts",
                label: "Goods receipts",
                value: receipts.length,
              },
            ].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
                >
                  <span>{item.label}</span>
                  <span className="text-muted-foreground tabular-nums">
                    {item.value}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel>
          <PanelHeader
            title="Outbound documents"
            description="Supplier returns and posted corrections."
          />
          <ul className="divide-border divide-y text-[13px]">
            <li>
              <Link
                href="/procurement/returns"
                className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <span>Purchase returns</span>
                <span className="text-muted-foreground tabular-nums">
                  {returns.length}
                </span>
              </Link>
            </li>
            <li>
              <Link
                href="/procurement/returns/new"
                className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <span>Create a purchase return</span>
                <span className="text-muted-foreground">→</span>
              </Link>
            </li>
            <li>
              <Link
                href="/procurement/suppliers"
                className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
              >
                <span>Supplier list</span>
                <span className="text-muted-foreground tabular-nums">
                  {suppliers.length}
                </span>
              </Link>
            </li>
          </ul>
        </Panel>
      </div>
    </div>
  );
}
