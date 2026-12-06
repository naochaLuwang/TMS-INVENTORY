import Link from "next/link";
import { listTransfers } from "@/modules/transfers/server";
import { listTransfers as listSingleStepTransfers } from "@/modules/inventory/server";
import { formatDateTime, formatLabel } from "@/lib/format";
import { buttonLinkClass } from "@/components/shared/form";

export default async function TransfersPage() {
  const [transfers, singleStep] = await Promise.all([
    listTransfers(),
    listSingleStepTransfers(),
  ]);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Transfers</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Reserve, dispatch and receive stock between locations. In-transit
            stock is tracked until the destination receives it.
          </p>
        </div>
        <Link href="/transfers/new" className={buttonLinkClass}>
          New transfer
        </Link>
      </div>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Transfer documents</h2>
        </div>
        {transfers.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No transfer documents yet. Create the first one.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Transfer</th>
                  <th className="px-4 py-2 font-medium">Created</th>
                  <th className="px-4 py-2 font-medium">From</th>
                  <th className="px-4 py-2 font-medium">To</th>
                  <th className="px-4 py-2 text-right font-medium">Lines</th>
                  <th className="px-4 py-2 text-right font-medium">Units</th>
                  <th className="px-4 py-2 font-medium">Reference</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((transfer) => (
                  <tr
                    key={transfer.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 font-medium">
                      <Link
                        href={`/transfers/${transfer.id}`}
                        className="hover:underline"
                      >
                        {transfer.transferNo}
                      </Link>
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5 whitespace-nowrap">
                      {formatDateTime(transfer.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      {transfer.sourceLocationName}
                    </td>
                    <td className="px-4 py-2.5">
                      {transfer.destinationLocationName}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {transfer.lineCount}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {transfer.totalQty}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {transfer.referenceNo ?? "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {formatLabel(transfer.status)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {singleStep.length > 0 ? (
        <section className="bg-surface rounded-md border">
          <div className="border-border border-b px-4 py-3">
            <h2 className="text-sm font-semibold">Single-step transfers</h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Posted with the earlier one-step transfer and already moved in
              full. They have no draft, dispatch or receipt stage, and cannot be
              received or cancelled here.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Posted</th>
                  <th className="px-4 py-2 font-medium">From</th>
                  <th className="px-4 py-2 font-medium">To</th>
                  <th className="px-4 py-2 text-right font-medium">Lines</th>
                  <th className="px-4 py-2 text-right font-medium">Units</th>
                  <th className="px-4 py-2 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody>
                {singleStep.map((transfer) => (
                  <tr
                    key={transfer.movementGroupId}
                    className="border-border border-b last:border-0"
                  >
                    <td className="text-muted-foreground px-4 py-2.5 whitespace-nowrap">
                      {formatDateTime(transfer.createdAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      {transfer.sourceLocationName}
                    </td>
                    <td className="px-4 py-2.5">
                      {transfer.destinationLocationName}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {transfer.lineCount}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {transfer.totalQty}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {transfer.referenceNo ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
