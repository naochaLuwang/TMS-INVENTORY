import Link from "next/link";
import { listRequisitions } from "@/modules/procurement/server";
import { transitionRequisitionAction } from "@/modules/procurement/actions";
import { formatDateTime, formatLabel } from "@/lib/format";
import {
  backLinkClass,
  buttonLinkClass,
  inputClass,
} from "@/components/shared/form";

export default async function RequisitionsPage() {
  const requisitions = await listRequisitions();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Requisitions
            </h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Draft → submitted → approved / rejected → converted to a purchase
              order.
            </p>
          </div>
          <Link
            href="/procurement/requisitions/new"
            className={buttonLinkClass}
          >
            New requisition
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        {requisitions.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No requisitions yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">No.</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Supplier</th>
                  <th className="px-4 py-2 text-right font-medium">Lines</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Requested</th>
                  <th className="px-4 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {requisitions.map((requisition) => (
                  <tr
                    key={requisition.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      {requisition.requisitionNo}
                    </td>
                    <td className="px-4 py-2.5">{requisition.locationName}</td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {requisition.supplierName ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">
                      {requisition.lineCount}
                    </td>
                    <td className="px-4 py-2.5 capitalize">
                      {formatLabel(requisition.status)}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {formatDateTime(requisition.requestedAt)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {requisition.status === "draft" ? (
                          <form action={transitionRequisitionAction}>
                            <input
                              type="hidden"
                              name="id"
                              value={requisition.id}
                            />
                            <input type="hidden" name="action" value="submit" />
                            <button
                              type="submit"
                              className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-[13px]"
                            >
                              Submit
                            </button>
                          </form>
                        ) : null}
                        {requisition.status === "submitted" ? (
                          <>
                            <form action={transitionRequisitionAction}>
                              <input
                                type="hidden"
                                name="id"
                                value={requisition.id}
                              />
                              <input
                                type="hidden"
                                name="action"
                                value="approve"
                              />
                              <button
                                type="submit"
                                className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-[13px]"
                              >
                                Approve
                              </button>
                            </form>
                            <form
                              action={transitionRequisitionAction}
                              className="flex items-center gap-1"
                            >
                              <input
                                type="hidden"
                                name="id"
                                value={requisition.id}
                              />
                              <input
                                type="hidden"
                                name="action"
                                value="reject"
                              />
                              <input
                                name="reason"
                                placeholder="Reason"
                                maxLength={300}
                                className={`${inputClass} h-8 w-32`}
                              />
                              <button
                                type="submit"
                                className="border-border hover:bg-surface-muted h-8 rounded-md border px-3 text-[13px]"
                              >
                                Reject
                              </button>
                            </form>
                          </>
                        ) : null}
                      </div>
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
