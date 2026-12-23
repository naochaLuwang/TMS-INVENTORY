import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { canAny, getViewer } from "@/lib/auth/viewer";
import { getTransfer } from "@/modules/transfers/server";
import { CartonLabelsClient } from "./carton-labels-client";

export default async function TransferCartonLabelsPage({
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

  const totalUnits = transfer.lines.reduce(
    (sum, line) => sum + Number(line.requestedQty ?? 0),
    0,
  );

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <style>{`@page { size: A4 portrait; margin: 10mm; }`}</style>
      <div className="no-print flex items-center justify-between">
        <Link
          href={`/transfers/${transfer.id}`}
          className="text-muted-foreground hover:text-foreground text-[12.5px]"
        >
          ← {transfer.transferNo}
        </Link>
      </div>

      <CartonLabelsClient
        transferNo={transfer.transferNo}
        fromCode={transfer.sourceLocationName}
        fromName={transfer.sourceLocationName}
        toCode={transfer.destinationLocationName}
        toName={transfer.destinationLocationName}
        skuCount={transfer.lines.length}
        totalUnits={totalUnits}
      />
    </div>
  );
}
