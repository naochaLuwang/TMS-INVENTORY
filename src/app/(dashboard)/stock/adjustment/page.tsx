import Link from "next/link";
import { backLinkClass } from "@/components/shared/form";
import { getStockOptions } from "../options";
import { AdjustmentForm } from "../stock-forms";

export default async function AdjustStockPage() {
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before adjusting stock."
      : catalog.length === 0
        ? "Create a product before adjusting stock."
        : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Adjust stock
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Correct a balance with a signed quantity and a reason.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        {blocked ? (
          <p className="text-muted-foreground text-sm">{blocked}</p>
        ) : (
          <AdjustmentForm locations={locations} catalog={catalog} />
        )}
      </section>
    </div>
  );
}
