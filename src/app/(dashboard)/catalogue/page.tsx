import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listCatalog } from "@/modules/catalog/server";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { DataTable, type Column } from "@/components/ui/data-table";
import { buttonLinkClass, secondaryLinkClass } from "@/components/shared/form";

type CatalogRow = Awaited<ReturnType<typeof listCatalog>>[number];

const columns: Column<CatalogRow>[] = [
  {
    key: "sku",
    header: "SKU",
    primary: true,
    cell: (row) => (
      <Link
        href={`/catalogue/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.sku}
      </Link>
    ),
  },
  {
    key: "product",
    header: "Product",
    cell: (row) => (
      <div className="min-w-0">
        <p className="truncate font-medium">
          <Link href={`/catalogue/${row.id}`} className="hover:underline">
            {row.name}
          </Link>
        </p>
        {row.name !== row.productName ? (
          <p className="text-muted-foreground truncate text-[11.5px]">
            {row.productName}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "shade",
    header: "Shade / size",
    cell: (row) => (
      <span className="text-muted-foreground">
        {[row.shade, row.size].filter(Boolean).join(" · ") || "—"}
      </span>
    ),
  },
  {
    key: "barcodes",
    header: "Barcodes",
    cell: (row) => (
      <span className="font-mono text-[12px]">
        {row.barcodes.join(", ") || "—"}
      </span>
    ),
  },
  {
    key: "batches",
    header: "Batches",
    hideOnMobile: true,
    cell: (row) =>
      row.batches.length > 0 ? (
        <span className="text-muted-foreground">
          {row.batches
            .map(
              (batch) =>
                `${batch.batchNo ?? "batch"}${
                  batch.expiryDate ? ` · ${formatDate(batch.expiryDate)}` : ""
                }`,
            )
            .join(", ")}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "tracking",
    header: "Tracking",
    cell: (row) => {
      const tracking = [
        row.trackBatches ? "Batches" : null,
        row.trackExpiry ? "Expiry" : null,
      ].filter(Boolean);
      return tracking.length > 0 ? (
        <span className="text-muted-foreground">{tracking.join(" · ")}</span>
      ) : (
        <span className="text-muted-foreground">None</span>
      );
    },
  },
];

export default async function CataloguePage() {
  const viewer = await requireCapability("catalog.read");
  const items = await listCatalog();

  return (
    <div className="space-y-6 sm:space-y-7">
      <PageHeader
        eyebrow="Catalogue"
        title="Products"
        subtitle="Every SKU is a product with its own barcode, batches and movement history."
        actions={
          can(viewer, "catalog.write") ? (
            <>
              <Link href="/catalogue/import" className={secondaryLinkClass}>
                Import
              </Link>
              <Link href="/catalogue/new" className={buttonLinkClass}>
                Add product
              </Link>
            </>
          ) : null
        }
      />

      <Panel>
        <PanelHeader
          title="All products"
          description={`${items.length} SKU${items.length === 1 ? "" : "s"} in the catalogue.`}
        />
        <DataTable
          columns={columns}
          rows={items}
          getKey={(row) => row.id}
          caption="Product catalogue"
          emptyTitle="No products yet"
          emptyDescription="Add a product with its first batch, or import a CSV/XLSX file."
          emptyAction={
            can(viewer, "catalog.write") ? (
              <Link href="/catalogue/new" className={buttonLinkClass}>
                Add product
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
