import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listCatalogView } from "@/modules/catalog/server";
import { getPurchaseInvoice } from "@/modules/procurement/server";
import { effectiveCatalogPrice } from "@/lib/catalog-view";
import { PageHeader } from "@/components/ui/page-header";
import { backLinkClass } from "@/components/shared/form";
import { LabelsBuilder, type LabelLine } from "./labels-builder";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function CatalogueLabelsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("catalog.read");
  const params = await searchParams;
  const invoiceId = firstParam(params.invoiceId);
  const variantId = firstParam(params.variantId);

  const [catalog, invoice] = await Promise.all([
    listCatalogView(),
    invoiceId && can(viewer, "procurement.read")
      ? getPurchaseInvoice(invoiceId)
      : Promise.resolve(null),
  ]);

  const byVariant = new Map(catalog.map((row) => [row.id, row]));
  let initialLines: LabelLine[] = [];

  if (invoice) {
    initialLines = invoice.lines
      .filter((line) => (line.acceptedQty || line.orderedQty) > 0)
      .map((line) => {
        const cat = byVariant.get(line.variantId);
        return {
          key: line.id,
          variantId: line.variantId,
          sku: line.sku,
          productName: cat?.productName ?? line.variantName,
          barcode: cat?.barcodes[0] || line.sku,
          price: line.sellingPrice ?? (cat ? effectiveCatalogPrice(cat) : null),
          batchNo: line.batchNo ?? "",
          expiryDate: line.expiryDate ?? "",
          qty: Math.min(200, line.acceptedQty || line.orderedQty),
        };
      });
  } else if (variantId) {
    const cat = byVariant.get(variantId);
    if (cat) {
      initialLines = [
        {
          key: cat.id,
          variantId: cat.id,
          sku: cat.sku,
          productName: cat.productName,
          barcode: cat.barcodes[0] || cat.sku,
          price: effectiveCatalogPrice(cat),
          batchNo: "",
          expiryDate: "",
          qty: 1,
        },
      ];
    }
  }

  return (
    <div className="space-y-5">
      <div className="no-print">
        <Link
          href={
            invoice
              ? `/procurement/purchase-invoices/${invoice.id}`
              : variantId
                ? `/catalogue/${variantId}`
                : "/catalogue"
          }
          className={backLinkClass}
        >
          ←{" "}
          {invoice
            ? invoice.grnNo
            : variantId
              ? "Back to product"
              : "Catalogue"}
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Catalogue"
            title="Barcode & price labels"
            subtitle={
              invoice
                ? `Pre-filled from purchase invoice ${invoice.grnNo}.`
                : "Print thermal roll tags or A4 sticker sheets."
            }
          />
        </div>
      </div>

      <LabelsBuilder catalog={catalog} initialLines={initialLines} />
    </div>
  );
}
