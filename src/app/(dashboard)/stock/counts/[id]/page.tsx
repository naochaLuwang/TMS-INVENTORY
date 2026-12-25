import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import { getCount, type CountItem } from "@/modules/inventory/server";
import {
  approveCountAction,
  cancelCountAction,
  saveCountAction,
  submitCountAction,
} from "@/modules/inventory/actions";
import { formatDateTime } from "@/lib/format";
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

function varianceClass(variance: number) {
  if (variance < 0) return "text-danger tabular-nums";
  if (variance > 0) return "text-success tabular-nums";
  return "text-muted-foreground tabular-nums";
}

function varianceLabel(variance: number) {
  return variance > 0 ? `+${variance}` : String(variance);
}

function columns(
  editable: boolean,
  hideExpected: boolean,
): Column<CountItem>[] {
  return [
    {
      key: "sku",
      header: "SKU",
      primary: true,
      cell: (item) => (
        <span className="font-mono text-[12.5px]">{item.sku}</span>
      ),
    },
    {
      key: "product",
      header: "Product",
      cell: (item) => item.variantName,
    },
    {
      key: "batch",
      header: "Batch",
      cell: (item) => (
        <span className="tabular-nums">{item.batchNo ?? "—"}</span>
      ),
    },
    {
      key: "classification",
      header: "Class",
      hideOnMobile: true,
      cell: (item) => item.classification,
    },
    ...(!hideExpected
      ? [
          {
            key: "expected",
            header: "Expected",
            align: "right" as const,
            cell: (item: CountItem) => (
              <span className="tabular-nums">{item.expectedQty}</span>
            ),
          },
        ]
      : []),
    {
      key: "counted",
      header: "Counted",
      align: "right",
      cell: (item) =>
        editable ? (
          <input
            type="number"
            name={`counted_${item.id}`}
            min={0}
            step={1}
            required
            inputMode="numeric"
            defaultValue={item.countedQty ?? ""}
            aria-label={`Counted quantity for ${item.sku}`}
            className={`${inputClass} h-8 w-20 text-right`}
          />
        ) : (
          <span className="tabular-nums">{item.countedQty ?? "—"}</span>
        ),
    },
    ...(!hideExpected
      ? [
          {
            key: "variance",
            header: "Variance",
            align: "right" as const,
            cell: (item: CountItem) => {
              if (item.countedQty === null) return "—";
              const variance = item.countedQty - item.expectedQty;
              return (
                <span className={varianceClass(variance)}>
                  {varianceLabel(variance)}
                </span>
              );
            },
          },
        ]
      : []),
  ];
}

export default async function CountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.count", "inventory.count.approve"])) {
    redirect("/dashboard");
  }

  const count = await getCount(id);
  if (!count) notFound();

  const editable =
    count.status === "counting" && can(viewer, "inventory.count");
  const hideExpected = count.isBlind && count.status === "counting";
  const canApprove =
    count.status === "submitted" && can(viewer, "inventory.count.approve");

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/stock/counts" className={backLinkClass}>
          ← Stock counts
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Stock count"
            title={count.countNo}
            subtitle={count.notes ?? undefined}
            meta={
              <>
                <StatusBadge status={count.status} />
                {count.isBlind ? (
                  <span className="bg-muted text-muted-foreground rounded px-1.5 py-0.5 text-[11px] font-medium">
                    Blind count
                  </span>
                ) : null}
                {count.sectionLabel ? (
                  <span className="bg-muted text-foreground rounded px-1.5 py-0.5 text-[11px] font-medium">
                    Section: {count.sectionLabel}
                  </span>
                ) : null}
                {count.brandFilter ? (
                  <span className="bg-muted text-foreground rounded px-1.5 py-0.5 text-[11px] font-medium">
                    Brand: {count.brandFilter}
                  </span>
                ) : null}
                {count.assignedToName ? (
                  <span className="text-foreground font-medium">
                    Assigned to {count.assignedToName}
                  </span>
                ) : null}
                <span>
                  {count.locationCode} · {count.locationName}
                </span>
                <span>Started {formatDateTime(count.startedAt)}</span>
                <span>by {count.startedByName}</span>
              </>
            }
          />
        </div>
      </div>

      {count.status === "approved" && count.adjustmentId ? (
        <Panel>
          <PanelHeader title="Variance posted" />
          <p className="px-4 py-4 text-[13px] sm:px-5">
            The count variance was applied as an approved adjustment.{" "}
            <Link
              href={`/stock/adjustments/${count.adjustmentId}`}
              className="font-medium hover:underline"
            >
              View adjustment
            </Link>
          </p>
        </Panel>
      ) : null}

      {count.status === "cancelled" ? (
        <Panel>
          <PanelHeader title="Cancelled" />
          <p className="px-4 py-4 text-[13px] sm:px-5">
            {count.cancelledReason ?? "No reason recorded."}
          </p>
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="Lines"
          description={
            editable
              ? "Enter the quantity actually counted for every line, then save."
              : "Expected was the balance when the count started; approval recomputes variance against the current balance."
          }
        />
        {editable ? (
          <form action={saveCountAction} className="space-y-3 pb-4">
            <input type="hidden" name="id" value={count.id} />
            <DataTable
              columns={columns(true, hideExpected)}
              rows={count.items}
              getKey={(item) => item.id}
              caption="Count lines"
              emptyTitle="No lines"
              emptyDescription="There were no stock balances at this location."
            />
            <div className="px-4 sm:px-5">
              <button type="submit" className={buttonClass}>
                Save counts
              </button>
            </div>
          </form>
        ) : (
          <DataTable
            columns={columns(false, hideExpected)}
            rows={count.items}
            getKey={(item) => item.id}
            caption="Count lines"
            emptyTitle="No lines"
            emptyDescription="There were no stock balances at this location."
          />
        )}
      </Panel>

      {editable ? (
        <Panel>
          <PanelHeader
            title="Submit for approval"
            description="Count every line first. Submission locks entry; an approver decides the variance."
          />
          <form action={submitCountAction} className="px-4 py-4 sm:px-5">
            <input type="hidden" name="id" value={count.id} />
            <button type="submit" className={buttonClass}>
              Submit count
            </button>
          </form>
        </Panel>
      ) : null}

      {canApprove ? (
        <Panel>
          <PanelHeader
            title="Decision"
            description="Approving posts one adjustment for the variance. Tick the acknowledgement if stock moved after the count started."
          />
          <form
            action={approveCountAction}
            className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5"
          >
            <input type="hidden" name="id" value={count.id} />
            <label className="flex items-center gap-2 text-[12.5px]">
              <input type="checkbox" name="acknowledge" value="on" />
              Acknowledge stock movements after start
            </label>
            <input
              name="reason"
              maxLength={300}
              placeholder="Reason (optional)"
              className={`${inputClass} sm:max-w-xs`}
            />
            <button type="submit" className={buttonClass}>
              Approve and post
            </button>
          </form>
        </Panel>
      ) : null}

      {editable || canApprove ? (
        <Panel>
          <PanelHeader title="Cancel" />
          <form
            action={cancelCountAction}
            className="flex items-center gap-2 px-4 py-4 sm:px-5"
          >
            <input type="hidden" name="id" value={count.id} />
            <input
              name="reason"
              required
              minLength={3}
              maxLength={300}
              placeholder="Cancellation reason"
              className={`${inputClass} sm:max-w-sm`}
            />
            <button type="submit" className={dangerButtonClass}>
              Cancel count
            </button>
          </form>
        </Panel>
      ) : null}
    </div>
  );
}
