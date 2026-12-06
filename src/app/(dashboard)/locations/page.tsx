import Link from "next/link";
import { listLocations } from "@/modules/locations/server";
import { buttonLinkClass } from "@/components/shared/form";

export default async function LocationsPage() {
  const locations = await listLocations();

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Locations</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Warehouses, branches and operational zones.
          </p>
        </div>
        <Link href="/locations/new" className={buttonLinkClass}>
          Add location
        </Link>
      </div>

      <section className="bg-surface rounded-md border">
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-sm font-semibold">Your locations</h2>
        </div>
        {locations.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-sm">
            No locations yet. Add the first one.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11px] tracking-wide uppercase">
                  <th className="px-4 py-2 font-medium">Code</th>
                  <th className="px-4 py-2 font-medium">Name</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {locations.map((location) => (
                  <tr
                    key={location.id}
                    className="border-border border-b last:border-0"
                  >
                    <td className="px-4 py-2.5 tabular-nums">
                      {location.code}
                    </td>
                    <td className="px-4 py-2.5">{location.name}</td>
                    <td className="text-muted-foreground px-4 py-2.5 capitalize">
                      {location.type.replaceAll("_", " ")}
                    </td>
                    <td className="px-4 py-2.5">
                      {location.inventory_frozen
                        ? "Frozen"
                        : location.is_active
                          ? "Active"
                          : "Inactive"}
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
