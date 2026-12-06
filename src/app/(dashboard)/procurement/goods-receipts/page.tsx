import Link from "next/link";
import { listGoodsReceipts } from "@/modules/procurement/server";
import { formatDate, formatLabel } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";

export default async function GoodsReceiptsPage() {
  const receipts = await listGoodsReceipts();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Goods receipts
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Draft receipts do not move stock. Posting a receipt increases stock
          and updates the purchase order.
        </p>
      </div>

      <section className="bg-surface rounded-md border">
        {receipts.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No goods receipts yet. Open a purchase order and choose “Receive
            goods”.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">GRN</th>
                  <th className="px-4 py-2 font-medium">PO</th>
                  <th className="px-4 py-2 font-medium">Supplier</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Receipt date</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((receipt) => (
                  <tr
                    key={receipt.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      <Link
                        href={`/procurement/goods-receipts/${receipt.id}`}
                        className="hover:underline"
                      >
                        {receipt.grnNo}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 tabular-nums">{receipt.poNo}</td>
                    <td className="px-4 py-2.5">{receipt.supplierName}</td>
                    <td className="px-4 py-2.5">{receipt.locationName}</td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDate(receipt.receiptDate)}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(receipt.status)}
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
