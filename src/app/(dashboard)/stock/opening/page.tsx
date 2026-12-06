import Link from "next/link";
import { backLinkClass } from "@/components/shared/form";
import { getStockOptions } from "../options";
import { OpeningForm } from "../stock-forms";

export default async function OpeningStockPage() {
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length === 0
      ? "Create a location before posting stock."
      : catalog.length === 0
        ? "Create a product before posting stock."
        : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          Opening stock
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Record the first counted quantity for a variant at a location.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        {blocked ? (
          <p className="text-muted-foreground text-sm">{blocked}</p>
        ) : (
          <OpeningForm locations={locations} catalog={catalog} />
        )}
      </section>
    </div>
  );
}
