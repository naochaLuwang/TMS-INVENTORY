import Link from "next/link";
import { Download } from "lucide-react";
import { requireCapability } from "@/lib/auth/viewer";
import {
  listDuplicatePhoneCustomers,
  listPosCustomersDirectory,
  type PosCustomerDirectoryRow,
  type PosCustomerDirectorySort,
} from "@/modules/pos/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { DataTable, type Column } from "@/components/ui/data-table";
import {
  backLinkClass,
  inputClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";
import { SyncOnlineCustomersButton } from "./sync-button";
import { NewCustomerButton } from "./new-customer-button";
import { DuplicatePhonesBanner } from "./duplicate-phones-banner";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function parseSort(value: string | undefined): PosCustomerDirectorySort {
  if (
    value === "spend" ||
    value === "online" ||
    value === "due" ||
    value === "recent"
  ) {
    return value;
  }
  return "newest";
}

function buildCustomersHref(params: {
  q?: string;
  source?: string;
  due?: boolean;
  sort?: PosCustomerDirectorySort;
  page?: number;
}) {
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.source) sp.set("source", params.source);
  if (params.due) sp.set("due", "1");
  if (params.sort && params.sort !== "newest") sp.set("sort", params.sort);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/pos/customers?${qs}` : "/pos/customers";
}

const columns: Column<PosCustomerDirectoryRow>[] = [
  {
    key: "customer",
    header: "Customer",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <Link
            href={`/pos/customers/${row.id}`}
            className="font-medium hover:underline"
          >
            {row.name}
          </Link>
          {row.source === "online" ? (
            <span className="bg-info-soft text-info shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase">
              Online
            </span>
          ) : null}
        </div>
        {row.email ? (
          <p className="text-muted-foreground truncate text-[11px]">
            {row.email}
          </p>
        ) : null}
        {row.gstin ? (
          <p className="text-muted-foreground font-mono text-[11px]">
            GSTIN {row.gstin}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "memberCode",
    header: "Member ID",
    cell: (row) =>
      row.memberCode ? (
        <span className="border-border bg-surface-muted inline-block rounded border px-1.5 py-0.5 font-mono text-[11.5px] font-semibold">
          {row.memberCode}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "phone",
    header: "Phone",
    cell: (row) => (
      <span className="font-mono text-[12px]">{row.phone ?? "—"}</span>
    ),
  },
  {
    key: "bills",
    header: "Store",
    align: "right",
    cell: (row) => (
      <div className="tabular-nums">
        <span className="font-medium">{formatMoney(row.totalSpend)}</span>
        <p className="text-muted-foreground text-[11px]">
          {row.billCount.toLocaleString("en-IN")} bill
          {row.billCount === 1 ? "" : "s"}
        </p>
      </div>
    ),
  },
  {
    key: "online",
    header: "Online",
    align: "right",
    cell: (row) =>
      row.onlineOrderCount > 0 ? (
        <div className="tabular-nums">
          <span className="font-medium">{formatMoney(row.onlineSpend)}</span>
          <p className="text-muted-foreground text-[11px]">
            {row.onlineOrderCount.toLocaleString("en-IN")} order
            {row.onlineOrderCount === 1 ? "" : "s"}
          </p>
        </div>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "due",
    header: "Open due",
    align: "right",
    cell: (row) =>
      row.dueTotal > 0 ? (
        <span className="text-warning font-medium tabular-nums">
          {formatMoney(row.dueTotal)}
        </span>
      ) : (
        <span className="text-muted-foreground">—</span>
      ),
  },
  {
    key: "last",
    header: "Last activity",
    hideOnMobile: true,
    cell: (row) => {
      const latest =
        row.lastSaleAt && row.lastOnlineOrderAt
          ? row.lastSaleAt > row.lastOnlineOrderAt
            ? row.lastSaleAt
            : row.lastOnlineOrderAt
          : (row.lastSaleAt ?? row.lastOnlineOrderAt);
      return (
        <span className="text-muted-foreground text-[12px]">
          {latest ? formatDateTime(latest) : "—"}
        </span>
      );
    },
  },
];

export default async function PosCustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("pos.read");
  const params = await searchParams;
  const q = (firstParam(params.q) ?? "").trim();
  const dueOnly = firstParam(params.due) === "1";
  const rawSource = firstParam(params.source);
  const sourceFilter =
    rawSource === "online" || rawSource === "pos" ? rawSource : "";
  const sort = parseSort(firstParam(params.sort));
  const rawPage = Number(firstParam(params.page) ?? "1");
  const page =
    Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;

  const [directory, duplicateGroups] = await Promise.all([
    listPosCustomersDirectory({
      query: q,
      source: sourceFilter,
      dueOnly,
      sort,
      page,
      pageSize: 50,
    }),
    listDuplicatePhoneCustomers(),
  ]);

  const exportParams = new URLSearchParams();
  if (q) exportParams.set("q", q);
  if (sourceFilter) exportParams.set("source", sourceFilter);
  if (dueOnly) exportParams.set("due", "1");
  if (sort !== "newest") exportParams.set("sort", sort);
  const exportHref = `/api/v1/pos/customers/export${
    exportParams.toString() ? `?${exportParams.toString()}` : ""
  }`;

  const chipClass = (active: boolean) =>
    `rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-surface text-muted-foreground hover:bg-surface-muted hover:text-foreground"
    }`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/pos/sales" className={backLinkClass}>
          ← POS sales
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Point of sale"
            title="Customers"
            subtitle="Search CRM customers, review store & online spend history and track open dues."
            actions={
              <div className="flex flex-wrap items-center gap-2">
                <NewCustomerButton />
                <SyncOnlineCustomersButton />
                <a href={exportHref} className={secondaryLinkClass}>
                  <Download className="mr-1.5 inline size-3.5" aria-hidden />
                  Export CSV
                </a>
                <Link href="/pos" className={secondaryLinkClass}>
                  Terminal
                </Link>
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Customers"
          value={directory.summary.totalCustomers.toLocaleString("en-IN")}
          hint={
            q
              ? `Matching “${q}”`
              : `${directory.summary.onlineCustomers.toLocaleString("en-IN")} online`
          }
        />
        <Stat
          label="Store spend"
          value={formatMoney(directory.summary.storeSpend)}
          hint="Completed POS sales"
        />
        <Stat
          label="Online spend"
          value={formatMoney(directory.summary.onlineSpend)}
          hint="Active website orders"
        />
        <Stat
          label="Open dues"
          value={formatMoney(directory.summary.totalDue)}
          hint={`${directory.summary.dueCustomerCount} customer${directory.summary.dueCustomerCount === 1 ? "" : "s"} with balance`}
          tone={directory.summary.totalDue > 0 ? "warning" : "default"}
          href="/pos/customers?due=1"
        />
      </StatGrid>

      <DuplicatePhonesBanner groups={duplicateGroups} />

      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={buildCustomersHref({ q, sort })}
          className={chipClass(!sourceFilter && !dueOnly)}
        >
          All
        </Link>
        <Link
          href={buildCustomersHref({ q, source: "pos", sort })}
          className={chipClass(sourceFilter === "pos" && !dueOnly)}
        >
          In-store
        </Link>
        <Link
          href={buildCustomersHref({ q, source: "online", sort })}
          className={chipClass(sourceFilter === "online" && !dueOnly)}
        >
          Online store
        </Link>
        <Link
          href={buildCustomersHref({
            q,
            source: sourceFilter,
            due: true,
            sort,
          })}
          className={chipClass(dueOnly)}
        >
          Open dues ({directory.summary.dueCustomerCount})
        </Link>
      </div>

      <ResponsiveFilterForm
        action="/pos/customers"
        sheetTitle="Customer filters"
        filterCount={
          [sourceFilter !== "", sort !== "newest", dueOnly].filter(Boolean)
            .length
        }
        hasFilters={Boolean(q || dueOnly || sourceFilter || sort !== "newest")}
        resetHref="/pos/customers"
        search={
          <div className="w-full space-y-1 sm:min-w-[14rem] sm:flex-1">
            <label
              htmlFor="cust-search"
              className="sm:text-muted-foreground sr-only sm:not-sr-only sm:text-[10.5px] sm:font-medium sm:tracking-[0.08em] sm:uppercase"
            >
              Search
            </label>
            <input
              id="cust-search"
              name="q"
              type="search"
              defaultValue={q}
              placeholder="Name, phone, email, or Member ID (TMS-...)"
              className={`${inputClass} min-h-11 text-[14px] sm:min-h-9 sm:text-[13px]`}
            />
          </div>
        }
      >
        <div className="w-full space-y-1 sm:w-36">
          <label
            htmlFor="cust-source"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.08em] uppercase"
          >
            Source
          </label>
          <select
            id="cust-source"
            name="source"
            defaultValue={sourceFilter}
            className={selectClass}
          >
            <option value="">All sources</option>
            <option value="pos">In-store (POS)</option>
            <option value="online">Online store</option>
          </select>
        </div>
        <div className="w-full space-y-1 sm:w-44">
          <label
            htmlFor="cust-sort"
            className="text-muted-foreground text-[10.5px] font-medium tracking-[0.08em] uppercase"
          >
            Sort by
          </label>
          <select
            id="cust-sort"
            name="sort"
            defaultValue={sort}
            className={selectClass}
          >
            <option value="newest">Newest added</option>
            <option value="spend">Highest combined spend</option>
            <option value="online">Highest online spend</option>
            <option value="due">Highest open due</option>
            <option value="recent">Last activity</option>
          </select>
        </div>
        <label className="flex h-11 cursor-pointer items-center gap-2 px-2 text-[12.5px] sm:h-10">
          <input
            type="checkbox"
            name="due"
            value="1"
            defaultChecked={dueOnly}
            className="accent-accent h-4 w-4 rounded"
          />
          With open dues only
        </label>
      </ResponsiveFilterForm>

      <Panel>
        <PanelHeader
          title="Customer directory"
          description={`Showing ${directory.rows.length} of ${directory.totalCount.toLocaleString("en-IN")} customer${directory.totalCount === 1 ? "" : "s"} · Page ${directory.page} of ${directory.totalPages}.`}
        />
        <DataTable
          columns={columns}
          rows={directory.rows}
          getKey={(row) => row.id}
          caption="POS customers"
          emptyTitle={q || dueOnly ? "No customer matches" : "No customers yet"}
          emptyDescription={
            q || dueOnly
              ? "Try another name or phone number, or clear filters."
              : "Customers attached to POS bills or synced from online appear here."
          }
        />
        {directory.totalPages > 1 ? (
          <div className="border-border flex items-center justify-between border-t px-4 py-3 text-[12.5px] sm:px-5">
            <span className="text-muted-foreground">
              Page {directory.page} of {directory.totalPages}
            </span>
            <div className="flex items-center gap-2">
              {directory.page > 1 ? (
                <Link
                  href={buildCustomersHref({
                    q,
                    source: sourceFilter,
                    due: dueOnly,
                    sort,
                    page: directory.page - 1,
                  })}
                  className={secondaryLinkClass}
                >
                  Previous
                </Link>
              ) : null}
              {directory.page < directory.totalPages ? (
                <Link
                  href={buildCustomersHref({
                    q,
                    source: sourceFilter,
                    due: dueOnly,
                    sort,
                    page: directory.page + 1,
                  })}
                  className={secondaryLinkClass}
                >
                  Next
                </Link>
              ) : null}
            </div>
          </div>
        ) : null}
      </Panel>
    </div>
  );
}
