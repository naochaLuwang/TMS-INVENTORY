# Risk register — TMS Inventory

Ranked by expected damage to stock accuracy and business operations. Each risk states
the mitigation and what is still a human decision.

## Critical

### R1 — Double-counting stock across systems (POS / e-commerce / TMS)

Today stock lives in the commerce app (`product_variants.stock`) and a POS ledger.
If TMS also sells/receives before ownership is settled, the same unit can be sold
twice, or one system's sale is invisible to the other.

- Mitigation: no live sync until ownership is decided (B4); integrations start CSV,
  then read-only, then one-writer; every imported quantity carries a source timestamp
  and is labelled as potentially stale; TMS mutations are idempotent and auditable.
- Decision needed: cut-over order, freeze windows and who is authoritative per channel.

### R2 — Historical stock cannot be trusted

The existing system has had stock edits without an append-only ledger and known
reconciliation gaps. Importing `product_variants.stock` as opening balances would
launder unknown errors into TMS.

- Mitigation: opening balances are explicit documents with a counted/declared date,
  reason and approver; never a silent copy. Reconciliation report compares imported
  baseline with the first physical count. No backfill without sign-off.
- Decision needed: who counts/approves opening balances per location.

### R3 — Concurrency errors from multi-call updates

Any implementation that reads stock, then writes via separate HTTP calls will sell
the last unit twice, double a receipt, or leave a reservation orphaned.

- Mitigation: single atomic RPC per operation (see invariants), guarded updates,
  deterministic lock order, idempotency, concurrency tests. Code review must reject any
  stock write composed outside an RPC.

### R4 — Expired cosmetics allocated or sold

Expiry rules enforced only by a nightly job will let an expired batch through after a
missed run or a timezone mistake.

- Mitigation: eligibility predicate inside every allocation/receipt/sale RPC using the
  IST business date; FEFO deterministic; min shelf-life on receipt; quarantine
  workflow; cron only for alerts/sweeps.

### R5 — Privilege escape via Data API or direct RPC

Supabase exposes `public`; a staff JWT or the publishable key could attempt direct
table writes or call an RPC with another location id.

- Mitigation: RLS + revoked write grants on stock tables; RPCs re-check identity,
  permission and location inside the transaction; security-invoker by default,
  security-definer only with fixed `search_path`, narrow grants and checks; explicit
  anonymous/authenticated denial tests; secret key confined to server jobs.

## High

### R6 — Silent valuation and GST errors

Mixing MRP, selling price, purchase cost, tax-inclusive/exclusive amounts and float
maths produces wrong inventory value and margins.

- Mitigation: `NUMERIC` only; moving weighted average documented; landed cost
  allocated explicitly at GRN; reports label the basis; no valuation until receipts
  exist; accounting treatment confirmed before Phase 2 reporting.

### R7 — Transfer leakage in transit

Dispatch without a matching receipt, or a receipt that re-adds without reducing
transit, inflates stock.

- Mitigation: transit is a real balance location; every internal move is a ledger group
  summing to zero; per-line counters (`dispatched = received + damaged + returned +
pending`) enforced in SQL; discrepancies block closure and are surfaced.

### R8 — Reservation leak

Cancelled or abandoned documents keep stock reserved forever, causing phantom
shortages.

- Mitigation: `expires_at` on reservations, lazy eligibility check on every read,
  idempotent sweep via cron, release on dispatch/cancel; reservation never counted as
  physical stock.

### R9 — POS has no usable API

Assuming an integration exists leads to fabricated endpoints and a failed launch.

- Mitigation: capability is unverified (B3); ship imports first; adapter interface with
  a CSV implementation; no invented URLs or credentials; integration status shown
  honestly in the UI.

### R10 — Serverless jobs lose work

In-memory timers/queues on Vercel drop imports, expiry alerts and outbox sends.

- Mitigation: database outbox/job rows with `SKIP LOCKED` claiming, leases, attempt
  counts, dead-letter state, monitoring; Supabase Cron for schedules; bounded batches.

## Medium

### R11 — Location authorisation leaks between branches

A Wangkhei employee reading Thoubal stock or posting a transfer from it.

- Mitigation: `user_locations` + explicit service checks + RLS policies; tests for
  cross-branch reads, RPC calls and file/report access; no location ids trusted from
  the browser without verification.

### R12 — Counts performed while stock moves

Blind counts taken during active receiving/picking produce false variances.

- Mitigation: freeze for full counts; cycle counts compare against current balances and
  require acknowledgement of movements after `counted_at`; approved adjustment only.

### R13 — Cache leakage of private data

Shared CDN/router cache serving one user's stock or another location's report.

- Mitigation: `no-store` for authenticated views, user/location-scoped query keys, no
  shared caching of RPC results, explicit invalidation after commit, tests for
  cross-user cache behaviour.

### R14 — Month-only expiry misread

`08/2026` interpreted as 1 August removes a month of shelf life; interpreted as next
year creates a safety issue.

- Mitigation: store as last day of month IST, display as `MM/YYYY`, document the
  assumption, confirm with the business.

### R15 — Tester/GWP valuation ambiguity

Treating promotional stock as sellable inflates available stock; valuing it at zero
understates inventory value.

- Mitigation: separate classifications, excluded from availability and normal FEFO
  sales; explicit conversion + approval; reporting shows promotional value separately;
  policy decision required.

### R16 — Uncontrolled catalogue imports

Duplicate SKUs/barcodes, wrong category/brand, or imported products going live
accidentally.

- Mitigation: staged import with preview, validation, duplicate detection against SKU
  and all barcode aliases, explicit commit, archived/inactive by default, error report
  with row numbers.

### R17 — Report performance on large history

Full-table scans over movements block the dashboard and time out serverless requests.

- Mitigation: indexes on balance identity, movement `(variant, location, created_at)`,
  document references; server pagination; aggregate/materialised views for reports;
  async exports to Storage; no unbounded client loads.

### R18 — Audit trail gaps

Mutations that skip `audit_logs`, or logs that contain secrets/PII, weaken both
forensics and compliance.

- Mitigation: audit insert inside the same RPC transaction; actor from auth; redacted
  before/after; append-only; review logs for sensitive fields.

## Operational decisions still open

1. Inventory ownership and cut-over sequence (R1).
2. Opening-balance counting and approval (R2).
3. GST treatment and valuation basis (R6).
4. Month-only expiry convention (R14) — proposed: last day of month, IST.
5. Tester/GWP valuation (R15).
6. POS API availability and data export format (R9).
7. Whether any branch may be allowed to override FEFO with a reason (default: no).
