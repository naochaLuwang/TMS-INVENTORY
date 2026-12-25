import Link from "next/link";
import { requireCapability } from "@/lib/auth/viewer";
import { listLocations } from "@/modules/locations/server";
import { listCatalog } from "@/modules/catalog/server";
import { listNetworkLocations } from "@/modules/transfers/server";
import {
  listReorderRules,
  listReplenishmentSuggestions,
} from "@/modules/replenishment/server";
import type { ReorderRuleRow } from "@/modules/replenishment/server";
import {
  backLinkClass,
  secondaryLinkClass,
  selectClass,
} from "@/components/shared/form";
import { ResponsiveFilterForm } from "@/components/shared/filter-form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { DataTable, type Column } from "@/components/ui/data-table";
import { ReorderRuleForm, ReplenishRequestForm } from "./replenishment-forms";

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function ruleColumns(locationId: string): Column<ReorderRuleRow>[] {
  return [
    {
      key: "product",
      header: "Product",
      primary: true,
      cell: (row) => (
        <div className="min-w-0">
          <p className="font-mono text-[12px] font-medium">{row.sku}</p>
          <p className="truncate font-medium">
            {row.productName}
            {row.variantName && row.variantName !== row.productName
              ? ` · ${row.variantName}`
              : ""}
          </p>
        </div>
      ),
    },
    {
      key: "point",
      header: "Reorder at",
      align: "right",
      cell: (row) => row.reorderPoint,
    },
    {
      key: "target",
      header: "Fill up to",
      align: "right",
      cell: (row) => row.targetQty,
    },
    {
      key: "active",
      header: "Active",
      cell: (row) => (
        <span className={row.isActive ? "" : "text-muted-foreground"}>
          {row.isActive ? "Yes" : "No"}
        </span>
      ),
    },
    {
      key: "edit",
      header: "",
      align: "right",
      cell: (row) => (
        <Link
          href={`/stock/replenishment?loc=${locationId}&variant=${row.variantId}`}
          className="text-muted-foreground hover:text-foreground text-[12.5px] font-medium hover:underline"
        >
          Edit
        </Link>
      ),
    },
  ];
}

export default async function ReplenishmentPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireCapability("inventory.replenish");
  const params = await searchParams;
  const locParam = firstParam(params.loc) ?? "";
  const variantParam = firstParam(params.variant) ?? "";

  const [locations, catalog, network] = await Promise.all([
    listLocations(),
    listCatalog(),
    listNetworkLocations(),
  ]);

  const locationOptions = locations.filter(
    (location) =>
      location.is_active &&
      !location.is_system &&
      (location.type === "branch" || location.type === "warehouse"),
  );
  const location =
    locationOptions.find((option) => option.id === locParam) ??
    locationOptions[0] ??
    null;

  if (!location) {
    return (
      <div className="mx-auto max-w-4xl space-y-5">
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <Panel>
          <EmptyState
            title="No location to replenish"
            description="Create a branch or warehouse before setting reorder rules."
          />
        </Panel>
      </div>
    );
  }

  const [rules, suggestions] = await Promise.all([
    listReorderRules(location.id),
    listReplenishmentSuggestions(location.id),
  ]);
  const sources = network.filter((source) => source.id !== location.id);
  const variants = catalog.map((item) => ({
    id: item.id,
    label: `${item.sku} · ${item.productName} · ${item.name}`,
  }));
  const selectedRule =
    rules.find((rule) => rule.variantId === variantParam) ?? null;

  return (
    <div className="space-y-5">
      <div>
        <Link href="/stock" className={backLinkClass}>
          ← Stock
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow="Inventory"
            title="Replenishment"
            subtitle="Set a reorder point per product and location, see what fell below it, and request stock from another location."
            actions={
              <Link
                href="/procurement/requisitions/new"
                className={secondaryLinkClass}
              >
                Raise purchase requisition
              </Link>
            }
          />
        </div>
      </div>

      <ResponsiveFilterForm
        action="/stock/replenishment"
        sheetTitle="Replenishment filters"
        mobileSummary={`${location.code} · ${location.name}`}
      >
        <div className="w-full space-y-1.5 sm:w-72">
          <label
            htmlFor="replenishment-location"
            className="text-muted-foreground text-[11px] font-medium tracking-[0.08em] uppercase"
          >
            Location
          </label>
          <select
            id="replenishment-location"
            name="loc"
            defaultValue={location.id}
            className={selectClass}
          >
            {locationOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.code} · {option.name}
              </option>
            ))}
          </select>
        </div>
      </ResponsiveFilterForm>

      <Panel>
        <PanelHeader
          title="Reorder rules"
          description="One rule per product at this location. Suggestions appear when available stock is at or below the reorder point."
        />
        <div className="px-4 py-4 sm:px-5">
          {variants.length === 0 ? (
            <EmptyState
              title="No products yet"
              description="Add products to the catalogue before setting reorder rules."
            />
          ) : (
            <ReorderRuleForm
              locationId={location.id}
              variants={variants}
              rules={rules}
              selectedRule={selectedRule}
            />
          )}
        </div>
        <DataTable
          columns={ruleColumns(location.id)}
          rows={rules}
          getKey={(row) => row.id}
          caption="Reorder rules at this location"
          emptyTitle="No rules yet"
          emptyDescription="Add a rule above to start tracking a product's reorder point."
        />
      </Panel>

      <Panel>
        <PanelHeader
          title="Below reorder point"
          description="Available counts sellable, non-expired units minus reservations. A request becomes a transfer request that the source manager still approves."
        />
        {suggestions.length === 0 ? (
          <EmptyState
            title="Stock is above every reorder point"
            description="Nothing to replenish at this location right now."
          />
        ) : sources.length === 0 ? (
          <EmptyState
            title="No source to request from"
            description="Another branch or warehouse is needed to supply this location."
          />
        ) : (
          <div className="px-4 py-4 sm:px-5">
            <ReplenishRequestForm
              destinationId={location.id}
              sources={sources}
              suggestions={suggestions}
            />
          </div>
        )}
      </Panel>
    </div>
  );
}
