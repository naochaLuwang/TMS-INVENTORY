import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { getTransfer } from "@/modules/transfers/server";
import { formatDateTime, formatLabel } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PickChecklist } from "./pick-checklist";

export default async function TransferPickListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [viewer, transfer] = await Promise.all([getViewer(), getTransfer(id)]);
  if (
    !canAny(viewer, [
      "inventory.transfer",
      "transfer.request",
      "transfer.approve",
    ])
  ) {
    redirect("/dashboard");
  }
  if (!transfer) notFound();

  const sortedLines = [...transfer.lines].sort(
    (a, b) =>
      a.sku.localeCompare(b.sku) ||
      (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999") ||
      (a.batchNo ?? "").localeCompare(b.batchNo ?? ""),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <style>{`@page { size: A4 portrait; margin: 12mm; }`}</style>
      <div className="no-print flex items-center justify-between">
        <Link href={`/transfers/${transfer.id}`} className={backLinkClass}>
          ← {transfer.transferNo}
        </Link>
      </div>

      <article className="bg-surface shadow-card rounded-lg border p-6 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="border-border mb-4 flex items-start justify-between gap-4 border-b pb-4">
          <div>
            <p className="text-[15px] font-semibold tracking-tight">
              Warehouse pick list
            </p>
            <p className="text-muted-foreground mt-0.5 text-[12px]">
              {transfer.sourceLocationName} → {transfer.destinationLocationName}
            </p>
          </div>
          <div className="text-right">
            <p className="font-mono text-[13px] font-semibold">
              {transfer.transferNo}
            </p>
            <p className="text-muted-foreground mt-0.5 text-[11px] capitalize">
              {formatLabel(transfer.status)} ·{" "}
              {formatDateTime(transfer.createdAt)}
            </p>
          </div>
        </header>

        <PickChecklist lines={sortedLines} />
      </article>
    </div>
  );
}
