import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import { getPurchaseOrder } from "@/modules/procurement/server";
import { transitionPurchaseOrderAction } from "@/modules/procurement/actions";
import { formatDate, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  inputClass,
  secondaryButtonClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { PrintButton } from "./print-button";

type OrderLine = NonNullable<
  Awaited<ReturnType<typeof getPurchaseOrder>>
>["lines"][number];

const lineColumns: Column<OrderLine>[] = [
  {
    key: "sku",
    header: "SKU",
    primary: true,
    cell: (line) => <span className="font-mono text-[12.5px]">{line.sku}</span>,
  },
  {
    key: "product",
    header: "Product",
    cell: (line) => line.variantName,
  },
  {
    key: "ordered",
    header: "Ordered",
    align: "right",
    cell: (line) => line.orderedQty,
  },
  {
    key: "received",
    header: "Received",
    align: "right",
    cell: (line) => line.receivedQty,
  },
  {
    key: "accepted",
    header: "Accepted",
    align: "right",
    cell: (line) => line.acceptedQty,
  },
  {
    key: "damaged",
    header: "Damaged",
    align: "right",
    cell: (line) => (
      <span className={line.damagedQty > 0 ? "text-warning" : ""}>
        {line.damagedQty}
      </span>
    ),
  },
  {
    key: "rejected",
    header: "Rejected",
    align: "right",
    hideOnMobile: true,
    cell: (line) => line.rejectedQty,
  },
  {
    key: "cost",
    header: "Unit cost",
    align: "right",
    cell: (line) => formatMoney(line.unitCost),
  },
];

export default async function PurchaseOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("procurement.read");
  const { id } = await params;
  const order = await getPurchaseOrder(id);
  if (!order) notFound();

  const canReceive =
    can(viewer, "procurement.receive") &&
    ["approved", "ordered", "partially_received"].includes(order.status);
  const canWrite = can(viewer, "procurement.write");
  const canApprove = can(viewer, "procurement.approve");
  const canCancel =
    canWrite &&
    ["draft", "submitted", "approved", "ordered"].includes(order.status);

  return (
    <div className="space-y-5">
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
      <div className="no-print flex items-center justify-between gap-3">
        <Link href="/procurement/purchase-orders" className={backLinkClass}>
          ← Purchase orders
        </Link>
        <PrintButton />
      </div>
      <div>
        <div className="mt-2">
          <PageHeader
            eyebrow="Purchase order"
            title={order.poNo}
            meta={
              <>
                <StatusBadge status={order.status} />
                <span>{order.supplierName}</span>
                <span>{order.locationName}</span>
                <span className="tabular-nums">
                  {formatMoney(order.totalValue)}
                </span>
              </>
            }
            actions={
              canReceive ? (
                <Link
                  href={`/procurement/purchase-orders/${order.id}/receive`}
                  className={buttonClass}
                >
                  Receive goods
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 text-[13px] sm:grid-cols-4 sm:px-5">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Order date
            </dt>
            <dd className="mt-1">{formatDate(order.orderDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Expected
            </dt>
            <dd className="mt-1">{formatDate(order.expectedDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Value
            </dt>
            <dd className="mt-1 tabular-nums">
              {formatMoney(order.totalValue)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Lines
            </dt>
            <dd className="mt-1 tabular-nums">{order.lines.length}</dd>
          </div>
        </dl>
        {order.terms || order.notes ? (
          <p className="border-border text-muted-foreground border-t px-4 py-3 text-[12.5px] sm:px-5">
            {[order.terms, order.notes].filter(Boolean).join(" · ")}
          </p>
        ) : null}
      </Panel>

      <Panel>
        <PanelHeader
          title="Lines"
          description="A purchase order never moves stock. Received and accepted quantities come from posted goods receipts."
        />
        <DataTable
          columns={lineColumns}
          rows={order.lines}
          getKey={(line) => line.id}
          caption="Purchase order lines"
          emptyTitle="No lines on this purchase order"
        />
      </Panel>

      {canWrite || canApprove ? (
        <Panel>
          <PanelHeader title="Actions" />
          <div className="flex flex-col gap-2 px-4 py-4 sm:flex-row sm:flex-wrap sm:items-center sm:px-5">
            {order.status === "draft" && canWrite ? (
              <TransitionButton id={order.id} action="submit" label="Submit" />
            ) : null}
            {order.status === "submitted" && canApprove ? (
              <TransitionButton
                id={order.id}
                action="approve"
                label="Approve"
              />
            ) : null}
            {order.status === "approved" && canWrite ? (
              <TransitionButton
                id={order.id}
                action="order"
                label="Mark ordered"
              />
            ) : null}
            {["received", "partially_received"].includes(order.status) &&
            canWrite ? (
              <TransitionButton id={order.id} action="close" label="Close" />
            ) : null}
            {canCancel ? (
              <form
                action={transitionPurchaseOrderAction}
                className="flex w-full items-center gap-1.5 sm:w-auto"
              >
                <input type="hidden" name="id" value={order.id} />
                <input type="hidden" name="action" value="cancel" />
                <input
                  name="reason"
                  placeholder="Cancellation reason"
                  maxLength={300}
                  aria-label="Cancellation reason"
                  className={`${inputClass} h-9 w-full sm:w-48`}
                />
                <button type="submit" className={secondaryButtonClass}>
                  Cancel
                </button>
              </form>
            ) : null}
          </div>
        </Panel>
      ) : null}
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
      <button type="submit" className={buttonClass}>
        {label}
      </button>
    </form>
  );
}
