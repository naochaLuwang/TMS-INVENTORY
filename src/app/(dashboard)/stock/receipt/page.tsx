import Link from "next/link";
import { backLinkClass } from "@/components/shared/form";
import { getStockOptions } from "../options";
import { ReceiptForm } from "../stock-forms";

export default async function ReceiveStockPage() {
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before receiving stock."
      : catalog.length === 0
        ? "Create a product before receiving stock."
        : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Receive stock
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Add stock received from a supplier or another source.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        {blocked ? (
          <p className="text-muted-foreground text-sm">{blocked}</p>
        ) : (
          <ReceiptForm locations={locations} catalog={catalog} />
        )}
      </section>
    </div>
  );
}
