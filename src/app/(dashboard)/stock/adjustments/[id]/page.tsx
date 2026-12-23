import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { getAdjustment } from "@/modules/inventory/server";
import { transitionAdjustmentAction } from "@/modules/inventory/actions";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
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
import type { AdjustmentLine } from "@/modules/inventory/server";

const lineColumns: Column<AdjustmentLine>[] = [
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
    key: "classification",
    header: "Class",
    cell: (line) => line.classification,
  },
  {
    key: "change",
    header: "Change",
    align: "right",
    cell: (line) => (
      <span
        className={
          line.qtyDelta < 0
            ? "text-danger tabular-nums"
            : "text-success tabular-nums"
        }
      >
        {line.qtyDelta > 0 ? `+${line.qtyDelta}` : line.qtyDelta}
      </span>
    ),
  },
  {
    key: "cost",
    header: "Unit cost",
    align: "right",
    hideOnMobile: true,
    cell: (line) => (line.unitCost === null ? "—" : formatMoney(line.unitCost)),
  },
];

export default async function AdjustmentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.adjust", "inventory.adjust.approve"])) {
    redirect("/dashboard");
  }

  const adjustment = await getAdjustment(id);
  if (!adjustment) notFound();

  const canDecide =
    adjustment.status === "submitted" &&
    can(viewer, "inventory.adjust.approve");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/stock/adjustments" className={backLinkClass}>
          ← Adjustments
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Stock adjustment"
            title={adjustment.adjustmentNo}
            subtitle={adjustment.reason}
            meta={
              <>
                <StatusBadge status={adjustment.status} />
                <span>
                  {adjustment.locationCode} · {adjustment.locationName}
                </span>
                <span>Submitted {formatDateTime(adjustment.submittedAt)}</span>
                <span>by {adjustment.requestedByName}</span>
              </>
            }
          />
        </div>
      </div>

      {adjustment.proofImagePath ? (
        <Panel>
          <PanelHeader
            title="Damage / breakage photo proof"
            description="Attached when this adjustment was submitted."
          />
          <div className="border-border border-t p-4 sm:p-5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/v1/stock/damage-proof?path=${encodeURIComponent(adjustment.proofImagePath)}`}
              alt="Damage proof"
              className="border-border max-h-80 rounded-lg border object-contain"
            />
          </div>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="Lines"
          description="Each line is a signed change at this location."
        />
        <DataTable
          columns={lineColumns}
          rows={adjustment.lines}
          getKey={(line) => line.id}
          caption="Adjustment lines"
          emptyTitle="No lines"
          emptyDescription="This adjustment has no lines."
        />
      </Panel>

      {canDecide ? (
        <Panel>
          <PanelHeader
            title="Decision"
            description="Approving posts the stock change and closes the document. Rejecting leaves stock untouched."
          />
          <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5">
            <form
              action={transitionAdjustmentAction}
              className="flex items-center gap-2"
            >
              <input type="hidden" name="id" value={adjustment.id} />
              <input type="hidden" name="action" value="approve" />
              <button type="submit" className={buttonClass}>
                Approve and post
              </button>
            </form>
            <form
              action={transitionAdjustmentAction}
              className="flex flex-1 items-center gap-2"
            >
              <input type="hidden" name="id" value={adjustment.id} />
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

      {adjustment.status === "rejected" ? (
        <Panel>
          <PanelHeader title="Rejected" />
          <p className="px-4 py-4 text-[13px] sm:px-5">
            {adjustment.rejectedReason ?? "No reason recorded."}
            {adjustment.rejectedAt ? (
              <span className="text-muted-foreground">
                {" "}
                · {formatDateTime(adjustment.rejectedAt)}
              </span>
            ) : null}
          </p>
        </Panel>
      ) : null}
    </div>
  );
}
