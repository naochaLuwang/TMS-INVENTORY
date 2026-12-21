# ER model — TMS Inventory

Proposed schema, grouped by phase. Mermaid files for review; the authoritative source
will be SQL migrations. Only the listed columns are shown; every table also carries
`created_at timestamptz`, `updated_at timestamptz` where mutable, and audit columns
where noted.

Conventions:

- UUID primary keys (`gen_random_uuid()`), never sequential business ids in URLs.
- Master records are archived (`archived_at`, `status`) rather than deleted once
  referenced.
- Money `NUMERIC(14,4)` unit / `NUMERIC(14,2)` totals. Quantity `integer`.
- `timestamptz` UTC. Dates (`expiry_date`, business dates) as `date`.
- Exposed schema `public` (RLS on every table). Sensitive internals live in schema
  `private` with no Data API exposure.

## Phase 1 — Identity, locations, catalogue, inventory core

```mermaid
erDiagram
  profiles ||--o{ user_roles : has
  roles ||--o{ user_roles : grants
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : grants
  profiles ||--o{ user_locations : assigned
  locations ||--o{ user_locations : scopes

  locations ||--o{ storage_bins : contains
  locations ||--o{ inventory_balances : holds

  brands ||--o{ products : produces
  categories ||--o{ products : classifies
  categories ||--o{ categories : parent_of
  products ||--o{ product_variants : has
  product_variants ||--o{ product_barcodes : identifies
  product_variants ||--o{ product_batches : batches
  products ||--o{ external_product_mappings : mapped

  product_variants ||--o{ inventory_balances : balances
  product_batches ||--o{ inventory_balances : batch_balances
  storage_bins ||--o{ inventory_balances : bin_balances
  product_variants ||--o{ inventory_movements : moves
  product_batches ||--o{ inventory_movements : batch_moves
  locations ||--o{ inventory_movements : at
  product_variants ||--o{ stock_reservations : reserves
  locations ||--o{ stock_reservations : at

  audit_logs }o--|| profiles : actor
```

Key constraints:

- `locations`: `code` unique, `type` in (`warehouse`, `branch`, `receiving_zone`,
  `dispatch_zone`, `quarantine_zone`, `in_transit`), `is_active`, `inventory_frozen`.
  Exactly one `in_transit` system location, not assignable to users.
- `storage_bins`: unique `(location_id, code)`; optional per location.
- `products`: brand, primary category, HSN, GST rate, MRP, default cost, tracking
  flags (`track_batches`, `track_expiry`, `min_shelf_life_days`), status.
- `product_variants`: independently stockable SKU; unique `sku`, shade/colour/size
  attributes, MRP + default cost, status, photo reference.
- `product_barcodes`: unique `barcode` across aliases, `kind` in (`manufacturer`,
  `internal`, `legacy`), many per variant.
- `product_batches`: unique `(variant_id, batch_no)` (or `(variant_id, internal_no)`),
  optional `selling_price`, `manufactured_on`, `expiry_date`, `received_at`,
  supplier reference, original qty.
- `inventory_balances`: unique identity with `NULLS NOT DISTINCT` on
  `(variant_id, location_id, batch_id, bin_id, classification)`; `on_hand_qty >= 0`,
  `reserved_qty >= 0`, `reserved_qty <= on_hand_qty`, `avg_unit_cost >= 0`.
- `inventory_movements`: `movement_type`, `classification`, `signed_qty <> 0`,
  `location_id`, `source_location_id?`, `destination_location_id?`, `batch_id?`,
  `bin_id?`, `reference_type`, `reference_id`, `reference_no`,
  `movement_group_id`, `actor_id`, `reason`, `idempotency_key?`,
  `unit_cost?`, `reverses_movement_id?`. Append-only trigger.
- `stock_reservations`: `(variant_id, location_id, batch_id?, qty, reference_type,
reference_id, status, expires_at)`; status in (`active`, `consumed`, `released`,
  `expired`); partial unique on active document lines to prevent double reservation.
- `audit_logs`: actor, action, entity_type/id, before/after JSONB (redacted), reason,
  correlation id; never updated.

RLS: staff read catalogue within location scope; no direct insert/update/delete on
`inventory_balances`, `inventory_movements`, `stock_reservations` for any role; writes
only through RPCs.

## Phase 2 — Procurement

```mermaid
erDiagram
  suppliers ||--o{ supplier_products : offers
  product_variants ||--o{ supplier_products : supplied_as
  suppliers ||--o{ purchase_orders : receives
  suppliers ||--o{ purchase_requisitions : requested_from

  purchase_requisitions ||--o{ purchase_requisition_items : lines
  purchase_requisitions ||--o| approval_requests : approved_by

  purchase_orders ||--o{ purchase_order_items : lines
  purchase_orders ||--o{ goods_receipts : fulfilled_by
  suppliers ||--o{ goods_receipts : direct_invoice_from
  purchase_orders ||--o{ purchase_returns : returned_by
  goods_receipts ||--o{ purchase_returns : returned_from
  goods_receipts ||--o{ goods_receipt_items : lines
  purchase_returns ||--o{ purchase_return_items : lines
  purchase_order_items ||--o{ goods_receipt_items : received_as
  product_batches ||--o{ goods_receipt_items : creates

  purchase_orders ||--o{ purchase_order_events : history
```

- POs never touch stock. Only a posted receipt calls the stock-posting RPC.
  `goods_receipts.source` distinguishes `po_receipt` from a direct
  `direct_invoice` (no PO), which requires a supplier invoice number/date; those
  are unique per supplier unless the draft direct invoice is cancelled.
- `goods_receipt_items`: ordered/accepted/damaged/rejected quantities, batch fields,
  unit cost, landed-cost share. Partial receipts allowed; PO counters guard over-receipt.
- `purchase_returns` reference a posted receipt/item; batch-tracked lines
  reference batches, non-batch lines leave `batch_id` null. They post a negative
  stock movement.
- `supplier_products`: supplier SKU, last cost, lead time, MOQ; never a stock source.
- Free schemes (12+1, testers, GWP) are receipt lines with explicit `scheme_type` and
  zero/explicit cost, so purchased and promotional units stay distinguishable.

## Phase 3 — Transfers

```mermaid
erDiagram
  stock_transfers ||--o{ stock_transfer_items : lines
  stock_transfer_items ||--o{ transfer_allocations : batches
  stock_transfers ||--o{ transfer_receipts : receipts
  transfer_receipts ||--o{ transfer_receipt_items : lines
  transfer_receipt_items ||--o{ transfer_discrepancies : notes
  stock_transfer_items ||--o{ transfer_discrepancies : notes
  product_batches ||--o{ transfer_allocations : allocates
  stock_reservations ||--o| transfer_allocations : reservation
```

- `stock_transfers`: source/destination location, status lifecycle. Implemented
  (Phase 3, reduced): draft → reserved → in transit → partially received →
  received, plus closed and cancelled. Requested/approved/picking/packed stages are
  deferred. Requires source permission to create/reserve/dispatch, destination
  permission to receive.
- `stock_transfer_items`: one variant + batch per line, with requested, dispatched,
  received, damaged, returned quantities and the source average unit cost captured
  at dispatch. `transfer_allocations` (a line spanning multiple batches) is
  deferred; reservations link through `stock_reservations`
  (`reference_type = 'stock_transfer'`).
- Dispatch: ledger group source → transit, reservation consumed (source −q,
  transit +q, group sums to zero).
- Receipt: transit → destination (sellable or damaged classification), partial
  allowed, over-receipt rejected (transit −r, destination +r, group sums to zero).
- Close: residual transit → source (`transfer_reject`) and a `transfer_discrepancies`
  row is recorded as `open`; never auto-closed.

## Phase 4 — Counts, conversions, replenishment, notifications

Adjustment approval (Phase 4.0), cycle stock counts (Phase 4.1), tester/GWP
conversions (Phase 4.3), the notification centre (Phase 4.4) and replenishment
(Phase 4.5) are built.
`stock_adjustments` + `stock_adjustment_items` hold the submitted document and its
signed lines, and approval state lives on the document (`submitted`, `posted`,
`rejected`). `stock_count_sessions` + `stock_count_items` snapshot expected
quantities, record counted quantities, and link to the one adjustment produced on
approval (`adjustment_id`). The generic `approval_requests` table below remains a
design option for the unbuilt slices, not a built table.

```mermaid
erDiagram
  stock_count_sessions ||--o{ stock_count_items : counted
  stock_count_sessions ||--o| stock_adjustments : may_produce
  stock_adjustments ||--o{ stock_adjustment_items : lines
  stock_conversions ||--o{ stock_conversion_items : lines

  reorder_rules }o--|| product_variants : applies_to
  reorder_rules }o--|| locations : applies_at

  profiles ||--o{ notifications : receives
```

- `stock_adjustments`: location, reason, reference, `requested_by`, status and the
  approve/reject actor + timestamps, `movement_group_id` once posted. Lines are
  `(variant, batch?, bin?, classification, qty_delta, unit_cost)`.
- `stock_count_sessions`: location, status (`counting`, `submitted`, `approved`,
  `cancelled`), started/submitted/approved/cancelled actors + timestamps, notes,
  `cancelled_reason`, and `adjustment_id` once approved. One open count per
  location; approval recomputes variance against current stock and requires an
  acknowledgement when stock moved after `started_at`.
- `stock_count_items`: expected qty snapshot, counted qty, counted_by/at. No
  balance writes; variance is posted only through the linked adjustment.
- `stock_conversions`: sellable → tester/GWP/sample; two ledger rows per item in
  one group, total units and value conserved. Built slice: source is always
  sellable; approval is a separate atomic RPC.
- `reorder_rules`: reorder point and target per `(variant, location)`, unique.
  Suggestions are computed from current available stock, not stored. Acting on a
  suggestion creates a `stock_transfers` request, so `replenishment_requests` is
  not built: the transfer request already carries approval and the stock
  movement.
- `approval_requests` (deferred): a generic configurable approval record was
  considered for PO, adjustment, conversion and transfer; Phase 4.0 stores the
  decision on each document instead and writes `audit_logs`.

## Phase 5 — Integrations and platform

```mermaid
erDiagram
  integration_connections ||--o{ external_product_mappings : maps
  integration_connections ||--o{ integration_events : receives
  integration_connections ||--o{ outbox_events : emits
  attachments }o--|| integration_connections : optional
  profiles ||--o{ audit_logs : acts
  profiles ||--o{ notifications : receives
```

- `integration_connections`: type, name, status, config (non-secret), secret reference.
- `external_product_mappings`: `(connection, external_type, external_id)` unique ↔
  internal entity; needed to map catalogue and variants safely.
- `integration_events`: inbound idempotency `(connection, external_event_id,
payload_hash)` unique, processing state, attempts, error.
- `outbox_events`: durable outbound work, claimed with `SKIP LOCKED`, lease/attempts.
- `attachments`: polymorphic (`entity_type`, `entity_id`) with a check constraint,
  storage path, MIME allowlist, uploader, size; private bucket + signed URLs.
- `private.idempotency_keys`: `(actor_type, actor_id, operation, key)` unique,
  `payload_hash`, `result`, `status`; not exposed by the Data API.
- `notifications`: per-user rows with dedupe key; adapters (email/WhatsApp/push) are
  delivery channels, not sources of truth.

## Table dispositions vs the brief's suggested list

| Suggested                                                                                                                                                                                                                                                                | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `user_locations`                                                                                                                                                                                   | Keep. Minimal RBAC + explicit location scope.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `locations`, `storage_bins`, `brands`, `categories`, `products`, `product_variants`, `product_barcodes`, `product_batches`                                                                                                                                               | Keep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `inventory_balances`, `inventory_movements`, `stock_reservations`                                                                                                                                                                                                        | Keep; add append-only guard, balance identity, deterministic locks.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `inventory_cost_layers`                                                                                                                                                                                                                                                  | **Deferred.** Moving weighted average in v1 (D6); add only if FIFO valuation is required.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| POS: `pos_settings`, `pos_shifts`, `pos_cash_movements`, `pos_stations`, `sales`, `sale_lines`, `sale_line_allocations`, `sale_tenders`, `sales_returns`, `sale_return_lines`, `sale_return_tenders`, `customers`; private `pos_station_secrets`, `pos_station_sessions` | Keep; `sales`/`sale_lines` are immutable snapshots, `sale_line_allocations` link each sold unit to its batch/bin and returned quantity, `sales.paid_total`/`due_total` track partial payment and `sales.station_id` records the terminal; station passcodes and session hashes stay in the private schema; `customers` is CRM data (created at an origin location, searchable across locations by active POS staff), optional `sales.customer_id` links to it while customer name/phone/GSTIN stay snapshotted on the sale; browser writes only `pos_settings` (RLS-gated), all stock/document/customer/station writes via POS RPCs. |
| `suppliers`, `supplier_products`, `purchase_*`, `goods_receipt*`, `purchase_returns*`                                                                                                                                                                                    | Keep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `stock_transfers`, `stock_transfer_items`, `transfer_allocations`, `transfer_receipts`, `transfer_receipt_items`, `transfer_discrepancies`                                                                                                                               | Keep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `stock_count_sessions`, `stock_count_items`, `stock_adjustments`, `stock_adjustment_items`                                                                                                                                                                               | Keep.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `stock_conversions`                                                                                                                                                                                                                                                      | Keep as document + items; implements tester/GWP conversions.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `reorder_rules`, `replenishment_requests`                                                                                                                                                                                                                                | `reorder_rules` kept and built; `replenishment_requests` not built (replenishment reuses `stock_transfers`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `notifications`                                                                                                                                                                                                                                                          | Keep; add dedupe key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `approval_requests`                                                                                                                                                                                                                                                      | Keep as a generic approval record (replaces per-document approval columns).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `audit_logs`                                                                                                                                                                                                                                                             | Keep; append-only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `external_product_mappings`, `integration_connections`, `integration_events`, `outbox_events`, `idempotency_keys`, `attachments`                                                                                                                                         | Keep; `idempotency_keys` in private schema.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

No redundant stock tables: stock is **only** `inventory_balances` + `inventory_movements`
(+ reservations). Document tables never store authoritative balances.
