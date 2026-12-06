import Link from "next/link";
import { notFound } from "next/navigation";
import { getGoodsReceipt } from "@/modules/procurement/server";
import { postGoodsReceiptAction } from "@/modules/procurement/actions";
import { formatDate, formatLabel, formatMoney } from "@/lib/format";
import { backLinkClass, buttonClass } from "@/components/shared/form";

export default async function GoodsReceiptDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const receipt = await getGoodsReceipt(id);
  if (!receipt) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement/goods-receipts" className={backLinkClass}>
          ← Goods receipts
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              {receipt.grnNo}
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {receipt.supplierName} · {receipt.locationName} ·{" "}
              {formatLabel(receipt.status)} · PO {receipt.poNo}
            </p>
          </div>
          {receipt.status === "draft" ? (
            <form action={postGoodsReceiptAction}>
              <input type="hidden" name="id" value={receipt.id} />
              <button type="submit" className={buttonClass}>
                Post receipt
              </button>
            </form>
          ) : null}
        </div>
      </div>

      <section className="bg-surface rounded-md border p-4">
        <div className="grid gap-3 text-sm sm:grid-cols-4">
          <div>
            <p className="text-muted-foreground text-xs">Receipt date</p>
            <p>{formatDate(receipt.receiptDate)}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Invoice</p>
            <p>{receipt.supplierInvoiceNo ?? "—"}</p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Landed charges</p>
            <p className="tabular-nums">
              {formatMoney(
                receipt.freightCost + receipt.dutyCost + receipt.otherCharges,
              )}
            </p>
          </div>
          <div>
            <p className="text-muted-foreground text-xs">Posted</p>
            <p>{receipt.postedAt ? formatDate(receipt.postedAt) : "Not yet"}</p>
          </div>
        </div>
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
                <th className="px-4 py-2 text-right font-medium">Received</th>
                <th className="px-4 py-2 text-right font-medium">Accepted</th>
                <th className="px-4 py-2 text-right font-medium">Damaged</th>
                <th className="px-4 py-2 text-right font-medium">Rejected</th>
                <th className="px-4 py-2 text-right font-medium">Unit cost</th>
              </tr>
            </thead>
            <tbody>
              {receipt.lines.map((line) => (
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

      {receipt.status === "posted" ? (
        <section className="bg-surface rounded-md border p-4">
          <p className="text-sm">
            Receipt posted. Accepted units are now in stock at{" "}
            {receipt.locationName}. To return goods, start a purchase return for
            reference {receipt.grnNo}.
          </p>
          <Link
            href={`/procurement/returns/new?grnId=${receipt.id}`}
            className="border-border bg-surface hover:bg-surface-muted mt-3 inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium"
          >
            Start purchase return
          </Link>
        </section>
      ) : null}
    </div>
  );
}
