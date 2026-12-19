import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine } from "lucide-react";
import { getCatalogItem } from "@/modules/catalog/server";
import {
  listMovementsForVariants,
  listVariantBalances,
} from "@/modules/inventory/server";
import { listNetworkAvailability } from "@/modules/transfers/server";
import { can, requireCapability } from "@/lib/auth/viewer";
import { istDayKey } from "@/lib/date-range";
import { summariseVariantStock } from "@/lib/stock-view";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { backLinkClass, buttonLinkClass } from "@/components/shared/form";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { EmptyState } from "@/components/ui/empty-state";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  groupMovements,
  movementDirection,
  movementRouteLabel,
  movementTypeLabel,
  summariseTransfer,
} from "@/lib/movements";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requireCapability("catalog.read");
  const { id } = await params;
  const item = await getCatalogItem(id);
  if (!item) notFound();

  const { product, variant } = item;
  const canRequest = can(viewer, "transfer.request");
  const canReadStock = can(viewer, "inventory.read");
  const [movements, balances, networkAvailability] = await Promise.all([
    listMovementsForVariants([variant.id]),
    canReadStock ? listVariantBalances(variant.id) : Promise.resolve([]),
    canRequest
      ? listNetworkAvailability({
          query: variant.sku,
          sourceLocationId: null,
        })
      : Promise.resolve([]),
  ]);
  const availability = networkAvailability.filter(
    (row) => row.variantId === variant.id,
  );
  const stock = summariseVariantStock(balances, istDayKey());
  const movementGroups = groupMovements(movements);
  const mrp = variant.mrp ?? product.mrp;
  const cost = variant.defaultCost ?? product.defaultCost;

  const facts = [
    { label: "SKU", value: variant.sku, mono: true },
    {
      label: "Shade / size",
      value: [variant.shade, variant.size].filter(Boolean).join(" · ") || "—",
    },
    { label: "Brand", value: product.brandName || "—" },
    { label: "Category", value: product.categoryName || "—" },
    { label: "HSN", value: product.hsnCode ?? "—", mono: true },
    { label: "GST", value: `${product.gstRate}%` },
    { label: "MRP", value: mrp == null ? "—" : formatMoney(mrp) },
    { label: "Default cost", value: cost == null ? "—" : formatMoney(cost) },
    {
      label: "Tracking",
      value:
        [
          product.trackBatches ? "batches" : null,
          product.trackExpiry ? "expiry" : null,
        ]
          .filter(Boolean)
          .join(", ") || "none",
    },
    {
      label: "Min shelf life",
      value:
        product.minShelfLifeDays == null
          ? "—"
          : `${product.minShelfLifeDays} days`,
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-7">
      <div>
        <Link href="/catalogue" className={backLinkClass}>
          ← Products
        </Link>
        <div className="mt-2">
          <PageHeader
            eyebrow={product.brandName || "Product"}
            title={variant.name}
            subtitle={`${variant.sku}${
              variant.name !== product.name ? ` · ${product.name}` : ""
            }`}
            meta={
              <>
                <StatusBadge status={variant.status} />
                <span>
                  {variant.batches.length} batch
                  {variant.batches.length === 1 ? "" : "es"}
                </span>
              </>
            }
            actions={
              can(viewer, "catalog.write") ? (
                <Link
                  href={`/catalogue/${variant.id}/edit`}
                  className={buttonLinkClass}
                >
                  Edit product
                </Link>
              ) : null
            }
          />
        </div>
      </div>

      {canReadStock ? (
        <StatGrid>
          <Stat
            label="Available to sell"
            value={`${stock.available} pcs`}
            hint={
              stock.locationCount > 0
                ? `Unexpired stock across ${stock.locationCount} location${
                    stock.locationCount === 1 ? "" : "s"
                  }`
                : "No unexpired sellable stock"
            }
            tone={stock.available > 0 ? "success" : "default"}
          />
          <Stat
            label="Sellable on hand"
            value={`${stock.onHand} pcs`}
            hint="Unexpired units at your accessible locations"
          />
          <Stat
            label="Reserved"
            value={`${stock.reserved} pcs`}
            hint="Included in on hand; promised to open documents"
            tone={stock.reserved > 0 ? "warning" : "default"}
          />
          <Stat
            label="In transit"
            value={`${stock.inTransit} pcs`}
            hint="Dispatched, not yet received"
          />
        </StatGrid>
      ) : null}

      {canRequest ? (
        <Panel>
          <PanelHeader
            title="Stock across locations"
            description="Sellable, unexpired stock at each branch and warehouse. Use it to size a transfer request."
          />
          {availability.length > 0 ? (
            <ul className="divide-border divide-y text-[12.5px]">
              {availability
                .slice()
                .sort((a, b) => b.available - a.available)
                .map((row) => (
                  <li
                    key={row.locationId}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-mono">{row.locationCode}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {row.locationName}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      {row.available} available
                    </span>
                  </li>
                ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No sellable stock at any location you can request from.
            </p>
          )}
        </Panel>
      ) : null}

      <Panel>
        <PanelHeader
          title="Product details"
          description="Catalogue and tax facts used when posting stock."
        />
        <dl className="grid grid-cols-2 gap-x-4 gap-y-4 px-4 py-4 sm:grid-cols-3 sm:px-5 lg:grid-cols-5">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0">
              <dt className="text-muted-foreground text-[10px] font-medium tracking-[0.08em] uppercase">
                {fact.label}
              </dt>
              <dd
                className={`mt-1 truncate text-[13px] ${fact.mono ? "font-mono tabular-nums" : ""}`}
              >
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
        {product.description ? (
          <p className="border-border text-muted-foreground border-t px-4 py-3 text-[12.5px] sm:px-5">
            {product.description}
          </p>
        ) : null}
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel>
          <PanelHeader title="Barcodes" />
          {variant.barcodes.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5 px-4 py-4 sm:px-5">
              {variant.barcodes.map((barcode) => (
                <li
                  key={barcode}
                  className="bg-surface-muted rounded border px-2 py-1 font-mono text-[12px]"
                >
                  {barcode}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No barcodes recorded.
            </p>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Batches" />
          {variant.batches.length > 0 ? (
            <ul className="divide-border divide-y text-[12.5px]">
              {variant.batches.map((batch) => (
                <li
                  key={batch.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                >
                  <span className="font-mono">{batch.batchNo ?? "batch"}</span>
                  <span className="text-muted-foreground">
                    {batch.expiryDate
                      ? `Expires ${formatDate(batch.expiryDate)}`
                      : "No expiry"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No batches recorded.
            </p>
          )}
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Movement history"
          description="Newest first. + adds stock, − removes it. Each transfer is shown once."
        />
        {movementGroups.length > 0 ? (
          <ul className="grid gap-2.5 p-3 sm:gap-3 sm:p-4">
            {movementGroups.map((group) => {
              if (group.isTransfer) {
                const transfer = summariseTransfer(group.rows);
                const statusTone =
                  transfer.status === "Received"
                    ? "bg-success-soft text-success"
                    : transfer.status === "Partially received"
                      ? "bg-warning-soft text-warning"
                      : transfer.status === "Returned"
                        ? "bg-danger-soft text-danger"
                        : "bg-info-soft text-info";
                const details = [
                  formatDateTime(transfer.latestAt),
                  `${transfer.sent} sent`,
                  transfer.received > 0
                    ? `${transfer.received} received`
                    : null,
                  transfer.batches.length === 1
                    ? `Batch ${transfer.batches[0]}`
                    : transfer.batches.length > 1
                      ? `${transfer.batches.length} batches`
                      : null,
                  transfer.referenceNo,
                ]
                  .filter(Boolean)
                  .join(" · ");

                return (
                  <li
                    key={group.key}
                    className="border-border bg-surface rounded-lg border p-3 sm:p-3.5"
                  >
                    <div className="flex items-start gap-3">
                      <span className="bg-info-soft text-info grid size-9 shrink-0 place-items-center rounded-full">
                        <ArrowLeftRight className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold">
                              Transfer
                            </p>
                            <p className="text-muted-foreground text-[12px]">
                              {transfer.source || "—"} →{" "}
                              {transfer.destination || "—"}
                            </p>
                          </div>
                          <span
                            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${statusTone}`}
                          >
                            {transfer.status}
                          </span>
                        </div>
                        <p className="text-muted-foreground mt-2 text-[11.5px]">
                          {details}
                        </p>
                      </div>
                    </div>
                  </li>
                );
              }

              const movement = group.rows[0];
              const inbound =
                movementDirection(movement.movementType, movement.signedQty) ===
                "in";
              const Icon = inbound ? ArrowDownToLine : ArrowUpFromLine;
              const details = [
                formatDateTime(movement.createdAt),
                movement.batchNo ? `Batch ${movement.batchNo}` : null,
                movement.referenceNo ?? movement.reason,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <li
                  key={group.key}
                  className="border-border bg-surface rounded-lg border p-3 sm:p-3.5"
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`grid size-9 shrink-0 place-items-center rounded-full ${
                        inbound
                          ? "bg-success-soft text-success"
                          : "bg-danger-soft text-danger"
                      }`}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-semibold">
                            {movementTypeLabel(movement.movementType)}
                          </p>
                          <p className="text-muted-foreground text-[12px]">
                            {movementRouteLabel(movement)}
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-baseline gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums ${
                            inbound
                              ? "bg-success-soft text-success"
                              : "bg-danger-soft text-danger"
                          }`}
                        >
                          {inbound ? "+" : "−"}
                          {Math.abs(movement.signedQty)}
                          <span className="ml-0.5 text-[10px] font-medium tracking-[0.08em] uppercase">
                            {inbound ? "in" : "out"}
                          </span>
                        </span>
                      </div>
                      <p className="text-muted-foreground mt-2 text-[11.5px]">
                        {details}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            compact
            title="No movements yet"
            description="Opening stock, receipts and transfers will appear here."
          />
        )}
      </Panel>
    </div>
  );
}
