import Link from "next/link";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { notFound, redirect } from "next/navigation";
import { getTransfer } from "@/modules/transfers/server";
import { formatDate, formatDateTime, formatLabel } from "@/lib/format";
import { PrintButton } from "./print-button";

export default async function TransferChallanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [viewer, transfer] = await Promise.all([getViewer(), getTransfer(id)]);
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    redirect("/dashboard");
  }
  if (!transfer) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
      <div className="no-print flex items-center justify-between">
        <Link
          href={`/transfers/${transfer.id}`}
          className="text-muted-foreground hover:text-foreground text-[12.5px]"
        >
          ← {transfer.transferNo}
        </Link>
        <PrintButton />
      </div>

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-border flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              THE MAKEUP STORE
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] tracking-[0.1em] uppercase">
              Inter-branch transfer challan
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[13px] font-semibold">
              {transfer.transferNo}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] capitalize">
              {formatLabel(transfer.status)}
            </p>
          </div>
        </header>

        <dl className="mt-4 grid grid-cols-2 gap-4 text-[12.5px] sm:grid-cols-4">
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              From
            </dt>
            <dd className="mt-0.5">{transfer.sourceLocationName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              To
            </dt>
            <dd className="mt-0.5">{transfer.destinationLocationName}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Created
            </dt>
            <dd className="mt-0.5">{formatDateTime(transfer.createdAt)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
              Reference
            </dt>
            <dd className="mt-0.5">{transfer.referenceNo ?? "—"}</dd>
          </div>
        </dl>

        <table className="mt-5 w-full border-collapse text-[12.5px]">
          <thead>
            <tr className="border-border border-y">
              <th className="text-muted-foreground bg-surface-muted py-2 pl-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                SKU
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                Product
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 text-left text-[10px] font-medium tracking-[0.08em] uppercase">
                Batch
              </th>
              <th className="text-muted-foreground bg-surface-muted py-2 pr-2 text-right text-[10px] font-medium tracking-[0.08em] uppercase">
                Qty
              </th>
            </tr>
          </thead>
          <tbody>
            {transfer.lines.map((line) => (
              <tr key={line.id} className="border-border border-b">
                <td className="py-2 pl-2 font-mono tabular-nums">{line.sku}</td>
                <td className="py-2">{line.variantName}</td>
                <td className="py-2 tabular-nums">
                  {line.batchNo ?? "—"}
                  {line.expiryDate ? (
                    <span className="text-muted-foreground">
                      {" "}
                      · {formatDate(line.expiryDate)}
                    </span>
                  ) : null}
                </td>
                <td className="py-2 pr-2 text-right tabular-nums">
                  {line.requestedQty}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-border border-t">
              <td className="py-2 pl-2 font-medium" colSpan={3}>
                Total quantity
              </td>
              <td className="py-2 pr-2 text-right font-semibold tabular-nums">
                {transfer.totalQty}
              </td>
            </tr>
          </tfoot>
        </table>

        {transfer.reason ? (
          <p className="text-muted-foreground mt-3 text-[12px]">
            {transfer.reason}
          </p>
        ) : null}

        <div className="mt-12 grid grid-cols-2 gap-8 text-[12px]">
          <div className="border-border border-t pt-2">
            <p className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase">
              Dispatched by
            </p>
            <p className="mt-8" />
          </div>
          <div className="border-border border-t pt-2">
            <p className="text-muted-foreground text-[10px] tracking-[0.08em] uppercase">
              Received by
            </p>
            <p className="mt-8" />
          </div>
        </div>
      </article>
    </div>
  );
}
