import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { listStorageBins } from "@/modules/inventory/server";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { BinsWorkspace } from "./bins-workspace";

export default async function StockBinsPage() {
  const viewer = await requireCapability("inventory.read");
  const [bins, locations] = await Promise.all([
    listStorageBins(),
    listLocations(),
  ]);
  const branchOptions = locations
    .filter((l) => !l.is_system)
    .map((l) => ({ id: l.id, code: l.code, name: l.name }));

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <style>{`@page { size: A4 portrait; margin: 10mm; }`}</style>
      <div className="no-print">
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Warehouse"
            title="Bins & shelf tags"
            subtitle="Create scannable shelf/rack codes and print QR tags."
          />
        </div>
      </div>

      <BinsWorkspace
        bins={bins}
        locations={branchOptions}
        canEdit={can(viewer, "inventory.adjust")}
      />
    </div>
  );
}
