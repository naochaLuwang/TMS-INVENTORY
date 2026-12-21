import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { getConversion } from "@/modules/inventory/server";
import { transitionConversionAction } from "@/modules/inventory/actions";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  backLinkClass,
  buttonClass,
  dangerButtonClass,
  inputClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import type { ConversionLine } from "@/modules/inventory/server";

const lineColumns: Column<ConversionLine>[] = [
  {
    key: "sku",
    header: "SKU",
    primary: true,
    cell: (line) => <span className="font-mono text-[12.5px]">{line.sku}</span>,
  },
  {
    key: "product",
    header: "Product",
    cell: (line) => line.variantName,
  },
  {
    key: "batch",
    header: "Batch",
    cell: (line) => (
      <>
        <span className="tabular-nums">{line.batchNo ?? "—"}</span>
        {line.expiryDate ? (
          <span className="text-muted-foreground">
            {" "}
            · {formatDate(line.expiryDate)}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: "from",
    header: "From",
    cell: (line) => line.fromClassification,
  },
  {
    key: "to",
    header: "To",
    cell: (line) => line.toClassification,
  },
  {
    key: "qty",
    header: "Qty",
    align: "right",
    cell: (line) => <span className="tabular-nums">{line.qty}</span>,
  },
];

export default async function ConversionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.convert", "inventory.convert.approve"])) {
    redirect("/dashboard");
  }

  const conversion = await getConversion(id);
  if (!conversion) notFound();

  const canDecide =
    conversion.status === "submitted" &&
    can(viewer, "inventory.convert.approve");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/stock/conversions" className={backLinkClass}>
          ← Conversions
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Stock conversion"
            title={conversion.conversionNo}
            subtitle={conversion.reason}
            meta={
              <>
                <StatusBadge status={conversion.status} />
                <span>
                  {conversion.locationCode} · {conversion.locationName}
                </span>
                <span>Submitted {formatDateTime(conversion.submittedAt)}</span>
                <span>by {conversion.requestedByName}</span>
              </>
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Lines"
          description="Each line moves units from sellable to the target classification at this location."
        />
        <DataTable
          columns={lineColumns}
          rows={conversion.lines}
          getKey={(line) => line.id}
          caption="Conversion lines"
          emptyTitle="No lines"
          emptyDescription="This conversion has no lines."
        />
      </Panel>

      {canDecide ? (
        <Panel>
          <PanelHeader
            title="Decision"
            description="Approving posts the conversion and closes the document. Rejecting leaves stock untouched."
          />
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <form
              action={transitionConversionAction}
              className="flex items-center gap-2"
            >
              <input type="hidden" name="id" value={conversion.id} />
              <input type="hidden" name="action" value="approve" />
              <button type="submit" className={buttonClass}>
                Approve and post
              </button>
            </form>
            <form
              action={transitionConversionAction}
              className="flex flex-1 items-center gap-2"
            >
              <input type="hidden" name="id" value={conversion.id} />
              <input type="hidden" name="action" value="reject" />
              <input
                name="reason"
                required
                minLength={3}
                maxLength={300}
                placeholder="Rejection reason"
                className={`${inputClass} sm:max-w-xs`}
              />
              <button type="submit" className={dangerButtonClass}>
                Reject
              </button>
            </form>
          </div>
        </Panel>
      ) : null}

      {conversion.status === "rejected" ? (
        <Panel>
          <PanelHeader title="Rejected" />
          <p className="px-4 py-4 text-[13px] sm:px-5">
            {conversion.rejectedReason ?? "No reason recorded."}
            {conversion.rejectedAt ? (
              <span className="text-muted-foreground">
                {" "}
                · {formatDateTime(conversion.rejectedAt)}
              </span>
            ) : null}
          </p>
        </Panel>
      ) : null}
    </div>
  );
}
