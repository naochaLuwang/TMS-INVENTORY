import Link from "next/link";
import { redirect } from "next/navigation";
import { can, canAny, getViewer } from "@/lib/auth/viewer";
import {
  getCountAssignmentOptions,
  listCounts,
} from "@/modules/inventory/server";
import { formatDateTime } from "@/lib/format";
import { backLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { getStockOptions } from "../options";
import { CountStartForm } from "./count-start-form";

type Row = Awaited<ReturnType<typeof listCounts>>[number];

const columns: Column<Row>[] = [
  {
    key: "document",
    header: "Count",
    primary: true,
    cell: (row) => (
      <Link
        href={`/stock/counts/${row.id}`}
        className="font-mono text-[12.5px] font-medium hover:underline"
      >
        {row.countNo}
      </Link>
    ),
  },
  {
    key: "status",
    header: "Status",
    cell: (row) => <StatusBadge status={row.status} />,
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationName,
  },
  {
    key: "scope",
    header: "Section / Brand",
    cell: (row) => {
      const parts = [row.sectionLabel, row.brandFilter].filter(Boolean);
      return parts.length > 0 ? (
        <span className="text-[12.5px] font-medium">{parts.join(" · ")}</span>
      ) : (
        <span className="text-muted-foreground text-[12px]">Full location</span>
      );
    },
  },
  {
    key: "assigned",
    header: "Assigned to",
    hideOnMobile: true,
    cell: (row) =>
      row.assignedToName ? (
        <span>{row.assignedToName}</span>
      ) : (
        <span className="text-muted-foreground">Anyone</span>
      ),
  },
  {
    key: "started",
    header: "Started by",
    hideOnMobile: true,
    cell: (row) => row.startedByName,
  },
  {
    key: "startedAt",
    header: "Started",
    cell: (row) => (
      <span className="text-muted-foreground">
        {formatDateTime(row.startedAt)}
      </span>
    ),
  },
];

export default async function CountsPage() {
  const viewer = await getViewer();
  if (!canAny(viewer, ["inventory.count", "inventory.count.approve"])) {
    redirect("/dashboard");
  }

  const [counts, options, assignOptions] = await Promise.all([
    listCounts(),
    getStockOptions(),
    getCountAssignmentOptions(),
  ]);
  const canCount = can(viewer, "inventory.count");

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Stock counts"
            subtitle="Count the shelf, then approve the variance as a posted adjustment."
          />
        </div>
      </div>

      {canCount ? (
        <Panel>
          <PanelHeader
            title="Start a count"
            description="Snapshots every balance at the location. Stock does not change until the count is approved."
          />
          <CountStartForm
            locations={options.locations}
            associates={assignOptions.associates}
            brands={assignOptions.brands}
          />
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="All counts"
          description="Assign separate sections or brands to associates for parallel counting. Approval posts a single adjustment for the variance."
        />
        <DataTable
          columns={columns}
          rows={counts}
          getKey={(row) => row.id}
          caption="Stock counts"
          emptyTitle="No counts yet"
          emptyDescription={
            canCount
              ? "Start a count to record what is actually on the shelf."
              : "Submitted and approved counts will appear here."
          }
        />
      </Panel>
    </div>
  );
}
