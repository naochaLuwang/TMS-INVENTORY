import Link from "next/link";
import { notFound } from "next/navigation";
import { getTransfer } from "@/modules/transfers/server";
import { formatDate, formatDateTime, formatLabel } from "@/lib/format";
import { PrintButton } from "./print-button";

export default async function TransferChallanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const transfer = await getTransfer(id);
  if (!transfer) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="no-print flex items-center justify-between">
        <Link
          href={`/transfers/${transfer.id}`}
          className="text-muted-foreground hover:text-foreground text-sm"
        >
          ← {transfer.transferNo}
        </Link>
        <PrintButton />
      </div>

      <article className="bg-surface rounded-md border p-8 print:border-0 print:p-0">
        <header className="border-border flex items-start justify-between border-b pb-4">
          <div>
            <p className="text-lg font-semibold tracking-tight">
              THE MAKEUP STORE
            </p>
            <p className="text-muted-foreground text-xs">
              Inter-branch transfer challan
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="font-semibold">{transfer.transferNo}</p>
            <p className="text-muted-foreground">
              {formatLabel(transfer.status)}
            </p>
          </div>
        </header>

        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground text-xs">From</dt>
            <dd>{transfer.sourceLocationName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">To</dt>
            <dd>{transfer.destinationLocationName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Created</dt>
            <dd>{formatDateTime(transfer.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Reference</dt>
            <dd>{transfer.referenceNo ?? "—"}</dd>
          </div>
        </dl>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-border text-muted-foreground border-b text-left text-[11px] tracking-wide uppercase">
              <th className="py-2 font-medium">SKU</th>
              <th className="py-2 font-medium">Product</th>
              <th className="py-2 font-medium">Batch</th>
              <th className="py-2 text-right font-medium">Qty</th>
            </tr>
          </thead>
          <tbody>
            {transfer.lines.map((line) => (
              <tr key={line.id} className="border-border border-b">
                <td className="py-2 tabular-nums">{line.sku}</td>
                <td className="py-2">{line.variantName}</td>
                <td className="py-2">
                  {line.batchNo ?? "—"}
                  {line.expiryDate ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatDate(line.expiryDate)}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {line.requestedQty}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <p className="text-muted-foreground mt-4 text-xs">
          Total quantity: {transfer.totalQty}
        </p>

        {transfer.reason ? (
          <p className="mt-3 text-sm">{transfer.reason}</p>
        ) : null}

        <div className="mt-16 grid grid-cols-2 gap-8 text-sm">
          <div className="border-border border-t pt-3">
            <p className="text-muted-foreground text-xs">Dispatched by</p>
            <p className="mt-6" />
          </div>
          <div className="border-border border-t pt-3">
            <p className="text-muted-foreground text-xs">Received by</p>
            <p className="mt-6" />
          </div>
        </div>
      </article>
    </div>
  );
}
