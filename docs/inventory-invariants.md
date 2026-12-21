# Inventory invariants — TMS Inventory

The rules below are enforced in PostgreSQL, not in the UI. Tests must prove them.
Changing any invariant requires updating this file and the relevant RPC tests.

## Vocabulary

| Term             | Definition                                                                                           |
| ---------------- | ---------------------------------------------------------------------------------------------------- |
| Balance row      | One row per `(variant, location, batch, bin, classification)` with `on_hand_qty` and `reserved_qty`  |
| `on_hand`        | Physical units present at that location/classification (includes reserved units)                     |
| `reserved`       | Units promised to an open document at the **same** location; they remain part of `on_hand`           |
| `available`      | `on_hand(sellable) − reserved`, further restricted to expiry-eligible batches                        |
| `in_transit`     | Units dispatched by a transfer and not yet received/returned; held at the system in-transit location |
| `non_sellable`   | Sum of tester, GWP, sample, damaged, expired and quarantined classifications                         |
| Ledger           | Append-only `inventory_movements` rows; the audit source of truth                                    |
| Transit location | One system `locations` row of type `in_transit`, not assignable to users, hidden from normal pickers |

`reserved` is **not** extra inventory. Available-to-sell is always derived, never stored
as a second physical quantity.

## Balance identity

```sql
CREATE UNIQUE INDEX inventory_balances_identity_idx
  ON inventory_balances (variant_id, location_id, batch_id, bin_id, classification)
  NULLS NOT DISTINCT;  -- PostgreSQL 15+
```

No sentinel rows. `batch_id`/`bin_id` are `NULL` when the product is not batch/bin
tracked. A variant that is batch-tracked must always have a batch on stock movements;
enforced by a check on the movement + batch relation, not by the index alone.

## Invariants

| ID  | Invariant                                                                               | Enforcement                                                                                             |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| I1  | `on_hand = Σ signed_qty` of ledger rows for the same balance key                        | Reconciliation test + `app.assert_balance_consistency` job                                              |
| I2  | `on_hand >= 0` for every balance row                                                    | `CHECK`, guarded `UPDATE … WHERE on_hand_qty + :delta >= 0`, row locks                                  |
| I3  | `0 <= reserved <= on_hand` at the reservation location                                  | `CHECK`, reservation RPC locks the balance                                                              |
| I4  | A posting that makes `available < 0` is rejected                                        | RPC computes availability under lock                                                                    |
| I5  | Ledger rows are immutable and never deleted                                             | No `UPDATE/DELETE` grants; trigger raises on both                                                       |
| I6  | Every stock change and its ledger rows commit in one transaction                        | Single RPC; no independent HTTP writes                                                                  |
| I7  | Internal movements conserve total stock across locations                                | Dispatch/receive/reject ledger groups sum to zero                                                       |
| I8  | Reservations never change `on_hand`                                                     | Separate `stock_reservations` rows; release on dispatch/cancel/expiry                                   |
| I9  | Transfer in-transit equals dispatched − received sellable − received damaged − returned | Per-line status guards and transit balance checks                                                       |
| I10 | Expired batches are ineligible for sellable allocation at posting time                  | Eligibility predicate inside every allocation RPC                                                       |
| I11 | FEFO is deterministic: `expiry_date ASC NULLS LAST, received_at ASC, batch_id ASC`      | Single shared SQL picker function                                                                       |
| I12 | A movement reversal is one-to-one with its original and never edits it                  | `reverses_movement_id` unique, `movement_type='reversal'`                                               |
| I13 | Balance rows are locked in deterministic order                                          | Sort by `(location_id, variant_id, COALESCE(batch_id,'000…'), COALESCE(bin_id,'000…'), classification)` |
| I14 | Missing balance rows are created safely under concurrency                               | `INSERT … ON CONFLICT DO NOTHING` then `SELECT … FOR UPDATE`                                            |
| I15 | Idempotency is scoped to `(actor_scope, operation, key)` with a payload fingerprint     | Private `idempotency_keys` unique constraint; result stored                                             |
| I16 | Money is exact: `NUMERIC(14,4)` unit cost, `NUMERIC(14,2)` totals; no floats            | Column types + rounding rules below                                                                     |
| I17 | Quantities are integers for individually sold units                                     | `integer` columns + `CHECK (qty > 0)` on movements                                                      |
| I18 | Posted stock is never edited; corrections are compensating movements                    | No edit/delete routes; reversal RPC                                                                     |
| I19 | Counts never overwrite balances directly                                                | Count → variance review → approved adjustment RPC                                                       |
| I20 | Every mutation records actor (from auth), reason, reference and audit row               | RPC arguments + `audit_logs` insert in the same transaction                                             |
| I21 | Classification conversions conserve total units                                         | Sellable −q / Tester +q in one ledger group                                                             |
| I22 | Expired/unsellable stock is excluded from availability, reports and FEFO picks          | Shared eligibility view/predicate                                                                       |

## Movement effects

Quantities are positive in the request; the RPC derives the signed effect.

| Movement                           | Source                     | Destination               | Changes total?     |
| ---------------------------------- | -------------------------- | ------------------------- | ------------------ |
| Opening balance / purchase receipt | —                          | location (classification) | ↑ yes              |
| Sale / disposal                    | location                   | —                         | ↓ yes              |
| Purchase return / sales return     | supplier out / customer in | location                  | ± yes              |
| Internal transfer dispatch         | source                     | transit                   | no                 |
| Transfer receipt (sellable)        | transit                    | destination               | no                 |
| Transfer receipt (damaged)         | transit                    | destination (damaged)     | no                 |
| Transfer rejection/return          | transit                    | source                    | no                 |
| Adjustment (+/−)                   | —                          | location (or reverse)     | ± with approval    |
| Classification conversion          | location (sellable)        | location (tester/GWP)     | no                 |
| Reservation / release              | —                          | —                         | no (reserved only) |

Each internal move writes ledger rows with a shared `movement_group_id`; the group's
signed sum must be zero. External moves change only the total.

## Expiry and business date

- `product_batches.expiry_date` is a `date`. Store `timestamptz` for events as UTC.
- Business date is `(now() AT TIME ZONE 'Asia/Kolkata')::date`.
- A batch is sellable when `expiry_date IS NULL` (non-expiring product) or
  `expiry_date >= business_date`. Eligibility is checked at allocation and posting,
  never only by cron.
- Month-only manufacturer labels (`08/2026`) are stored as the **last day of the
  month** in IST (`2026-08-31`) and displayed as `08/2026`. Documented assumption;
  confirm with the business before go-live.
- Minimum shelf-life: a receipt can be rejected if `expiry_date - business_date <
product.min_shelf_life_days` (configurable per product).
- Expiry bands: 180/90/60/30 days and expired. Alerts are advisory; posting rules are
  authoritative.

## Procurement receipts and direct purchase invoices

- Purchase orders never change stock. A goods receipt (`source = 'po_receipt'`)
  or a direct purchase invoice (`source = 'direct_invoice'`) is a document in
  `goods_receipts`; only the idempotent `post_goods_receipt` RPC moves stock.
- Draft direct invoices move no stock; posting writes accepted lines to
  `sellable`, damaged lines to `damaged`, rejected lines to no stock, and applies
  landed cost by value/qty to accepted and damaged units in the same transaction.
  It updates moving-average cost, `price_history`, ledger, status and audit.
- Direct invoices require a supplier invoice number and date. The same supplier
  and normalised invoice number cannot be recorded twice unless the earlier
  direct invoice was cancelled. Draft direct invoices may be cancelled without
  stock movement; posted receipts/invoices are immutable and corrected by a
  purchase return.
- Every purchase return references a posted receipt or invoice and moves stock
  out of its location when posted. Batch-tracked lines must reference an existing
  batch and expire-aware checkout; non-batch lines carry a null batch.
- Direct invoice creation/posting/cancellation require `procurement.receive`;
  creating/posting returns requires `procurement.return`. Location access and
  `procurement.read` are checked in the RPCs and RLS. Browser roles never write
  stock tables directly.

## FEFO / FIFO

- Expiry-tracked products: FEFO with the deterministic order in I11.
- Non-expiring products: FIFO by `received_at`, then `batch_id`.
- Picking strategy does not determine valuation. Valuation is moving weighted average
  (decision D6); cost layers/FIFO valuation are deferred.
- Warehouse batch overrides require permission and a reason; they still reject
  expired stock. POS batch selection does not require override permission: it
  restricts allocation but still rejects expired and reserved stock.

## POS sales and shifts

- One open shift per location (partial unique index on `pos_shifts`), enforced
  by `open_pos_shift`; sales, cash movements and returns reference an open
  shift. `complete_sale`, `void_sale` and `create_sale_return` require it.
- Each location can have several `pos_stations`. A station belongs to exactly
  one active branch/warehouse. Staff unlock a station with its 4-digit passcode;
  the session is bound to that user and station and expires after 12 hours.
  Passcodes are bcrypt hashes in `private.pos_station_secrets`; session tokens
  are stored only as SHA-256 hashes. Five wrong passcodes lock the station for
  five minutes. Station sessions gate every POS mutation (`pos_open_shift`,
  `pos_record_cash_movement`, `pos_close_shift`,
  `pos_complete_sale_with_customer`, `pos_void_sale`,
  `pos_create_sale_return`); the underlying POS RPCs are not executable by
  browser roles. Stations at one location share that location's shift/drawer,
  while each sale records `station_id`.
- `complete_sale` writes the sale, lines, FEFO allocations, tender rows, ledger
  rows and audit row in one transaction. The app calls
  `complete_sale_with_customer`, which checks POS sell permission and location
  access before any customer lookup, resolves an existing customer only within
  the sale location, rejects a duplicate phone, and creates/attaches a location-
  scoped `customers` row (`sales.customer_id`) in the same transaction. Customer
  phone is unique per location when present; browsers can only read customers
  at locations they can access, never write them directly. Active POS staff may
  search customers across locations; `location_id` records the creating branch.
- Catalog preset discounts are optional `preset_discount_percent` values
  (`0–100`, at most two decimals) on brands, categories, products and variants;
  `NULL` inherits, `0` explicitly disables. Resolution is variant → product →
  direct category → brand (no parent-category inheritance).
  `complete_sale` resolves the current preset inside the transaction and treats
  it as the line discount (`round(round(qty × unit_price, 2) × percent / 100,
2)`), stacking with bill/coupon discounts. Callers without `pos.discount`
  must omit line discounts (`FORBIDDEN` if supplied); with permission, an
  omitted discount uses the preset and an explicit value (including `0`)
  overrides it. Completed sales snapshot discounts and are unaffected by later
  catalog changes. Allocation order:
  `expiry_date ASC NULLS LAST, received_at ASC NULLS LAST, batch_id ASC NULLS
LAST, bin_id ASC NULLS LAST, id ASC`; expired batches (`expiry_date <` IST
  business date) are excluded and sellable stock cannot go below `reserved`.
- A POS line may omit `batch_id` for FEFO allocation or name a batch owned by
  the variant. A named batch restricts allocation to that batch (no spilling into
  other batches) and raises `INSUFFICIENT_STOCK` when it cannot cover the line.
  Catalog price is `batch.selling_price -> variant.selling_price ->
product.selling_price -> variant.mrp -> product.mrp`; without a named batch
  the batch price step is skipped. Only a unit price different from the catalog
  price needs `pos.price_override`.
- Line maths: `gross = round(qty × unit_price, 2)`, `net = gross − discount`,
  `taxable = round(net / (1 + gst_rate/100), 2)` when taxed, `gst = net −
taxable`; sale totals are the sum of line values. Tenders may be less than the
  sale total but never more: `paid_total = sum(tenders)`,
  `due_total = grand_total − paid_total`, and
  `paid_total + due_total = grand_total` is a table check. A sale with
  `due_total > 0` requires a customer and cannot be returned until the balance
  is cleared. A blank single tender collects the full total; zero tenders keep
  the sale fully unpaid.
- `void_sale` restores every allocated unit to its original balance key
  (class `expired` if the batch is expired now), writes one-segment reversal
  movements, and is refused once any return exists or once the shift is closed.
- `create_sale_return` refunds `round(line_total × qty / line.qty, 2)` per
  partial return and the exact remainder when the last units are returned;
  refund tenders must equal the refund total; restocked units go back to the
  original batch/bin, to `sellable` or `expired` based on the IST date. Returns
  are blocked while the sale has an outstanding due.
- Expected drawer cash is computed in one helper: opening float + cash sale
  tenders (completed, non-voided) − cash refund tenders + pay-ins − pay-outs,
  rounded to paise. Unpaid balances do not change expected drawer cash. Shift
  summaries report total sales, collected tenders (cash, UPI, card), unpaid
  due, and refunds by tender, so total sales reconcile as collected + unpaid.
  Shifts and cash movements stay writable while a location is frozen so the
  drawer can still be closed. Shift summaries and history also report the
  completed-sale transaction count and quantity sold; closed shifts have a
  read-only printable receipt with sales, tender, unpaid and drawer reconciliation
  totals.

## Valuation and rounding

- `inventory_balances.avg_unit_cost NUMERIC(14,4)` per balance key.
- Receipt: `new_avg = (on_hand*avg + qty*cost) / (on_hand + qty)`, computed in
  `NUMERIC`; if `on_hand = 0`, `new_avg = cost`.
- Adjustments use the current average unless an explicit approved cost is supplied.
- Internal transfer moves value at the source average; destination average is
  recomputed from the received quantity/cost.
- Line value: `round(qty * unit_cost, 2)`. Document value: sum of rounded line values.
  Never round unit cost to 2 dp before multiplying.
- Reports display currency in INR; stored values are currency-agnostic `NUMERIC`.
- Tester/GWP valuation policy is an open question (see plan); until decided, record
  cost and label promotional value separately rather than inventing zero.

## Reservations

- A reservation row holds `(variant, batch?, location, qty, document, expires_at,
status)`. It increments `reserved` at that location only.
- Availability ignores reservations past `expires_at` immediately; a cron sweep marks
  them `expired` and decrements `reserved` (idempotently).
- Dispatch consumes the reservation and releases it in the same transaction as the
  outbound movement. Cancellation releases without moving stock.
- Releasing uses a guarded update; double release is rejected by status transition.

## Concurrency and retries

- Isolation: `READ COMMITTED` plus explicit row locks; document/header row locked
  first, then balances in the deterministic order (I13).
- Two postings for the same balance key serialize on the balance row; the second
  re-checks availability after acquiring the lock.
- Deadlocks (`40P01`) and serialization failures (`40001`) may be retried **only** for
  idempotent operations, up to 3 times with jittered backoff; the same idempotency key
  must be reused.
- Balance creation: insert-if-missing then lock; no `SELECT`-then-`INSERT` races.
- A failed RPC must leave zero partial rows; tests assert this by forcing failures at
  each stage (ledger insert, balance update, audit insert, idempotency insert).

## Idempotency

```text
unique (actor_type, actor_id, operation, key)
payload_hash = sha256(canonical JSON of validated request)
result       = stored response payload (JSONB) + resulting status
```

- On first call: process, then insert the completed record in the same transaction.
- On replay with the same hash: return the stored result without re-applying effects.
- On replay with a different hash: `IDEMPOTENCY_MISMATCH`, no effects.
- Concurrent same-key calls: `INSERT … ON CONFLICT DO NOTHING`, then lock the existing
  row; if it is still in progress, the second waits or returns `CONFLICT` — never
  applies a second effect.
- Keys are supplied by the client for user actions and derived from external event
  ids for integrations. Keys are not reused across operations.

## Stock counts

- A count session records `counted_at` and the actor. Counts **never** write balances.
- Full count: the location is frozen (`locations.inventory_frozen = true`); all stock
  RPCs reject postings there except the count's approved adjustment. Unfreeze after
  reconciliation.
- Cycle count without freeze: variance is recalculated at approval against the current
  balance, and every movement after `counted_at` is shown to the approver. If any
  movement occurred, approval requires explicit acknowledgement.
- Approved variance becomes one adjustment document + ledger rows, linked to the
  session; the ledger history of the original stock remains intact.

## Reconciliation

Balances must equal the ledger. The check joins with `IS NOT DISTINCT FROM` so NULL
batch/bin keys compare, and reports any missing balance row and any negative value:

```sql
select b.variant_id, b.location_id, b.batch_id, b.bin_id, b.classification,
       b.on_hand_qty, coalesce(sum(m.signed_qty), 0) as ledger_qty
from inventory_balances b
left join inventory_movements m
  on m.variant_id   = b.variant_id
 and m.location_id  = b.location_id
 and m.batch_id is not distinct from b.batch_id
 and m.bin_id   is not distinct from b.bin_id
 and m.classification = b.classification
group by 1,2,3,4,5,6
having b.on_hand_qty <> coalesce(sum(m.signed_qty), 0);
```

A nonzero result is a production incident; do not "fix" balances without a reversal
movement and a written reason.

## Test obligations

Each invariant above needs at least one database integration test. Mandatory
concurrency tests: last-unit reservation, duplicate receipt, concurrent missing-balance
receipts, concurrent same-idempotency-key posts, transfer dispatch/receive conservation,
rollback on forced failure, direct Data API write denial, direct RPC location bypass
denial, expired-batch rejection with cron disabled.
