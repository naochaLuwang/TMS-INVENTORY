---
name: system-integration
description: Integration layer for TMS Inventory — e-commerce/POS/HRM adapters, CSV and Excel import, webhooks, idempotent event ingestion, external product mappings, retry queues, reconciliation, credentials and sync monitoring. Use for Phase 5 integrations and any import/export exchange.
---

# System integration

Read `docs/architecture.md` (integration architecture), `docs/risks.md` (R1, R3, R9,
R16) and `docs/er-diagram.md` (Phase 5).

## Hard rules

- Do **not** invent external endpoints, credentials or capabilities. The existing POS
  API is unverified (B3). Start with imports/exports unless a real API is confirmed.
- Do not rewrite or replace the e-commerce, POS or HRM applications.
- Before live sync, inventory ownership must be decided (B4). Until then, imported
  stock/sales are labelled "imported / possibly stale" in the UI.
- All external effects on stock go through the same domain RPCs as the UI. No direct
  table writes, no separate stock logic for integrations.

## Patterns

- Adapter interface per system (`fetchProducts`, `fetchStock`, `pushStock`, ...) with a
  CSV implementation first; API adapters only with verified docs and a sandbox.
- External ids map through `external_product_mappings`
  `(connection, external_type, external_id)`; unknown mappings go to a review queue.
- Inbound events: verify HMAC signature, timestamp/replay window, then dedupe on
  `(connection, external_event_id, payload_hash)`; processing is idempotent and
  retryable.
- Outbound: write an `outbox_events` row in the same transaction as the stock change;
  a worker claims with `SKIP LOCKED`, leases, retries with backoff, records results.
- Imports (CSV/XLSX): stage → validate → preview (rows, errors, duplicates) → explicit
  commit → report. Never auto-activate imported products; archive/inactive by default.
- Reconciliation: periodic comparison of external vs TMS quantities; differences are
  reports and tasks, not silent corrections.
- Credentials: server-side only, per connection, rotatable; log connection/actor but
  never the secret. Least-privilege integration accounts.

## Failure behaviour

- Partial failure must not claim success. Queue retries, surface dead letters, and keep
  the UI honest ("3 of 10 events failed — retry").
- Duplicate deliveries must not duplicate stock effects (idempotency keys derived from
  external event ids).
- If the external system is down, TMS keeps operating; queued outbound work is durable.

## Verification

- Replay the same webhook/event twice → one stock effect.
- Signature/timestamp failures → rejected and logged.
- Import with duplicates/bad rows → staged with a precise error report; nothing
  partially committed.
- Reconciliation report matches expected differences.
- No secrets in logs, responses or client bundles.
