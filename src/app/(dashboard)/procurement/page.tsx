import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listGoodsReceipts,
  listPurchaseInvoices,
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
  const [suppliers, requisitions, orders, receipts, invoices, returns] =
    await Promise.all([
      listSuppliers(),
      listRequisitions(),
      listPurchaseOrders(),
      listGoodsReceipts(),
      listPurchaseInvoices(),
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
  const draftInvoices = invoices.filter((row) => row.status === "draft");
  const draftReturns = returns.filter((row) => row.status === "draft");
  const toPost =
    draftReceipts.length + draftInvoices.length + draftReturns.length;

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Procurement"
        title="Procurement"
        subtitle="Suppliers, requisitions, purchase orders, goods receipts, direct purchase invoices and returns. Only posted receipts/invoices and returns change stock."
        actions={
          <>
            {can(viewer, "procurement.receive") ? (
              <Link
                href="/procurement/purchase-invoices/new"
                className={secondaryLinkClass}
              >
                New purchase invoice
              </Link>
            ) : null}
            {can(viewer, "procurement.write") ? (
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
            ) : null}
          </>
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
          value={toPost}
          hint={`${draftReceipts.length} receipt${draftReceipts.length === 1 ? "" : "s"} · ${draftInvoices.length} invoice${draftInvoices.length === 1 ? "" : "s"} · ${draftReturns.length} return${draftReturns.length === 1 ? "" : "s"}`}
          tone={toPost > 0 ? "warning" : "default"}
        />
      </StatGrid>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Inbound documents"
            description="Requisition → purchase order → goods receipt, plus direct purchase invoices."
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
              {
                href: "/procurement/purchase-invoices",
                label: "Purchase invoices",
                value: invoices.length,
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
