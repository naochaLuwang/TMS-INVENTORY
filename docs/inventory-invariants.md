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

## FEFO / FIFO

- Expiry-tracked products: FEFO with the deterministic order in I11.
- Non-expiring products: FIFO by `received_at`, then `batch_id`.
- Picking strategy does not determine valuation. Valuation is moving weighted average
  (decision D6); cost layers/FIFO valuation are deferred.
- Manual batch override is allowed only with a permission and a reason; it still
  rejects expired stock.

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
