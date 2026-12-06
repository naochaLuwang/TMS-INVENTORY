import Link from "next/link";
import { LocationForm } from "../location-form";
import { backLinkClass } from "@/components/shared/form";

export default function NewLocationPage() {
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <Link href="/locations" className={backLinkClass}>
          ← Locations
        </Link>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">
          New location
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Warehouses, branches and operational zones.
        </p>
      </div>

      <section className="bg-surface rounded-md border p-5">
        <LocationForm />
      </section>
    </div>
  );
}
