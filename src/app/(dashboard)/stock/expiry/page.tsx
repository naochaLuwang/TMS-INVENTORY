import Link from "next/link";
import { can, requireCapability } from "@/lib/auth/viewer";
import {
  listExpiringBalances,
  type BalanceRow,
} from "@/modules/inventory/server";
import {
  daysUntilExpiry,
  EXPIRY_BAND_LABELS,
  expiryBand,
  istToday,
  type ExpiryBand,
} from "@/lib/expiry";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  buttonLinkClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import { DataTable, type Column } from "@/components/ui/data-table";
import { listLocations } from "@/modules/locations/server";

type ExpiryRow = BalanceRow & { daysLeft: number; band: ExpiryBand };

const BAND_OPTIONS: { value: string; label: string }[] = [
  { value: "expired", label: "Expired" },
  { value: "days30", label: "Within 30 days" },
  { value: "days90", label: "Within 90 days" },
  { value: "days180", label: "Within 180 days" },
  { value: "healthy", label: "Healthy (over 180 days)" },
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function bandStatus(band: ExpiryBand) {
  if (band === "expired") return "expired";
  if (band === "healthy") return "healthy";
  return "expiring";
}

function daysLabel(daysLeft: number) {
  if (daysLeft < 0) {
    const days = Math.abs(daysLeft);
    return `${days} day${days === 1 ? "" : "s"} ago`;
  }
  if (daysLeft === 0) return "Today";
  return `in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`;
}

const columns: Column<ExpiryRow>[] = [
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
    header: "Batch",
    cell: (row) => <span className="tabular-nums">{row.batchNo ?? "—"}</span>,
  },
  {
    key: "expiry",
    header: "Expiry",
    cell: (row) => (
      <span className="tabular-nums">
        {row.expiryDate ? formatDate(row.expiryDate) : "—"}
      </span>
    ),
  },
  {
    key: "days",
    header: "Days left",
    cell: (row) => {
      const tone =
        row.band === "expired"
          ? "text-danger"
          : row.band === "healthy"
            ? "text-muted-foreground"
            : "text-warning";
      return (
        <span className={`tabular-nums ${tone}`}>
          {daysLabel(row.daysLeft)}
        </span>
      );
    },
  },
  {
    key: "qty",
    header: "On hand",
    align: "right",
    cell: (row) => (
      <span className="font-medium tabular-nums">{row.onHand}</span>
    ),
  },
  {
    key: "class",
    header: "Classification",
    hideOnMobile: true,
    cell: (row) => <StatusBadge status={row.classification} />,
  },
  {
    key: "band",
    header: "Band",
    cell: (row) => (
      <StatusBadge
        status={bandStatus(row.band)}
        label={EXPIRY_BAND_LABELS[row.band]}
      />
    ),
  },
];

export default async function ExpiryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("inventory.read");
  const params = await searchParams;
  const locParam = firstParam(params.loc) ?? "";
  const bandParam = firstParam(params.band) ?? "";

  const [balances, locations] = await Promise.all([
    listExpiringBalances(),
    listLocations(),
  ]);

  const locationOptions = locations.filter((row) => row.type !== "in_transit");
  const location = locationOptions.find((row) => row.id === locParam) ?? null;
  const locationId = location?.id ?? "";
  const today = istToday();

  const scoped: ExpiryRow[] = balances
    .filter((row) => !locationId || row.locationId === locationId)
    .filter((row) => row.expiryDate !== null)
    .map((row) => {
      const daysLeft = daysUntilExpiry(row.expiryDate as string, today);
      return { ...row, daysLeft, band: expiryBand(daysLeft) };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const band = BAND_OPTIONS.some((option) => option.value === bandParam)
    ? (bandParam as ExpiryBand)
    : "";
  const rows = band ? scoped.filter((row) => row.band === band) : scoped;

  const unitsIn = (bands: ExpiryBand[]) =>
    scoped
      .filter((row) => bands.includes(row.band))
      .reduce((sum, row) => sum + row.onHand, 0);

  const expiredUnits = unitsIn(["expired"]);
  const due30Units = unitsIn(["days30"]);
  const due90Units = unitsIn(["days30", "days90"]);
  const hasFilters = locationId !== "" || band !== "";
  const canQuarantine = can(viewer, "inventory.quarantine");
  const canPromo = can(viewer, "admin.roles");
  const canPresets = can(viewer, "catalog.write");

  return (
    <div className="space-y-6 sm:space-y-7">
      <div>
        <Link href="/stock" className={secondaryLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Expiry dashboard"
            subtitle="Stock batches by time to expiry, using the India (IST) date. Expired batches are never available to sell."
            meta={
              <span>
                {location
                  ? `${location.code} · ${location.name}`
                  : "All your locations"}{" "}
                · IST date {formatDate(today)} · snapshot as of{" "}
                {formatDateTime(new Date().toISOString())}
              </span>
            }
            actions={
              <div className="flex flex-wrap items-center gap-2">
                {due90Units > 0 && canPresets ? (
                  <Link
                    href="/catalogue/presets"
                    className={secondaryLinkClass}
                  >
                    Clearance discount
                  </Link>
                ) : null}
                {due90Units > 0 && canPromo ? (
                  <Link href="/admin/promos/new" className={secondaryLinkClass}>
                    Create clearance promo
                  </Link>
                ) : null}
                {canQuarantine ? (
                  <Link href="/stock/quarantine" className={buttonLinkClass}>
                    Quarantine stock
                  </Link>
                ) : null}
              </div>
            }
          />
        </div>
      </div>

      <StatGrid>
        <Stat
          label="Expired on hand"
          value={`${expiredUnits.toLocaleString("en-IN")} pcs`}
          hint="Past expiry date; not sellable"
          tone={expiredUnits > 0 ? "danger" : "default"}
        />
        <Stat
          label="Due within 30 days"
          value={`${due30Units.toLocaleString("en-IN")} pcs`}
          hint="Use or move these first"
          tone={due30Units > 0 ? "warning" : "default"}
        />
        <Stat
          label="Due within 90 days"
          value={`${due90Units.toLocaleString("en-IN")} pcs`}
          hint="Includes the 30-day band"
        />
      </StatGrid>

      <ResponsiveFilterForm
        action="/stock/expiry"
        sheetTitle="Expiry filters"
        mobileSummary={`${location ? `${location.code} · ${location.name}` : "All locations"} · ${
          band
            ? (BAND_OPTIONS.find((option) => option.value === band)?.label ??
              "Band")
            : "All bands"
        }`}
        filterCount={[locationId !== "", band !== ""].filter(Boolean).length}
        hasFilters={hasFilters}
        resetHref="/stock/expiry"
      >
        <div className="w-full space-y-1.5 sm:w-56">
          <label
            htmlFor="expiry-location"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Location
          </label>
          <select
            id="expiry-location"
            name="loc"
            defaultValue={locationId}
            className={selectClass}
          >
            <option value="">All locations</option>
            {locationOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.code} · {option.name}
              </option>
            ))}
          </select>
        </div>
        <div className="w-full space-y-1.5 sm:w-56">
          <label
            htmlFor="expiry-band"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Band
          </label>
          <select
            id="expiry-band"
            name="band"
            defaultValue={band}
            className={selectClass}
          >
            <option value="">All bands</option>
            {BAND_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </ResponsiveFilterForm>

      <Panel>
        <PanelHeader
          title="Batches by expiry"
          description={`Nearest expiry first · showing ${rows.length} of ${scoped.length} batch rows${balances.length >= 1000 ? " · capped at the 1,000 most recently updated balances" : ""}`}
        />
        <DataTable
          columns={columns}
          rows={rows}
          getKey={(row) => row.id}
          caption="Batches by expiry"
          emptyTitle={hasFilters ? "No batch matches" : "No dated batches"}
          emptyDescription={
            hasFilters
              ? "Try another location or band, or clear the filters."
              : "Batches with an expiry date and stock on hand will appear here."
          }
          emptyAction={
            hasFilters ? (
              <Link href="/stock/expiry" className={secondaryLinkClass}>
                Clear filters
              </Link>
            ) : canQuarantine ? (
              <Link href="/stock/quarantine" className={secondaryLinkClass}>
                Quarantine stock
              </Link>
            ) : undefined
          }
        />
      </Panel>
    </div>
  );
}
