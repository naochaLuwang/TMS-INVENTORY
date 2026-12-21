import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listGoodsReceipts,
  listPurchaseInvoices,
  listPurchaseOrders,
  listPurchaseReturns,
  listRequisitions,
  listSuppliers,
} from "@/modules/procurement/server";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { BarList } from "@/components/ui/bar-chart";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";

type QueueItem = {
  key: string;
  kind: string;
  code: string;
  detail: string;
  status: string;
  href: string;
};

export default async function ProcurementPage() {
  const viewer = await requireCapability("procurement.read");
  const canReceive = can(viewer, "procurement.receive");
  const canWrite = can(viewer, "procurement.write");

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
  const openOrdersValue = openOrders.reduce(
    (sum, row) => sum + row.totalValue,
    0,
  );
  const receivableOrders = orders.filter((row) =>
    ["approved", "ordered", "partially_received"].includes(row.status),
  );
  const draftReceipts = receipts.filter((row) => row.status === "draft");
  const draftInvoices = invoices.filter((row) => row.status === "draft");
  const draftReturns = returns.filter((row) => row.status === "draft");
  const toPost =
    draftReceipts.length + draftInvoices.length + draftReturns.length;

  const queue: QueueItem[] = [
    ...draftInvoices.map((inv) => ({
      key: `inv-${inv.id}`,
      kind: "Purchase invoice",
      code: inv.invoiceNo,
      detail: `${inv.supplierName}${inv.supplierInvoiceNo ? ` · Ref ${inv.supplierInvoiceNo}` : ""} · ${inv.locationName}`,
      status: inv.status,
      href: `/procurement/purchase-invoices/${inv.id}`,
    })),
    ...draftReceipts.map((grn) => ({
      key: `grn-${grn.id}`,
      kind: "Goods receipt",
      code: grn.grnNo,
      detail: `${grn.supplierName} · PO ${grn.poNo} · ${grn.locationName}`,
      status: grn.status,
      href: `/procurement/goods-receipts/${grn.id}`,
    })),
    ...draftReturns.map((ret) => ({
      key: `ret-${ret.id}`,
      kind: "Purchase return",
      code: ret.returnNo,
      detail: `${ret.supplierName} · GRN ${ret.grnNo}`,
      status: ret.status,
      href: `/procurement/returns`,
    })),
    ...submittedRequisitions.map((req) => ({
      key: `req-${req.id}`,
      kind: "Requisition",
      code: req.requisitionNo,
      detail: `${req.supplierName ?? "Any supplier"} · ${req.locationName} · ${req.lineCount} line${req.lineCount === 1 ? "" : "s"}`,
      status: req.status,
      href: `/procurement/requisitions`,
    })),
    ...receivableOrders.slice(0, 4).map((po) => ({
      key: `po-${po.id}`,
      kind: "Ready to receive",
      code: po.poNo,
      detail: `${po.supplierName} · ${po.locationName} · ${formatMoney(po.totalValue)}`,
      status: po.status,
      href: `/procurement/purchase-orders/${po.id}`,
    })),
  ];

  const supplierCounts = new Map<string, number>();
  for (const po of openOrders) {
    supplierCounts.set(
      po.supplierName,
      (supplierCounts.get(po.supplierName) ?? 0) + 1,
    );
  }
  for (const inv of invoices.slice(0, 30)) {
    supplierCounts.set(
      inv.supplierName,
      (supplierCounts.get(inv.supplierName) ?? 0) + 1,
    );
  }
  const topSupplierItems = [...supplierCounts.entries()]
    .map(([name, count]) => ({
      key: name,
      label: name,
      value: count,
      formatted: `${count} doc${count === 1 ? "" : "s"}`,
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Procurement"
        title="Procurement"
        subtitle="Manage suppliers, purchase invoices, orders, receipts and returns."
        actions={
          <>
            <Link href="/reports/purchases" className={secondaryLinkClass}>
              Purchase report
            </Link>
            {canWrite ? (
              <>
                <Link
                  href="/procurement/suppliers/new"
                  className={secondaryLinkClass}
                >
                  Add supplier
                </Link>
                <Link
                  href="/procurement/requisitions/new"
                  className={secondaryLinkClass}
                >
                  New requisition
                </Link>
                <Link
                  href="/procurement/purchase-orders/new"
                  className={secondaryLinkClass}
                >
                  New purchase order
                </Link>
              </>
            ) : null}
            {canReceive ? (
              <Link
                href="/procurement/purchase-invoices/new"
                className={buttonLinkClass}
              >
                New purchase invoice
              </Link>
            ) : null}
          </>
        }
      />

      <StatGrid>
        <Stat
          label="Open PO value"
          value={formatMoney(openOrdersValue)}
          hint={`${openOrders.length} open order${openOrders.length === 1 ? "" : "s"}`}
          href="/procurement/purchase-orders"
        />
        <Stat
          label="To post"
          value={toPost}
          hint={`${draftInvoices.length} invoice · ${draftReceipts.length} receipt · ${draftReturns.length} return`}
          tone={toPost > 0 ? "warning" : "default"}
          href={
            draftInvoices.length > 0
              ? "/procurement/purchase-invoices"
              : draftReceipts.length > 0
                ? "/procurement/goods-receipts"
                : "/procurement/returns"
          }
        />
        <Stat
          label="Requisitions"
          value={submittedRequisitions.length}
          hint="Awaiting approval"
          href="/procurement/requisitions"
          tone={submittedRequisitions.length > 0 ? "warning" : "default"}
        />
        <Stat
          label="Active suppliers"
          value={activeSuppliers.length}
          hint={`${suppliers.length} total`}
          href="/procurement/suppliers"
        />
      </StatGrid>

      <Panel>
        <PanelHeader
          title="Action queue"
          description={
            queue.length === 0
              ? "Nothing waiting for approval, receiving or posting."
              : `${queue.length} document${queue.length === 1 ? "" : "s"} ready for action.`
          }
        />
        {queue.length === 0 ? (
          <EmptyState
            title="All caught up"
            description="Draft invoices, pending GRNs, submitted requisitions and receivable POs appear here."
          />
        ) : (
          <ul className="divide-border divide-y">
            {queue.slice(0, 8).map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="hover:bg-surface-muted/60 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground text-[11px] font-medium uppercase">
                        {item.kind}
                      </span>
                      <span className="font-mono text-[12.5px] font-semibold">
                        {item.code}
                      </span>
                    </div>
                    <p className="text-muted-foreground truncate text-[12px]">
                      {item.detail}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5">
                    <StatusBadge status={item.status} />
                    <ArrowRight
                      className="text-muted-foreground size-3.5"
                      aria-hidden
                    />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Recent purchase invoices"
            description={`${invoices.length} direct supplier invoice${invoices.length === 1 ? "" : "s"}.`}
            actions={
              <Link
                href="/procurement/purchase-invoices"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                All invoices <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          {invoices.length === 0 ? (
            <EmptyState
              title="No purchase invoices yet"
              description="Record a direct supplier purchase without creating a PO first."
            />
          ) : (
            <ul className="divide-border divide-y">
              {invoices.slice(0, 6).map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={`/procurement/purchase-invoices/${inv.id}`}
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[12.5px] font-medium">
                        {inv.invoiceNo}
                        {inv.supplierInvoiceNo ? (
                          <span className="text-muted-foreground font-normal">
                            {" "}
                            · {inv.supplierInvoiceNo}
                          </span>
                        ) : null}
                      </p>
                      <p className="text-muted-foreground truncate text-[11.5px]">
                        {inv.supplierName} · {inv.locationName} ·{" "}
                        {formatDate(inv.receiptDate)}
                      </p>
                    </div>
                    <StatusBadge status={inv.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Open purchase orders"
            description={`${openOrders.length} active PO${openOrders.length === 1 ? "" : "s"} totaling ${formatMoney(openOrdersValue)}.`}
            actions={
              <Link
                href="/procurement/purchase-orders"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                All orders <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          {openOrders.length === 0 ? (
            <EmptyState
              title="No open purchase orders"
              description="Approved, ordered and partially received POs appear here."
            />
          ) : (
            <ul className="divide-border divide-y">
              {openOrders.slice(0, 6).map((po) => (
                <li key={po.id}>
                  <Link
                    href={`/procurement/purchase-orders/${po.id}`}
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[12.5px] font-medium">
                        {po.poNo}
                      </p>
                      <p className="text-muted-foreground truncate text-[11.5px]">
                        {po.supplierName} · {po.locationName} ·{" "}
                        {formatDate(po.expectedDate ?? po.orderDate)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2.5">
                      <span className="text-[12.5px] font-medium tabular-nums">
                        {formatMoney(po.totalValue)}
                      </span>
                      <StatusBadge status={po.status} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Active suppliers"
            description="By open POs and recent purchase invoices."
            actions={
              <Link
                href="/reports/purchases"
                className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[12px]"
              >
                Purchase register <ArrowRight className="size-3" aria-hidden />
              </Link>
            }
          />
          <BarList
            items={topSupplierItems}
            emptyLabel="No supplier orders or invoices recorded yet."
            barClassName="bg-accent/40"
          />
        </Panel>

        <Panel>
          <PanelHeader
            title="Documents & directory"
            description="All procurement workflows."
          />
          <ul className="divide-border divide-y text-[13px]">
            {[
              {
                href: "/procurement/suppliers",
                label: "Suppliers",
                value: suppliers.length,
              },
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
                label: "Goods receipts (GRN)",
                value: receipts.length,
              },
              {
                href: "/procurement/purchase-invoices",
                label: "Purchase invoices",
                value: invoices.length,
              },
              {
                href: "/procurement/returns",
                label: "Purchase returns",
                value: returns.length,
              },
            ].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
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
      </div>
    </div>
  );
}
