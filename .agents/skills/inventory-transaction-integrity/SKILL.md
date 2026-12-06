---
name: inventory-transaction-integrity
description: Mandatory rules for atomic stock mutations — single RPC per operation, locking order, idempotency, append-only ledger, reservations, transfers, reversals and concurrency testing. Use for every feature that creates, moves, reserves, adjusts or reverses stock.
---

# Inventory transaction integrity

Mandatory for every stock-changing feature. Also load `retail-inventory-domain` and
`supabase-postgresql`. Read `docs/inventory-invariants.md` first.

## The one rule

One business operation = **one** PostgreSQL transaction = **one** RPC. Never compose a
transaction from independent Supabase HTTP calls, and never write stock from the client.

## RPC contract

Every stock RPC accepts, at minimum: validated quantities, variant/batch/location ids,
document reference, reason, `idempotency_key`, and a canonical `payload_fingerprint`.
The actor and permissions are resolved from the JWT inside the function, never from the
payload.

Inside the transaction, in order:

1. Insert/claim the idempotency record; on conflict compare the fingerprint.
2. Lock the document/header row; validate the state transition.
3. Lock balance rows in deterministic order
   `(location_id, variant_id, COALESCE(batch_id, zero-uuid), COALESCE(bin_id, zero-uuid),
classification)`. Create missing rows with `INSERT … ON CONFLICT DO NOTHING`, then
   `SELECT … FOR UPDATE`.
4. Re-check permissions and location access.
5. Validate availability, expiry eligibility (IST date), minimum shelf life and document
   quantities under lock.
6. Write signed ledger rows (shared `movement_group_id` for internal moves).
7. Update balances with non-negative guarded updates; update reservations/transit.
8. Write document counters, status, audit row and the idempotency result.

Any error rolls back everything. No partial stock state is acceptable.

## Non-negotiables

- `on_hand >= 0`, `0 <= reserved <= on_hand`; availability cannot go negative.
- Reservations never change `on_hand`.
- Dispatch: source −q, transit +q; receipt: transit −r, destination +r (sellable or
  damaged). Group sums to zero.
- Reversal is one-to-one (`reverses_movement_id` unique) and never edits the original.
- Reject reuse of an idempotency key with a different payload (`IDEMPOTENCY_MISMATCH`).
- Retry only `40001`/`40P01`, max 3 attempts with jitter, same key. Never blind-retry a
  non-idempotent call.
- Security-invoker by default. Security-definer requires a dedicated owner, fixed
  `search_path`, schema-qualified objects, narrow `EXECUTE`, revoked `PUBLIC`, and
  explicit identity/permission/location checks.
- No `UPDATE`/`DELETE` grants on ledger/balances/reservations; use a trigger to block
  them even for privileged roles.

## Testing obligations (real PostgreSQL)

- Two concurrent reservations for the last unit: one succeeds.
- Duplicate receipt with the same idempotency key: one stock increase.
- Concurrent first receipts for an absent balance row: exactly one balance row.
- Concurrent same-key different payloads: one applied, one rejected.
- Forced failure at each stage: no partial rows.
- Transfer dispatch/receive/partial/damaged: conservation and transit residual.
- Expired batch rejected with cron disabled.
- Reservation expiry/release returns availability.
- Direct Data API write and direct RPC location bypass denied.
- Reconciliation query returns zero after every scenario.

## Red flags (reject in review)

Read-then-write stock updates, `product_variants.stock`-style counters, UI-side stock
maths, "best effort" multi-step posts, client-generated actor ids, missing idempotency,
unlocked availability checks, balance updates without ledger rows.
