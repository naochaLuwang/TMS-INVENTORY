import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { getOnlineSyncMonitor } from "@/modules/integrations/outbox-monitor";
import { retryOutboxEventAction, runOutboxWorkerNowAction } from "./actions";
import { formatDateTime } from "@/lib/format";
import {
  backLinkClass,
  primaryButtonClass,
  secondaryButtonSmClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";

export default async function OnlineSyncMonitorPage() {
  await requireCapability("pos.read");
  const { holds, outbox } = await getOnlineSyncMonitor();

  const heldCount = holds.filter((h) => h.status === "held").length;
  const committedCount = holds.filter((h) => h.status === "committed").length;
  const pendingOutbox = outbox.filter((o) => o.status === "pending").length;
  const failedOutbox = outbox.filter((o) => o.status === "failed").length;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/online-orders" className={backLinkClass}>
          ← Online orders
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Integrations"
            title="Holds & outbox monitor"
            subtitle="Inspect active online stock holds, sweep expired reservations, and retry failed outbox events."
            actions={
              <form action={runOutboxWorkerNowAction}>
                <button type="submit" className={primaryButtonClass}>
                  Run worker & sweep expired
                </button>
              </form>
            }
            meta={
              <span>
                {heldCount} held · {committedCount} committed · {pendingOutbox}{" "}
                pending outbox · {failedOutbox} failed
              </span>
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Outbox queue"
          description="Newest 50 integration_outbox events."
        />
        {outbox.length === 0 ? (
          <EmptyState
            title="No outbox events yet"
            description="Events created when holds are reserved, bound, released, or returned appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="border-border bg-surface-muted/60 text-muted-foreground border-b text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-medium">ID</th>
                  <th className="px-3 py-2.5 font-medium">Event</th>
                  <th className="px-3 py-2.5 font-medium">Aggregate</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 text-right font-medium">
                    Attempts
                  </th>
                  <th className="px-3 py-2.5 font-medium">Last error</th>
                  <th className="px-3 py-2.5 font-medium">Created</th>
                  <th className="px-4 py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {outbox.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      #{row.id}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[12px]">
                      {row.eventType}
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5 font-mono text-[11.5px]">
                      {row.aggregateId}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {row.attempts}
                    </td>
                    <td className="text-danger max-w-[240px] truncate px-3 py-2.5 text-[11.5px]">
                      {row.lastError ?? "—"}
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5 text-[12px]">
                      {formatDateTime(row.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {row.status === "failed" || row.status === "pending" ? (
                        <form action={retryOutboxEventAction}>
                          <input type="hidden" name="id" value={row.id} />
                          <button
                            type="submit"
                            className={secondaryButtonSmClass}
                          >
                            Retry
                          </button>
                        </form>
                      ) : (
                        <span className="text-muted-foreground text-[11.5px]">
                          —
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title="Online stock holds"
          description="Newest 50 online_stock_holds records."
        />
        {holds.length === 0 ? (
          <EmptyState
            title="No stock holds yet"
            description="Pre-payment holds and committed online order holds appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]">
              <thead className="border-border bg-surface-muted/60 text-muted-foreground border-b text-[11px] uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-medium">External Order</th>
                  <th className="px-3 py-2.5 font-medium">Website Order</th>
                  <th className="px-3 py-2.5 font-medium">Status</th>
                  <th className="px-3 py-2.5 font-medium">Expires</th>
                  <th className="px-4 py-2.5 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {holds.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-2.5 font-mono text-[12px]">
                      {row.externalOrderId}
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5 font-mono text-[12px]">
                      {row.websiteOrderId ?? "—"}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5 text-[12px]">
                      {row.expiresAt ? formatDateTime(row.expiresAt) : "—"}
                    </td>
                    <td className="text-muted-foreground px-4 py-2.5 text-[12px]">
                      {formatDateTime(row.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
