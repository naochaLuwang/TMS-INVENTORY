import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine } from "lucide-react";
import { getCatalogItem } from "@/modules/catalog/server";
import {
  listMovementsForVariants,
  listVariantBalances,
} from "@/modules/inventory/server";
import { listNetworkAvailability } from "@/modules/transfers/server";
import { listLocations } from "@/modules/locations/server";
import { can, canAny, requireCapability } from "@/lib/auth/viewer";
import { istDayKey } from "@/lib/date-range";
import { summariseVariantStock } from "@/lib/stock-view";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import {
  backLinkClass,
  buttonLinkClass,
  secondaryLinkClass,
} from "@/components/shared/form";
import { BatchPriceEditor } from "@/components/shared/batch-price-editor";
import { BarcodeGraphic } from "@/components/ui/barcode";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { SegmentedLinks } from "@/components/ui/segmented-links";
import { EmptyState } from "@/components/ui/empty-state";
import { Stat, StatGrid } from "@/components/ui/stat";
import { StatusBadge } from "@/components/ui/status-badge";
import {
  groupMovements,
  movementDirection,
  movementDocumentHref,
  movementRouteLabel,
  movementTypeLabel,
  summariseConversion,
  summariseTransfer,
} from "@/lib/movements";

export default async function ProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCapability("catalog.read");
  const { id } = await params;
  const item = await getCatalogItem(id);
  if (!item) notFound();

  const { product, variant } = item;
  const canRequest = can(viewer, "transfer.request");
  const canReadStock = can(viewer, "inventory.read");
  const isAdmin = can(viewer, "admin.roles");
  const query = await searchParams;
  const requestedLocation = query.loc;
  const requestedLocationId = Array.isArray(requestedLocation)
    ? requestedLocation[0]
    : requestedLocation;
  const allParam = query.all;
  const showAll =
    isAdmin && (Array.isArray(allParam) ? allParam[0] : allParam) === "1";
  const mtypeParam = Array.isArray(query.mtype) ? query.mtype[0] : query.mtype;
  const movementFilter =
    mtypeParam === "sales" ||
    mtypeParam === "receipts" ||
    mtypeParam === "transfers" ||
    mtypeParam === "adjustments"
      ? mtypeParam
      : "all";
  const canEditBatchPrice = canAny(viewer, [
    "catalog.write",
    "inventory.adjust",
  ]);
  const canReceive = can(viewer, "inventory.receive");
  const locations = isAdmin
    ? (await listLocations()).filter(
        (location) => !location.is_system && location.type !== "in_transit",
      )
    : [];
  const selectedLocation =
    locations.find((location) => location.id === requestedLocationId) ?? null;
  const [movements, balances, networkAvailability] = await Promise.all([
    listMovementsForVariants(
      [variant.id],
      selectedLocation?.id,
      showAll ? null : 200,
    ),
    canReadStock ? listVariantBalances(variant.id) : Promise.resolve([]),
    canRequest
      ? listNetworkAvailability({
          query: variant.sku,
          sourceLocationId: null,
        })
      : Promise.resolve([]),
  ]);
  const today = istDayKey();
  const visibleBalances = selectedLocation
    ? balances.filter((balance) => balance.locationId === selectedLocation.id)
    : balances;
  const balancesByLocation = new Map<string, typeof balances>();
  for (const balance of balances) {
    const rows = balancesByLocation.get(balance.locationId) ?? [];
    rows.push(balance);
    balancesByLocation.set(balance.locationId, rows);
  }
  const availability = networkAvailability.filter(
    (row) => row.variantId === variant.id,
  );
  const overallStock = summariseVariantStock(balances, today);
  const stock = selectedLocation
    ? summariseVariantStock(visibleBalances, today)
    : overallStock;
  const stockByLocation = new Map(
    locations.map((location) => [
      location.id,
      summariseVariantStock(balancesByLocation.get(location.id) ?? [], today),
    ]),
  );
  const batchStockById = new Map<
    string,
    { onHand: number; available: number }
  >();
  for (const balance of visibleBalances) {
    if (
      balance.classification !== "sellable" ||
      balance.locationCode === "IN-TRANSIT" ||
      !balance.batchId
    ) {
      continue;
    }
    const current = batchStockById.get(balance.batchId) ?? {
      onHand: 0,
      available: 0,
    };
    current.onHand += balance.onHand;
    current.available += balance.onHand - balance.reserved;
    batchStockById.set(balance.batchId, current);
  }

  const filteredMovements = movements.filter((movement) => {
    if (movementFilter === "sales") {
      return (
        movement.movementType === "sale" ||
        movement.movementType === "sales_return"
      );
    }
    if (movementFilter === "receipts") {
      return (
        movement.movementType === "purchase_receipt" ||
        movement.movementType === "opening_balance" ||
        movement.movementType === "purchase_return"
      );
    }
    if (movementFilter === "transfers") {
      return (
        movement.movementType === "transfer_dispatch" ||
        movement.movementType === "transfer_receipt" ||
        movement.movementType === "transfer_reject"
      );
    }
    if (movementFilter === "adjustments") {
      return (
        movement.movementType === "adjustment" ||
        movement.movementType === "conversion" ||
        movement.movementType === "disposal" ||
        movement.movementType === "reversal"
      );
    }
    return true;
  });

  const movementGroups = groupMovements(filteredMovements);
  function branchHref(
    locationId?: string,
    all = showAll,
    mtype = movementFilter,
  ) {
    const query = new URLSearchParams();
    if (locationId) query.set("loc", locationId);
    if (all) query.set("all", "1");
    if (mtype !== "all") query.set("mtype", mtype);
    const suffix = query.toString();
    return `/catalogue/${variant.id}${suffix ? `?${suffix}` : ""}`;
  }
  const mrp = variant.mrp ?? product.mrp;
  const cost = variant.defaultCost ?? product.defaultCost;
  const sellingPrice = variant.sellingPrice ?? product.sellingPrice;
  const effectiveSelling = sellingPrice ?? mrp;
  const marginText =
    effectiveSelling != null && cost != null
      ? effectiveSelling > 0
        ? `${formatMoney(effectiveSelling - cost)} (${Math.round(((effectiveSelling - cost) / effectiveSelling) * 100)}%)`
        : formatMoney(effectiveSelling - cost)
      : "—";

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
    { label: "Purchase price", value: cost == null ? "—" : formatMoney(cost) },
    {
      label: "Selling price",
      value: sellingPrice == null ? "—" : formatMoney(sellingPrice),
    },
    { label: "Gross margin", value: marginText },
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
            title={product.name}
            subtitle={variant.sku}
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
              <>
                <Link
                  href={`/catalogue/labels?variantId=${variant.id}`}
                  className={secondaryLinkClass}
                >
                  Print labels
                </Link>
                {canReadStock ? (
                  <Link
                    href={`/stock?view=batches&q=${encodeURIComponent(variant.sku)}`}
                    className={secondaryLinkClass}
                  >
                    View in stock
                  </Link>
                ) : null}
                {canRequest ? (
                  <Link
                    href="/transfers/request"
                    className={secondaryLinkClass}
                  >
                    Request transfer
                  </Link>
                ) : null}
                {canReceive ? (
                  <Link href="/stock/receipt" className={secondaryLinkClass}>
                    Receive stock
                  </Link>
                ) : null}
                {can(viewer, "catalog.write") ? (
                  <Link
                    href={`/catalogue/${variant.id}/edit`}
                    className={buttonLinkClass}
                  >
                    Edit product
                  </Link>
                ) : null}
              </>
            }
          />
        </div>
      </div>

      {isAdmin && locations.length > 0 ? (
        <div className="border-border bg-surface flex flex-wrap items-center gap-2 rounded-lg border p-3">
          <span className="text-muted-foreground px-1 text-[10px] font-medium tracking-[0.08em] uppercase">
            Branch view
          </span>
          <Link
            href={branchHref()}
            aria-current={!selectedLocation ? "page" : undefined}
            className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              !selectedLocation
                ? "border-accent bg-accent-soft text-accent-foreground"
                : "border-border bg-surface hover:bg-surface-muted"
            }`}
          >
            All locations
            <span className="text-muted-foreground ml-1.5 tabular-nums">
              {overallStock.available} avail
            </span>
          </Link>
          {locations.map((location) => {
            const summary = stockByLocation.get(location.id);
            const active = selectedLocation?.id === location.id;
            return (
              <Link
                key={location.id}
                href={branchHref(location.id)}
                aria-current={active ? "page" : undefined}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  active
                    ? "border-accent bg-accent-soft text-accent-foreground"
                    : "border-border bg-surface hover:bg-surface-muted"
                }`}
              >
                <span className="font-mono">{location.code}</span>{" "}
                {location.name}
                <span className="text-muted-foreground ml-1.5 tabular-nums">
                  {summary?.available ?? 0} avail
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}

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
            hint={
              selectedLocation
                ? `Unexpired units at ${selectedLocation.code}`
                : "Unexpired units at your accessible locations"
            }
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
            <div className="space-y-3 px-4 py-4 sm:px-5">
              {variant.barcodes[0] ? (
                <div className="max-w-[240px]">
                  <BarcodeGraphic value={variant.barcodes[0]} />
                </div>
              ) : null}
              <ul className="flex flex-wrap gap-1.5">
                {variant.barcodes.map((barcode) => (
                  <li
                    key={barcode}
                    className="bg-surface-muted rounded border px-2 py-1 font-mono text-[12px]"
                  >
                    {barcode}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-muted-foreground px-4 py-4 text-[12.5px] sm:px-5">
              No barcodes recorded.
            </p>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Batches"
            description={
              selectedLocation
                ? `Stock shown for ${selectedLocation.code}.`
                : "Sellable stock across accessible locations."
            }
          />
          {variant.batches.length > 0 ? (
            <ul className="divide-border divide-y text-[12.5px]">
              {variant.batches.map((batch) => {
                const batchStock = batchStockById.get(batch.id);
                return (
                  <li
                    key={batch.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-medium">
                        {batch.batchNo ?? "batch"}
                      </p>
                      <p className="text-muted-foreground text-[11.5px]">
                        {batch.expiryDate
                          ? `Expires ${formatDate(batch.expiryDate)}`
                          : "No expiry"}
                        {canReadStock
                          ? ` · ${batchStock?.available ?? 0} avail (${batchStock?.onHand ?? 0} on hand)`
                          : ""}
                      </p>
                    </div>
                    {canEditBatchPrice ? (
                      <BatchPriceEditor
                        batchId={batch.id}
                        variantId={variant.id}
                        batchNo={batch.batchNo}
                        currentPrice={batch.sellingPrice}
                        fallbackPrice={effectiveSelling ?? null}
                      />
                    ) : (
                      <span className="shrink-0 text-right font-medium tabular-nums">
                        {batch.sellingPrice == null
                          ? "Default price"
                          : formatMoney(batch.sellingPrice)}
                      </span>
                    )}
                  </li>
                );
              })}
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
          description={
            selectedLocation
              ? `Newest first for ${selectedLocation.code} · ${selectedLocation.name}. ${showAll ? "All movements" : "Latest 200 movements"}.`
              : `Newest first across all accessible locations. ${showAll ? "All movements" : "Latest 200 movements"}.`
          }
          actions={
            <SegmentedLinks
              label="Movement type filter"
              items={[
                {
                  label: "All",
                  href: branchHref(selectedLocation?.id, showAll, "all"),
                  active: movementFilter === "all",
                },
                {
                  label: "Sales",
                  href: branchHref(selectedLocation?.id, showAll, "sales"),
                  active: movementFilter === "sales",
                },
                {
                  label: "Receipts",
                  href: branchHref(selectedLocation?.id, showAll, "receipts"),
                  active: movementFilter === "receipts",
                },
                {
                  label: "Transfers",
                  href: branchHref(selectedLocation?.id, showAll, "transfers"),
                  active: movementFilter === "transfers",
                },
                {
                  label: "Adjustments",
                  href: branchHref(
                    selectedLocation?.id,
                    showAll,
                    "adjustments",
                  ),
                  active: movementFilter === "adjustments",
                },
              ]}
            />
          }
        />
        {movementGroups.length > 0 ? (
          <>
            <ul className="grid gap-2.5 p-3 sm:gap-3 sm:p-4">
              {movementGroups.map((group) => {
                const docHref = movementDocumentHref(group.rows[0]);
                const cardClass = docHref
                  ? "border-border bg-surface hover:border-foreground/25 hover:bg-muted/40 block rounded-lg border p-3 transition-colors sm:p-3.5"
                  : "border-border bg-surface rounded-lg border p-3 sm:p-3.5";

                if (group.isTransfer) {
                  const transfer = summariseTransfer(group.rows);
                  const details = [
                    formatDateTime(transfer.latestAt),
                    transfer.batches.length === 1
                      ? `Batch ${transfer.batches[0]}`
                      : transfer.batches.length > 1
                        ? `${transfer.batches.length} batches`
                        : null,
                    transfer.referenceNo,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  const cardBody = (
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
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            {transfer.sent > 0 ? (
                              <span className="bg-danger-soft text-danger inline-flex items-baseline gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums">
                                −{transfer.sent}
                                <span className="text-[10px] font-medium tracking-[0.08em] uppercase">
                                  out
                                </span>
                              </span>
                            ) : null}
                            {transfer.received > 0 ? (
                              <span className="bg-success-soft text-success inline-flex items-baseline gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums">
                                +{transfer.received}
                                <span className="text-[10px] font-medium tracking-[0.08em] uppercase">
                                  in
                                </span>
                              </span>
                            ) : null}
                            {transfer.status === "Returned" ? (
                              <span className="bg-warning-soft text-warning rounded-full px-2.5 py-1 text-[11px] font-semibold">
                                Returned
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <p className="text-muted-foreground mt-2 text-[11.5px]">
                          {details}
                        </p>
                      </div>
                    </div>
                  );

                  return (
                    <li key={group.key}>
                      {docHref ? (
                        <Link href={docHref} className={cardClass}>
                          {cardBody}
                        </Link>
                      ) : (
                        <div className={cardClass}>{cardBody}</div>
                      )}
                    </li>
                  );
                }

                if (group.isConversion) {
                  const conv = summariseConversion(group.rows);
                  const title = conv.toClassification
                    ? `Converted to ${conv.toClassification}`
                    : "Classification change";
                  const subtitle = [
                    conv.locationName || null,
                    conv.toClassification
                      ? `${conv.fromClassification} → ${conv.toClassification}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  const details = [
                    formatDateTime(conv.latestAt),
                    conv.batchNo ? `Batch ${conv.batchNo}` : null,
                    conv.referenceNo,
                    conv.reason,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  const cardBody = (
                    <div className="flex items-start gap-3">
                      <span className="bg-info-soft text-info grid size-9 shrink-0 place-items-center rounded-full">
                        <ArrowLeftRight className="size-4" aria-hidden />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
                          <div className="min-w-0">
                            <p className="text-[13.5px] font-semibold">
                              {title}
                            </p>
                            <p className="text-muted-foreground text-[12px]">
                              {subtitle || "—"}
                            </p>
                          </div>
                          <span className="bg-info-soft text-info inline-flex items-baseline gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold tabular-nums">
                            {conv.qty}
                            <span className="ml-0.5 text-[10px] font-medium tracking-[0.08em] uppercase">
                              converted
                            </span>
                          </span>
                        </div>
                        <p className="text-muted-foreground mt-2 text-[11.5px]">
                          {details}
                        </p>
                      </div>
                    </div>
                  );

                  return (
                    <li key={group.key}>
                      {docHref ? (
                        <Link href={docHref} className={cardClass}>
                          {cardBody}
                        </Link>
                      ) : (
                        <div className={cardClass}>{cardBody}</div>
                      )}
                    </li>
                  );
                }

                const movement = group.rows[0];
                const inbound =
                  movementDirection(
                    movement.movementType,
                    movement.signedQty,
                  ) === "in";
                const Icon = inbound ? ArrowDownToLine : ArrowUpFromLine;
                const details = [
                  formatDateTime(movement.createdAt),
                  movement.batchNo ? `Batch ${movement.batchNo}` : null,
                  movement.referenceNo ?? movement.reason,
                ]
                  .filter(Boolean)
                  .join(" · ");

                const cardBody = (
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
                            {movementTypeLabel(
                              movement.movementType,
                              movement.referenceType,
                            )}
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
                );

                return (
                  <li key={group.key}>
                    {docHref ? (
                      <Link href={docHref} className={cardClass}>
                        {cardBody}
                      </Link>
                    ) : (
                      <div className={cardClass}>{cardBody}</div>
                    )}
                  </li>
                );
              })}
            </ul>
            {isAdmin ? (
              <div className="border-border border-t px-3 py-2.5 text-right sm:px-4">
                <Link
                  href={branchHref(selectedLocation?.id, !showAll)}
                  className="text-accent text-[11.5px] font-medium hover:underline"
                >
                  {showAll ? "Show latest 200 movements" : "Show all movements"}
                </Link>
              </div>
            ) : null}
          </>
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
