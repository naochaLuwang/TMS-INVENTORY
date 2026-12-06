import Link from "next/link";
import { listPurchaseReturns } from "@/modules/procurement/server";
import { postPurchaseReturnAction } from "@/modules/procurement/actions";
import { formatDate, formatLabel } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";

export default async function PurchaseReturnsPage() {
  const returns = await listPurchaseReturns();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Purchase returns
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Returns reference a posted receipt and post a negative stock
              movement when posted.
            </p>
          </div>
          <Link href="/procurement/returns/new" className={buttonLinkClass}>
            New return
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        {returns.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No purchase returns yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Return</th>
                  <th className="px-4 py-2 font-medium">GRN</th>
                  <th className="px-4 py-2 font-medium">Supplier</th>
                  <th className="px-4 py-2 font-medium">Reason</th>
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {returns.map((row) => (
                  <tr
                    key={row.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">{row.returnNo}</td>
                    <td className="px-4 py-2.5 tabular-nums">{row.grnNo}</td>
                    <td className="px-4 py-2.5">{row.supplierName}</td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {row.reason}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDate(row.returnDate)}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(row.status)}
                    </td>
                    <td className="px-4 py-2.5">
                      {row.status === "draft" ? (
                        <form action={postPurchaseReturnAction}>
                          <input type="hidden" name="id" value={row.id} />
                          <button
                            type="submit"
                            className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-[13px]"
                          >
                            Post return
                          </button>
                        </form>
                      ) : null}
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
