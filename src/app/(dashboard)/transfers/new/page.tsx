import Link from "next/link";
import { backLinkClass } from "@/components/shared/form";
import { getStockOptions } from "../../stock/options";
import { TransferForm } from "../transfer-form";

export default async function NewTransferPage() {
  const { locations, catalog } = await getStockOptions();
  const blocked =
    locations.length < 2
      ? "You need access to at least two locations to transfer stock."
      : catalog.length === 0
        ? "Create a product before transferring stock."
        : null;

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <Link href="/transfers" className={backLinkClass}>
          ← Transfers
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New transfer
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Create a draft, reserve it, then dispatch and receive. Stock is only
          moved on dispatch and receipt.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        {blocked ? (
          <p className="text-muted-foreground text-sm">{blocked}</p>
        ) : (
          <TransferForm locations={locations} catalog={catalog} />
        )}
      </section>
    </div>
  );
}
