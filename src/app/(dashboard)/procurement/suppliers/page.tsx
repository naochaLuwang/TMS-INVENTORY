import Link from "next/link";
import { listSuppliers } from "@/modules/procurement/server";
import { archiveSupplierAction } from "@/modules/procurement/actions";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";

export default async function SuppliersPage() {
  const suppliers = await listSuppliers();

  return (
    <div className="space-y-6">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Suppliers</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              Vendors you purchase from. Suppliers are archived, never deleted
              once referenced.
            </p>
          </div>
          <Link href="/procurement/suppliers/new" className={buttonLinkClass}>
            Add supplier
          </Link>
        </div>
      </div>

      <section className="bg-surface rounded-md border">
        {suppliers.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No suppliers yet. Add the first one.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Contact</th>
                  <th className="px-4 py-2 font-medium">Phone</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {suppliers.map((supplier) => (
                  <tr
                    key={supplier.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      {supplier.code}
                    </td>
                    <td className="px-4 py-2.5">{supplier.name}</td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {supplier.contactName ?? "—"}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5">
                      {supplier.phone ?? "—"}
                    </td>
                    <td className="px-4 py-2.5">
                      {supplier.isActive ? "Active" : "Archived"}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/procurement/suppliers/${supplier.id}/edit`}
                          className={secondaryLinkClass}
                        >
                          Edit
                        </Link>
                        {supplier.isActive ? (
                          <form action={archiveSupplierAction}>
                            <input
                              type="hidden"
                              name="id"
                              value={supplier.id}
                            />
                            <button
                              type="submit"
                              className="border-border hover:bg-surface-muted h-9 rounded-md border px-3 text-sm"
                            >
                              Archive
                            </button>
                          </form>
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
