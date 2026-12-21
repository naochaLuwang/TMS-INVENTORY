import Link from "next/link";
import { redirect } from "next/navigation";
import { can, getViewer } from "@/lib/auth/viewer";
import { listQuarantinedBalances } from "@/modules/inventory/server";
import { resolveQuarantineAction } from "@/modules/inventory/actions";
import { formatDate } from "@/lib/format";
import {
  backLinkClass,
  dangerButtonClass,
  inputClass,
} from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { DataTable, type Column } from "@/components/ui/data-table";
import { secondaryButtonSmClass } from "@/components/shared/form";
import { getStockOptions } from "../options";
import { QuarantineForm } from "./quarantine-form";

type Row = Awaited<ReturnType<typeof listQuarantinedBalances>>[number];

const columns: Column<Row>[] = [
  {
    key: "product",
    header: "Product",
    primary: true,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-mono text-[12px] font-medium">{row.sku}</p>
        <p className="truncate">{row.productName}</p>
        {row.variantName && row.variantName !== row.productName ? (
          <p className="text-muted-foreground truncate text-[11.5px]">
            {row.variantName}
          </p>
        ) : null}
      </div>
    ),
  },
  {
    key: "location",
    header: "Location",
    cell: (row) => row.locationCode,
  },
  {
    key: "batch",
    header: "Batch · expiry",
    cell: (row) => (
      <>
        <span className="tabular-nums">{row.batchNo ?? "—"}</span>
        {row.expiryDate ? (
          <span className="text-muted-foreground">
            {" "}
            · {formatDate(row.expiryDate)}
          </span>
        ) : null}
      </>
    ),
  },
  {
    key: "qty",
    header: "Quarantined",
    align: "right",
    cell: (row) => (
      <span className="font-medium tabular-nums">{row.onHand}</span>
    ),
  },
  {
    key: "actions",
    header: "Decision",
    cell: (row) => (
      <form
        action={resolveQuarantineAction}
        className="flex flex-wrap items-center gap-1.5"
      >
        <input type="hidden" name="locationId" value={row.locationId} />
        <input type="hidden" name="variantId" value={row.variantId} />
        <input type="hidden" name="batchId" value={row.batchId ?? ""} />
        <input type="hidden" name="binId" value={row.binId ?? ""} />
        <input type="hidden" name="qty" value={row.onHand} />
        <input
          name="reason"
          required
          minLength={3}
          maxLength={300}
          placeholder="Reason"
          aria-label={`Reason for ${row.sku}`}
          className={`${inputClass} h-8 w-36`}
        />
        <button
          type="submit"
          name="action"
          value="release"
          className={secondaryButtonSmClass}
        >
          Release
        </button>
        <button
          type="submit"
          name="action"
          value="dispose"
          className={`${dangerButtonClass} h-8 px-2.5 text-[12px]`}
        >
          Dispose
        </button>
      </form>
    ),
  },
];

export default async function QuarantinePage() {
  const viewer = await getViewer();
  if (!can(viewer, "inventory.quarantine")) redirect("/dashboard");

  const [balances, options] = await Promise.all([
    listQuarantinedBalances(),
    getStockOptions(),
  ]);
  const locations = options.locations;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Quarantine"
            subtitle="Isolate suspect or expired stock. Release returns it to sellable only if the batch is still in date; dispose writes it off."
            meta={
              <Link href="/stock/expiry" className="hover:underline">
                Open expiry dashboard
              </Link>
            }
          />
        </div>
      </div>

      <Panel>
        <PanelHeader
          title="Move stock to quarantine"
          description="Units leave the sellable balance and enter the quarantined classification. Reserved units are not touched and cannot be quarantined."
        />
        {locations.length === 0 || options.catalog.length === 0 ? (
          <p className="text-muted-foreground px-4 py-4 text-[13px] sm:px-5">
            Create a location and a product before quarantining stock.
          </p>
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <QuarantineForm locations={locations} catalog={options.catalog} />
          </div>
        )}
      </Panel>

      <Panel>
        <PanelHeader
          title="Quarantined stock"
          description="Release moves units back to sellable (rejected once the batch expires in IST). Dispose records a disposal movement and reduces total stock."
        />
        <DataTable
          columns={columns}
          rows={balances}
          getKey={(row) => row.id}
          caption="Quarantined stock"
          emptyTitle="Nothing in quarantine"
          emptyDescription="Stock moved to quarantine will appear here for release or disposal."
        />
      </Panel>
    </div>
  );
}
