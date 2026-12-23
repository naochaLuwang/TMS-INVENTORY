"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import type { AdjustmentRow } from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import {
  buttonLinkClass,
  inputClass,
  selectClass,
} from "@/components/shared/form";
import { StatusBadge } from "@/components/ui/status-badge";
import { EmptyState } from "@/components/ui/empty-state";

type StatusFilter = "all" | "submitted" | "posted" | "rejected";

export function AdjustmentsWorkspace({
  rows,
  canCreate,
  canApprove,
}: {
  rows: AdjustmentRow[];
  canCreate: boolean;
  canApprove: boolean;
}) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [locationId, setLocationId] = useState("all");
  const [search, setSearch] = useState("");

  const locations = useMemo(() => {
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const r of rows) {
      if (!map.has(r.locationId)) {
        map.set(r.locationId, {
          id: r.locationId,
          code: r.locationCode,
          name: r.locationName,
        });
      }
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      submitted: rows.filter((r) => r.status === "submitted").length,
      posted: rows.filter((r) => r.status === "posted").length,
      rejected: rows.filter((r) => r.status === "rejected").length,
    }),
    [rows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (locationId !== "all" && r.locationId !== locationId) return false;
      if (!q) return true;
      return (
        r.adjustmentNo.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        (r.referenceNo?.toLowerCase().includes(q) ?? false) ||
        r.locationName.toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q)
      );
    });
  }, [rows, statusFilter, locationId, search]);

  if (rows.length === 0) {
    return (
      <EmptyState
        title="No adjustments yet"
        description={
          canCreate
            ? "Record a signed correction and send it for approval."
            : "Approved and submitted adjustments will appear here."
        }
        action={
          canCreate ? (
            <Link href="/stock/adjustment" className={buttonLinkClass}>
              New adjustment
            </Link>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-2.5 px-4 pt-3 sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:gap-2 sm:space-y-0 sm:px-5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {[
            { key: "all" as const, label: `All (${counts.all})` },
            {
              key: "submitted" as const,
              label: `Pending (${counts.submitted})`,
            },
            { key: "posted" as const, label: `Posted (${counts.posted})` },
            {
              key: "rejected" as const,
              label: `Rejected (${counts.rejected})`,
            },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-11 shrink-0 rounded-md border px-3 text-[12px] font-medium transition-colors sm:min-h-0 sm:px-2.5 sm:py-1 ${
                statusFilter === tab.key
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-surface text-muted-foreground hover:text-foreground"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {locations.length > 1 ? (
            <select
              value={locationId}
              onChange={(e) => setLocationId(e.target.value)}
              aria-label="Filter by location"
              className={`${selectClass} h-11 w-full text-[13px] sm:h-8 sm:w-44 sm:text-[12px]`}
            >
              <option value="all">All locations</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.code} · {loc.name}
                </option>
              ))}
            </select>
          ) : null}

          <div className="relative w-full sm:w-auto">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
              aria-hidden
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ADJ, reason, ref…"
              aria-label="Search adjustments"
              className={`${inputClass} h-11 w-full pl-8 text-[13px] sm:h-8 sm:w-52 sm:text-[12px]`}
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground px-4 py-8 text-center text-[12.5px]">
          No adjustments match the current filters.
        </p>
      ) : (
        <>
          <ul className="divide-border divide-y sm:hidden">
            {filtered.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/stock/adjustments/${row.id}`}
                  className="hover:bg-surface-muted/40 block px-4 py-3 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-[12.5px] font-medium">
                        {row.adjustmentNo}
                      </p>
                      <p className="text-muted-foreground mt-0.5 truncate text-[12px]">
                        {row.locationCode
                          ? `${row.locationCode} · ${row.locationName}`
                          : row.locationName}
                      </p>
                    </div>
                    <StatusBadge status={row.status} />
                  </div>
                  <p className="mt-2 line-clamp-2 text-[12.5px]">
                    {row.reason}
                  </p>
                  {row.status === "rejected" && row.rejectedReason ? (
                    <p className="text-danger mt-1 line-clamp-2 text-[11.5px]">
                      Rejected: {row.rejectedReason}
                    </p>
                  ) : null}
                  <div className="text-muted-foreground mt-2 flex items-center justify-between gap-3 text-[11.5px]">
                    <span>
                      {formatDateTime(row.submittedAt)} · {row.lineCount} item
                      {row.lineCount === 1 ? "" : "s"}
                    </span>
                    <span
                      className={`font-semibold tabular-nums ${
                        row.netDelta < 0
                          ? "text-danger"
                          : row.netDelta > 0
                            ? "text-success"
                            : ""
                      }`}
                    >
                      {row.netDelta > 0 ? `+${row.netDelta}` : row.netDelta}
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="border-border bg-surface-muted/60 text-muted-foreground border-y text-[11px] font-medium tracking-[0.06em] uppercase">
                  <th className="px-4 py-2.5 sm:px-5">Document</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Location</th>
                  <th className="px-3 py-2.5 text-right">Items / Net</th>
                  <th className="px-3 py-2.5">Reason</th>
                  <th className="hidden px-3 py-2.5 md:table-cell">
                    Submitted by
                  </th>
                  <th className="px-3 py-2.5">Submitted</th>
                  <th className="px-4 py-2.5 text-right sm:px-5" />
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {filtered.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-surface-muted/40 transition-colors"
                  >
                    <td className="px-4 py-2.5 sm:px-5">
                      <Link
                        href={`/stock/adjustments/${row.id}`}
                        className="font-mono text-[12.5px] font-medium hover:underline"
                      >
                        {row.adjustmentNo}
                      </Link>
                      {row.referenceNo ? (
                        <p className="text-muted-foreground font-mono text-[11px]">
                          Ref {row.referenceNo}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="text-[12px]">
                        {row.locationCode
                          ? `${row.locationCode} · ${row.locationName}`
                          : row.locationName}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      <span className="text-muted-foreground">
                        {row.lineCount} item{row.lineCount === 1 ? "" : "s"}
                      </span>{" "}
                      <span
                        className={`font-semibold ${
                          row.netDelta < 0
                            ? "text-danger"
                            : row.netDelta > 0
                              ? "text-success"
                              : "text-muted-foreground"
                        }`}
                      >
                        {row.netDelta > 0 ? `+${row.netDelta}` : row.netDelta}
                      </span>
                    </td>
                    <td className="max-w-xs px-3 py-2.5">
                      <p className="truncate">{row.reason}</p>
                      {row.status === "rejected" && row.rejectedReason ? (
                        <p className="text-danger truncate text-[11px]">
                          Rejected: {row.rejectedReason}
                        </p>
                      ) : null}
                    </td>
                    <td className="hidden px-3 py-2.5 md:table-cell">
                      {row.requestedByName}
                    </td>
                    <td className="text-muted-foreground px-3 py-2.5 text-[12px]">
                      {formatDateTime(row.submittedAt)}
                    </td>
                    <td className="px-4 py-2.5 text-right sm:px-5">
                      <Link
                        href={`/stock/adjustments/${row.id}`}
                        className="text-primary text-[12px] font-medium hover:underline"
                      >
                        {row.status === "submitted" && canApprove
                          ? "Review →"
                          : "View →"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
