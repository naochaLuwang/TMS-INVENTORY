import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { notFound } from "next/navigation";
import { getGoodsReceipt } from "@/modules/procurement/server";
import { postGoodsReceiptAction } from "@/modules/procurement/actions";
import { formatDate, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type ReceiptLine = NonNullable<
  Awaited<ReturnType<typeof getGoodsReceipt>>
>["lines"][number];

const lineColumns: Column<ReceiptLine>[] = [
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
    key: "received",
    header: "Received",
    align: "right",
    cell: (line) => line.orderedQty,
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

export default async function GoodsReceiptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("procurement.read");
  const { id } = await params;
  const receipt = await getGoodsReceipt(id);
  if (!receipt || receipt.source !== "po_receipt") notFound();

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement/goods-receipts" className={backLinkClass}>
          ← Goods receipts
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={`Goods receipt · PO ${receipt.poNo}`}
            title={receipt.grnNo}
            meta={
              <>
                <StatusBadge status={receipt.status} />
                <span>{receipt.supplierName}</span>
                <span>{receipt.locationName}</span>
              </>
            }
            actions={
              receipt.status === "draft" &&
              can(viewer, "procurement.receive") ? (
                <form action={postGoodsReceiptAction}>
                  <input type="hidden" name="id" value={receipt.id} />
                  <button type="submit" className={buttonClass}>
                    Post receipt
                  </button>
                </form>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 text-[13px] sm:grid-cols-4 sm:px-5">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Receipt date
            </dt>
            <dd className="mt-1">{formatDate(receipt.receiptDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Invoice
            </dt>
            <dd className="mt-1">{receipt.supplierInvoiceNo ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Landed charges
            </dt>
            <dd className="mt-1 tabular-nums">
              {formatMoney(
                receipt.freightCost + receipt.dutyCost + receipt.otherCharges,
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Posted
            </dt>
            <dd className="mt-1">
              {receipt.postedAt ? formatDate(receipt.postedAt) : "Not yet"}
            </dd>
          </div>
        </dl>
      </Panel>

      <Panel>
        <PanelHeader
          title="Lines"
          description="Accepted units become sellable stock; damaged units are stored as damaged; rejected units are not received."
        />
        <DataTable
          columns={lineColumns}
          rows={receipt.lines}
          getKey={(line) => line.id}
          caption="Goods receipt lines"
          emptyTitle="No lines on this receipt"
        />
      </Panel>

      {receipt.status === "posted" && can(viewer, "procurement.return") ? (
        <Panel>
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-[12.5px]">
              Receipt posted. Accepted units are now in stock at{" "}
              {receipt.locationName}. To return goods, start a purchase return
              for reference {receipt.grnNo}.
            </p>
            <Link
              href={`/procurement/returns/new?grnId=${receipt.id}`}
              className={secondaryLinkClass}
            >
              Start purchase return
            </Link>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
