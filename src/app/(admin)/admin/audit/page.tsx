import { requireAdmin } from "@/lib/auth/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDateTime } from "@/lib/format";
import { inputClass, primaryButtonClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";

type AuditLogRow = {
  id: number;
  action: string;
  entity_type: string;
  entity_id: string | null;
  reason: string | null;
  correlation_id: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
  actor:
    | { full_name?: string | null; username?: string | null }
    | { full_name?: string | null; username?: string | null }[]
    | null;
};

export default async function AdminAuditPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; entity?: string }>;
}) {
  await requireAdmin();
  const { q, entity } = await searchParams;
  const search = (q ?? "").trim();
  const entityFilter = (entity ?? "").trim();

  const admin = createAdminClient();
  let query = admin
    .from("audit_logs")
    .select(
      "id, action, entity_type, entity_id, reason, correlation_id, before, after, created_at, actor:profiles(full_name, username)",
    )
    .order("id", { ascending: false })
    .limit(100);

  if (entityFilter) {
    query = query.eq("entity_type", entityFilter);
  }
  if (search) {
    query = query.or(
      `action.ilike.%${search}%,reason.ilike.%${search}%,correlation_id.ilike.%${search}%`,
    );
  }

  const { data } = await query;
  const rows = (data ?? []) as AuditLogRow[];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="Admin"
        title="Audit logs"
        subtitle="Append-only record of sensitive actions, sale edits, price changes, and manager overrides."
      />

      <Panel>
        <PanelHeader
          title="Recent events"
          description={`Showing ${rows.length} newest entries (max 100).`}
        />
        <form
          method="get"
          className="border-border flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-5"
        >
          <input
            type="search"
            name="q"
            defaultValue={search}
            placeholder="Search action, reason, or correlation ID…"
            className={`${inputClass} sm:max-w-xs`}
          />
          <input
            type="text"
            name="entity"
            defaultValue={entityFilter}
            placeholder="Entity type (e.g. sale, stock_adjustment)"
            className={`${inputClass} sm:max-w-[220px]`}
          />
          <button type="submit" className={primaryButtonClass}>
            Filter
          </button>
        </form>

        {rows.length === 0 ? (
          <EmptyState
            title="No audit events found"
            description="Adjust your filters or perform an audited action."
          />
        ) : (
          <div className="divide-border divide-y">
            {rows.map((row) => {
              const actor = Array.isArray(row.actor) ? row.actor[0] : row.actor;
              const actorLabel =
                actor?.full_name || actor?.username || "System";
              return (
                <div key={row.id} className="space-y-1.5 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-surface-muted border-border rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium">
                        {row.action}
                      </span>
                      <span className="text-muted-foreground font-mono text-[11.5px]">
                        {row.entity_type}
                        {row.entity_id ? ` · ${row.entity_id.slice(0, 8)}` : ""}
                      </span>
                    </div>
                    <span className="text-muted-foreground text-[11.5px]">
                      {actorLabel} · {formatDateTime(row.created_at)}
                    </span>
                  </div>
                  {row.reason ? (
                    <p className="text-[12.5px]">{row.reason}</p>
                  ) : null}
                  {row.before || row.after ? (
                    <details className="text-[11.5px]">
                      <summary className="text-muted-foreground cursor-pointer hover:underline">
                        View payload diff
                      </summary>
                      <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                        {row.before ? (
                          <pre className="bg-surface-muted overflow-x-auto rounded p-2 font-mono text-[11px]">
                            {JSON.stringify(row.before, null, 2)}
                          </pre>
                        ) : null}
                        {row.after ? (
                          <pre className="bg-surface-muted overflow-x-auto rounded p-2 font-mono text-[11px]">
                            {JSON.stringify(row.after, null, 2)}
                          </pre>
                        ) : null}
                      </div>
                    </details>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
