import Link from "next/link";
import { notFound } from "next/navigation";
import { can, requireCapability } from "@/lib/auth/viewer";
import { getSupplierDetail } from "@/modules/procurement/server";
import { formatDate, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";

export default async function SupplierDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("procurement.read");
  const { id } = await params;
  const supplier = await getSupplierDetail(id);
  if (!supplier) notFound();

  const canWrite = can(viewer, "procurement.write");
  const canReceive = can(viewer, "procurement.receive");
  const openOrders = supplier.orders.filter((po) =>
    ["submitted", "approved", "ordered", "partially_received"].includes(
      po.status,
    ),
  );
  const openPoValue = openOrders.reduce((sum, po) => sum + po.totalValue, 0);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link href="/procurement/suppliers" className={backLinkClass}>
          ← Suppliers
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Supplier"
            title={supplier.name}
            subtitle={supplier.code}
            meta={
              <>
                <StatusBadge
                  status={supplier.isActive ? "active" : "archived"}
                />
                {supplier.gstin ? (
                  <span className="font-mono">GSTIN {supplier.gstin}</span>
                ) : null}
                {supplier.leadTimeDays != null ? (
                  <span>{supplier.leadTimeDays}d lead time</span>
                ) : null}
              </>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {canWrite ? (
                  <Link
                    href={`/procurement/suppliers/${supplier.id}/edit`}
                    className={secondaryLinkClass}
                  >
                    Edit supplier
                  </Link>
                ) : null}
                {canReceive ? (
                  <Link
                    href="/procurement/purchase-invoices/new"
                    className={buttonLinkClass}
                  >
                    New purchase invoice
                  </Link>
                ) : null}
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Open POs"
          value={openOrders.length.toLocaleString("en-IN")}
          hint={formatMoney(openPoValue)}
        />
        <Stat
          label="Posted purchases"
          value={formatMoney(supplier.ledgerSummary.totalInvoiced)}
          hint={`${supplier.invoices.length} direct invoice${supplier.invoices.length === 1 ? "" : "s"}`}
        />
        <Stat
          label="Return credits"
          value={formatMoney(supplier.ledgerSummary.totalReturned)}
          hint={`${supplier.returns.length} return${supplier.returns.length === 1 ? "" : "s"}`}
        />
        <Stat
          label="Net payable"
          value={formatMoney(supplier.ledgerSummary.netPayable)}
          hint="Posted receipts minus returns"
        />
      </StatGrid>

      <Panel>
        <PanelHeader title="Supplier details" />
        <dl className="grid grid-cols-2 gap-4 px-4 py-4 text-[12.5px] sm:grid-cols-4 sm:px-5">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Contact
            </dt>
            <dd className="mt-1">{supplier.contactName ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Phone
            </dt>
            <dd className="mt-1 font-mono">{supplier.phone ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Email
            </dt>
            <dd className="mt-1 truncate">{supplier.email ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Payment terms
            </dt>
            <dd className="mt-1">{supplier.paymentTerms ?? "—"}</dd>
          </div>
          {supplier.address ? (
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                Address
              </dt>
              <dd className="mt-1">{supplier.address}</dd>
            </div>
          ) : null}
        </dl>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel>
          <PanelHeader
            title="Purchase invoices"
            description="Latest 50 direct supplier invoices."
          />
          {supplier.invoices.length === 0 ? (
            <EmptyState
              title="No purchase invoices"
              description="Direct invoices from this supplier appear here."
            />
          ) : (
            <ul className="divide-border divide-y">
              {supplier.invoices.map((inv) => (
                <li key={inv.id}>
                  <Link
                    href={`/procurement/purchase-invoices/${inv.id}`}
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[12.5px] font-medium">
                        {inv.invoiceNo}
                        {inv.supplierInvoiceNo
                          ? ` · ${inv.supplierInvoiceNo}`
                          : ""}
                      </p>
                      <p className="text-muted-foreground text-[11.5px]">
                        {inv.locationName} · {formatDate(inv.receiptDate)}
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
            title="Purchase orders"
            description="Latest 50 purchase orders."
          />
          {supplier.orders.length === 0 ? (
            <EmptyState
              title="No purchase orders"
              description="Orders raised for this supplier appear here."
            />
          ) : (
            <ul className="divide-border divide-y">
              {supplier.orders.map((po) => (
                <li key={po.id}>
                  <Link
                    href={`/procurement/purchase-orders/${po.id}`}
                    className="hover:bg-surface-muted/60 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[12.5px] font-medium">
                        {po.poNo}
                      </p>
                      <p className="text-muted-foreground text-[11.5px]">
                        {po.locationName} · {formatDate(po.orderDate)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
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
    </div>
  );
}
