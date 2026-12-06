---
name: supabase-postgresql
description: Supabase and PostgreSQL engineering for TMS Inventory — migrations, constraints, indexes, RLS, roles and grants, RPC functions with safe search paths, locking, query optimisation, migration safety and backups. Use for schema, SQL, RLS or performance work.
---

# Supabase / PostgreSQL

Read `docs/er-diagram.md` and `docs/inventory-invariants.md`. Use official Supabase and
PostgreSQL documentation; do not invent key models or CLI flags.

## Schema and migrations

- SQL files in `supabase/migrations/`, timestamped, committed, authored once (no edits
  to applied migrations; add a new corrective migration).
- Idempotent where practical; wrapped in a transaction; safe to re-run in review.
- Constraints first: `NOT NULL`, `CHECK`, `UNIQUE`, `FOREIGN KEY`. Add indexes for
  every FK used in filters/joins.
- Balance identity uses a unique index with `NULLS NOT DISTINCT` (Postgres 15+).
- Exact types: `NUMERIC` money, `integer` quantities, `timestamptz` events, `date` for
  expiry/business dates. No floats for money.
- Archive master records (`archived_at`/status); never hard-delete referenced rows.
- Separate migration credentials from runtime credentials. Never run destructive DDL on
  production without explicit approval and a backup.

## RLS and privileges

- `ENABLE ROW LEVEL SECURITY` on every exposed table; explicit policies per operation.
- Default deny. Deny direct writes to balances, movements, reservations, audit and
  idempotency tables for all client roles.
- Location-scoped policies use a verified membership check, not client-supplied ids.
- Revoke `PUBLIC` execute on RPCs; grant only to the intended role(s). Runtime user
  calls use the user's JWT so RLS and `auth.uid()` apply.
- Keep secrets/credential tables in a `private` schema with no Data API grants.
- After any grant change, test as `anon`, ordinary staff, manager and admin.

## Functions

- Prefer `SECURITY INVOKER`. If `SECURITY DEFINER` is required: dedicated owner,
  `SET search_path = ''` plus schema-qualified names, explicit permission/location
  checks, narrow `EXECUTE`, no dynamic SQL with user input.
- Return typed rows/JSON; raise stable SQLSTATEs mapped to app errors.
- Lock order deterministic; `SELECT … FOR UPDATE` on document then balances.
- Use advisory locks only for creation races where row locks are impossible.
- Avoid `SECURITY DEFINER` functions that read arbitrary client ids without checks.

## Performance

- `EXPLAIN (ANALYZE, BUFFERS)` before/after; add targeted indexes, not blanket ones.
- Movement queries: index `(variant_id, location_id, created_at)`, `(reference_type,
reference_id)`, `(batch_id, expiry_date)` for FEFO, `(movement_group_id)`.
- Paginate with keysets for large tables; avoid `OFFSET` deep pages in reports.
- Aggregate in SQL; do not pull the ledger into Node for totals.
- Materialised views for expensive reports; refresh strategy documented.
- Watch RLS policy cost on hot paths (wrap `auth.uid()` in a subquery where supported).

## Operations

- Generate types after migrations (`supabase gen types`). Drift is a bug.
- Backups: confirm PITR/backup policy per environment; rehearse restore.
- Test migrations against a disposable database; never against production.
- Document rollback for data migrations; prefer additive/expand-contract changes.

## Verification

- `supabase test db` (pgTAP) for constraints, grants, policies, function behaviour.
- Integration tests on a real PostgreSQL instance for locks and concurrency.
- Re-run migrations twice to prove idempotency.
- Confirm `anon` and authenticated direct writes to stock tables fail.
