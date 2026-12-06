import Link from "next/link";
import { backLinkClass } from "@/components/shared/form";
import { CatalogImport } from "../catalog-import";

export default function ImportCataloguePage() {
  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Import catalogue
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Preview, validate and import products and variants from a spreadsheet.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        <CatalogImport />
      </section>
    </div>
  );
}
