import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listSuppliers } from "@/modules/procurement/server";
import { archiveSupplierAction } from "@/modules/procurement/actions";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryButtonSmClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";

type SupplierRow = Awaited<ReturnType<typeof listSuppliers>>[number];

const columns: Column<SupplierRow>[] = [
  {
    key: "code",
    header: "Code",
    primary: true,
    cell: (row) => (
      <span className="font-mono text-[12.5px] font-medium">{row.code}</span>
    ),
  },
  {
    key: "name",
    header: "Name",
    cell: (row) => (
      <Link
        href={`/procurement/suppliers/${row.id}`}
        className="font-medium hover:underline"
      >
        {row.name}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => (
      <StatusBadge status={row.isActive ? "active" : "archived"} />
    ),
  },
  {
    key: "contact",
    header: "Contact",
    cell: (row) => (
      <span className="text-muted-foreground">{row.contactName ?? "—"}</span>
    ),
  },
  {
    key: "phone",
    header: "Phone",
    cell: (row) => (
      <span className="text-muted-foreground tabular-nums">
        {row.phone ?? "—"}
      </span>
    ),
  },
  {
    key: "actions",
    header: "",
    cell: (row) => (
      <div className="flex items-center justify-end gap-1.5">
        <Link
          href={`/procurement/suppliers/${row.id}/edit`}
          className={`${secondaryLinkClass} h-8 px-2.5 text-[12px]`}
        >
          Edit
        </Link>
        {row.isActive ? (
          <form action={archiveSupplierAction}>
            <input type="hidden" name="id" value={row.id} />
            <button type="submit" className={secondaryButtonSmClass}>
              Archive
            </button>
          </form>
        ) : null}
      </div>
    ),
  },
];

export default async function SuppliersPage() {
  const viewer = await requireCapability("procurement.read");
  const suppliers = await listSuppliers();
  const visibleColumns = can(viewer, "procurement.write")
    ? columns
    : columns.filter((column) => column.key !== "actions");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/procurement" className={backLinkClass}>
          ← Procurement
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Procurement"
            title="Suppliers"
            subtitle="Vendors you purchase from. Suppliers are archived, never deleted once referenced."
            actions={
              can(viewer, "procurement.write") ? (
                <Link
                  href="/procurement/suppliers/new"
                  className={buttonLinkClass}
                >
                  Add supplier
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="All suppliers"
          description={`${suppliers.filter((supplier) => supplier.isActive).length} active of ${suppliers.length}.`}
        />
        <DataTable
          columns={visibleColumns}
          rows={suppliers}
          getKey={(row) => row.id}
          caption="Suppliers"
          emptyTitle="No suppliers yet"
          emptyDescription="Add a supplier before raising a purchase order against them."
          emptyAction={
            can(viewer, "procurement.write") ? (
              <Link
                href="/procurement/suppliers/new"
                className={buttonLinkClass}
              >
                Add supplier
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
