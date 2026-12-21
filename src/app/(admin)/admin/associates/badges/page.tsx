import Link from "next/link";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminSalesAssociates } from "@/modules/pos/server";
import { backLinkClass } from "@/components/shared/form";
import { BarcodeGraphic } from "@/components/ui/barcode";
import { EmptyState } from "@/components/ui/empty-state";
import { Panel } from "@/components/ui/panel";
import { PrintBadgesButton } from "./print-button";

export default async function AssociateBadgesPage() {
  await requireAdmin();
  const associates = (await listAdminSalesAssociates()).filter(
    (row) => row.isActive && row.badgeCode,
  );

  return (
    <div className="space-y-5">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/admin/associates" className={backLinkClass}>
            ← Sales associates
          </Link>
          <h1 className="mt-2 text-[20px] font-semibold tracking-tight">
            Printable staff badges
          </h1>
          <p className="text-muted-foreground text-[12.5px]">
            Scan any badge at the POS terminal to instantly switch the active
            associate.
          </p>
        </div>
        {associates.length > 0 ? <PrintBadgesButton /> : null}
      </div>

      {associates.length === 0 ? (
        <Panel>
          <EmptyState
            title="No active badges"
            description="Create active sales associates with badge codes to print staff lanyards."
          />
        </Panel>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 print:gap-3">
          {associates.map((assoc) => (
            <div
              key={assoc.id}
              className="border-border bg-surface flex break-inside-avoid flex-col items-center rounded-lg border px-4 py-5 text-center print:shadow-none"
            >
              <p className="text-muted-foreground text-[10px] font-semibold tracking-[0.12em] uppercase">
                THE MAKEUP STORE · {assoc.locationCode}
              </p>
              <p className="mt-1.5 text-[16px] font-semibold">{assoc.name}</p>
              <p className="text-muted-foreground text-[11.5px]">
                {assoc.locationName}
              </p>
              <div className="mt-3 w-full max-w-[210px]">
                <BarcodeGraphic value={assoc.badgeCode!} />
              </div>
              <p className="mt-1 font-mono text-[11px] font-medium">
                {assoc.badgeCode}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
