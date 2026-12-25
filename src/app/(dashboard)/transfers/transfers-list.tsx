"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { TransferRow } from "@/modules/transfers/server";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { formatDate } from "@/lib/format";

type FilterKey = "all" | "awaiting" | "active" | "in_transit" | "done";

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "awaiting", label: "Needs approval" },
  { key: "active", label: "Active" },
  { key: "in_transit", label: "In transit" },
  { key: "done", label: "Done" },
];

const ACTIVE_STATUSES = new Set([
  "draft",
  "requested",
  "approved",
  "picking",
  "packed",
  "reserved",
]);

const TRANSIT_STATUSES = new Set(["in_transit", "partially_received"]);

const goodsLabel = (row: TransferRow) =>
  `${row.lineCount} ${row.lineCount === 1 ? "line" : "lines"} · ${row.totalQty} pcs`;

const columns: Column<TransferRow>[] = [
  {
    key: "transfer",
    header: "Transfer",
    primary: true,
    cell: (row) => (
      <div className="flex flex-col items-start gap-1">
        <Link
          href={`/transfers/${row.id}`}
          className="font-mono text-[12.5px] font-medium hover:underline"
        >
          {row.transferNo}
        </Link>
        <StatusBadge status={row.status} />
      </div>
    ),
  },
  {
    key: "route",
    header: "Route",
    cell: (row) => (
      <span className="text-[12.5px]">
        {row.sourceLocationName}{" "}
        <span className="text-muted-foreground">→</span>{" "}
        {row.destinationLocationName}
      </span>
    ),
  },
  {
    key: "goods",
    header: "Goods",
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px] tabular-nums">
        {goodsLabel(row)}
      </span>
    ),
  },
  {
    key: "created",
    header: "Created",
    cell: (row) => (
      <span className="text-muted-foreground text-[12.5px]">
        {formatDate(row.createdAt)}
      </span>
    ),
  },
  {
    key: "open",
    header: "",
    cell: (row) => (
      <Link
        href={`/transfers/${row.id}`}
        aria-label={`Open ${row.transferNo}`}
        className="text-accent text-[12.5px] font-medium hover:underline"
      >
        Open →
      </Link>
    ),
  },
];

function MobileTransferRow({ row }: { row: TransferRow }) {
  return (
    <Link
      href={`/transfers/${row.id}`}
      className="hover:bg-surface-muted/40 flex flex-col gap-1.5 px-4 py-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[12.5px] font-semibold">
          {row.transferNo}
        </span>
        <StatusBadge status={row.status} />
      </div>
      <div className="flex items-center gap-1.5 text-[12.5px]">
        <span className="truncate">{row.sourceLocationName}</span>
        <ArrowRight
          className="text-muted-foreground size-3.5 shrink-0"
          aria-hidden
        />
        <span className="truncate">{row.destinationLocationName}</span>
      </div>
      <div className="text-muted-foreground flex items-center justify-between gap-3 text-[11.5px]">
        <span className="tabular-nums">{goodsLabel(row)}</span>
        <span>{formatDate(row.createdAt)}</span>
      </div>
    </Link>
  );
}

function TransferTable({ rows }: { rows: TransferRow[] }) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      getKey={(row) => row.id}
      caption="Transfers"
      emptyTitle="No transfers yet"
      mobileRow={(row) => <MobileTransferRow row={row} />}
    />
  );
}

function GroupHeading({ children }: { children: string }) {
  return (
    <h2 className="text-muted-foreground bg-surface-muted/30 border-border border-b px-4 py-2 text-[11px] font-semibold tracking-[0.08em] uppercase sm:px-5">
      {children}
    </h2>
  );
}

export function TransfersList({
  rows,
  approvalIds,
}: {
  rows: TransferRow[];
  approvalIds: string[];
}) {
  const [tab, setTab] = useState<FilterKey>("all");

  const approvalSet = useMemo(() => new Set(approvalIds), [approvalIds]);
  const approvalRows = useMemo(
    () => rows.filter((row) => approvalSet.has(row.id)),
    [rows, approvalSet],
  );
  const otherRows = useMemo(
    () => rows.filter((row) => !approvalSet.has(row.id)),
    [rows, approvalSet],
  );
  const buckets = useMemo(() => {
    const active: TransferRow[] = [];
    const inTransit: TransferRow[] = [];
    const done: TransferRow[] = [];
    for (const row of otherRows) {
      if (ACTIVE_STATUSES.has(row.status)) active.push(row);
      else if (TRANSIT_STATUSES.has(row.status)) inTransit.push(row);
      else done.push(row);
    }
    return { active, inTransit, done };
  }, [otherRows]);

  if (rows.length === 0) {
    return <EmptyState title="No transfers yet" />;
  }

  const counts: Record<FilterKey, number> = {
    all: rows.length,
    awaiting: approvalRows.length,
    active: buckets.active.length,
    in_transit: buckets.inTransit.length,
    done: buckets.done.length,
  };
  const activeTab: FilterKey =
    tab === "awaiting" && counts.awaiting === 0 ? "all" : tab;

  const filteredRows =
    activeTab === "awaiting"
      ? approvalRows
      : activeTab === "active"
        ? buckets.active
        : activeTab === "in_transit"
          ? buckets.inTransit
          : activeTab === "done"
            ? buckets.done
            : [];

  const showApprovals = activeTab === "all" && approvalRows.length > 0;
  const showRecent = activeTab === "all" && otherRows.length > 0;

  return (
    <div>
      <div
        role="group"
        aria-label="Filter transfers"
        className="border-border flex items-center gap-1 overflow-x-auto border-b px-2 py-2 sm:px-4"
      >
        {FILTERS.filter(
          (item) => item.key !== "awaiting" || counts.awaiting > 0,
        ).map((item) => {
          const active = activeTab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={active}
              onClick={() => setTab(item.key)}
              className={`inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium whitespace-nowrap transition-colors sm:h-8 sm:px-2.5 ${
                active
                  ? "bg-surface-muted text-foreground"
                  : "text-muted-foreground hover:bg-surface-muted/60 hover:text-foreground"
              }`}
            >
              {item.label}
              <span className="text-[11px] tabular-nums opacity-60">
                {counts[item.key]}
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === "all" ? (
        <>
          {showApprovals ? (
            <section aria-label="Needs approval">
              <GroupHeading>Needs approval</GroupHeading>
              <TransferTable rows={approvalRows} />
            </section>
          ) : null}
          {showRecent ? (
            <section
              aria-label="Recent transfers"
              className={showApprovals ? "border-border border-t" : undefined}
            >
              {showApprovals ? (
                <GroupHeading>Recent transfers</GroupHeading>
              ) : null}
              <TransferTable rows={otherRows} />
            </section>
          ) : null}
        </>
      ) : filteredRows.length === 0 ? (
        <p className="text-muted-foreground px-4 py-8 text-center text-[12.5px]">
          No transfers here.
        </p>
      ) : (
        <TransferTable rows={filteredRows} />
      )}
    </div>
  );
}
