# IMPLEMENTATION_PLAN.md

Living plan. Update after every meaningful change. Do not mark work done until its
verification command has actually run.

Status: Phase 1 and Phase 2 complete. Phase 3 (two-phase transfers) built:
transfer documents with reserve → dispatch to in-transit → partial/damaged
receive → close-with-discrepancy and cancel. Database verified by
`supabase/tests/phase3_smoke.sql` (11/11) and `supabase db lint`; app gates
(typecheck, lint, format, unit tests, build) pass. Transfer UI is not yet
browser-tested (Playwright spec updated but not run). Approval/picking/packing
stages, per-line multi-batch allocations and code immutability remain deferred;
the printable transfer challan and discrepancy resolution are built.
Adjustment approval workflow is deferred to Phase 4; pgTAP remains blocked by
missing Docker.
Public self-signup is disabled; staff accounts are admin-created.
Last updated: 2026-12-06.

## Blockers

| ID  | Blocker                                         | Needed for                                                   | Owner action                                                                                                              |
| --- | ----------------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| B1  | ~~Supabase dev project credentials incomplete~~ | Phase 1 migrations, auth, RPC tests, typegen                 | Resolved 2026-12-03: project linked, six migrations pushed, types generated. Secret key is in `.env.local` (server-only). |
| B2  | Docker is not installed on the dev machine      | Only if we switch from cloud dev project to `supabase start` | Install Docker Desktop, or keep using the cloud dev project                                                               |
| B3  | Existing POS API capability is unverified       | Phase 5 POS integration                                      | Confirm with the POS vendor whether an API/export exists; no endpoints are assumed                                        |
| B4  | Inventory ownership transition needs sign-off   | Phase 5 live sync                                            | Decide cut-over order for stock ownership (TMS becomes source of truth) and reconciliation window                         |
| B5  | ~~No application scaffold/dependencies yet~~    | Phase 1                                                      | Resolved 2026-12-03: Next.js 16 + TS + Tailwind 4 scaffold installed                                                      |

Until B1 is resolved, Phase 1 can be written but **not verified** against a database.
Do not report database behaviour as tested in that state.

## Phase 0 — Foundation (complete)

- [x] Inspect workspace and existing `themakeupstore` repository (read-only).
- [x] Create new repository `tms-inventory` (separate from the live commerce app).
- [x] `AGENTS.md` with mandatory engineering rules and skill routing.
- [x] `DESIGN.md` design tokens, components, tables, forms, a11y, mobile workflows.
- [x] `docs/architecture.md`.
- [x] `docs/inventory-invariants.md`.
- [x] `docs/er-diagram.md`.
- [x] `docs/risks.md`.
- [x] `docs/skills-inventory.md`.
- [x] Eleven repository-local skills under `.agents/skills/`.
- [x] `.env.example` with public/server-only separation.
- [x] `.gitignore`.
- [x] `README.md` with setup/verification commands.
- [ ] CI workflow — deferred until `package.json` exists (a workflow that cannot run
      is worse than none). Intended pipeline is documented in `README.md`.
- [ ] `supabase/` project scaffold (`config.toml`, first migration) — Phase 1.
- [ ] Generated TypeScript database types — requires B1.

## Phase 1 — Core inventory MVP (next)

Goal: a real vertical slice on real auth and real Postgres: sign in → create location
→ create/import products and variants/barcodes → create batch → opening stock →
receive → see balances and movements → approved adjustment.

### 1.1 Scaffold and toolchain

- [x] `pnpm init` in this repo; Node 24, pnpm 9.
- [x] Install Next.js 16 (App Router) + React 19 + TypeScript strict.
- [x] Tailwind CSS 4 + Lucide + `cn`; Vitest, ESLint, Prettier, Playwright.
      shadcn/ui primitives deferred until the first screen needs them.
- [x] `src/` module layout from `docs/architecture.md`; server-only boundaries
      (supabase browser/server clients added).
- [x] `.github/workflows/ci.yml`: install → lint → format:check → typecheck → unit
      tests → build (DB/Playwright jobs added when services exist).
- [x] `supabase init`; env wiring (URL + publishable key verified reachable).
- [ ] `supabase link` + first migration push — blocked on database password (B1).
- [x] Verify: `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`,
      `pnpm build` — all pass on 2026-12-03.

### 1.2 Database foundation

- [x] Migration 1: extensions, helper schema `app` (private), `updated_at` trigger,
      `audit_logs`, `idempotency_keys` (private).
- [x] Migration 2: locations, storage_bins (optional per location), profiles,
      roles/permissions/user_roles/user_locations.
- [x] Migration 3: brands, categories, products, product_variants, product_barcodes,
      product_batches.
- [x] Migration 4: inventory_balances, inventory_movements, stock_reservations with
      constraints, indexes, append-only guard, NULLS NOT DISTINCT balance identity.
- [x] RLS policies + grants: read-only catalogue for staff with location scope; no
      direct writes to ledger/balances/reservations; private schema not exposed.
- [x] Opening-balance, purchase-receipt, adjustment, reservation/release RPCs.
- [x] Generate `src/types/database.ts`.
- [ ] pgTAP tests: constraints, grants, RLS, append-only, balance identity. Blocked on
      Docker/local pgTAP. Interim: `supabase/tests/phase1_smoke.sql` (10 assertions)
      ran green against the dev project.
- [x] Verify: `supabase db push` on dev project and `supabase db lint` clean; typegen
      generated. `supabase test db` not run (no Docker).

### 1.3 Auth and access

- [x] Supabase SSR client (browser/server), verified claims, `src/proxy.ts` session
      refresh; server-side user resolution for every request.
- [x] Sign-in page; `(dashboard)` route group protection; sign-out; `/auth/callback`
      for invite/recovery links.
- [x] Profile auto-created for admin-created users (`on_auth_user_created` trigger).
      Public self-signup disabled in `supabase/config.toml`; remote project must be
      set the same way in the dashboard.
- [x] Role/location permission helpers (`requirePermission`,
      `requireLocationAccess`) backed by `public.has_permission` /
      `public.has_location_access`; RLS already enforces the same rules. Denial
      checks pass in the DB smoke suite.
- [x] Audit actor resolved from auth context (`app.actor_id()`), never payload.
- [ ] Service-level authorisation tests (added with the first domain services).

### 1.4 Server layer

- [x] Domain services per module (`locations`, `catalog`, `inventory`); Zod schemas
      shared with forms.
- [x] Typed `AppError` + DB error mapping, correlation IDs, structured JSON logs
      (`runOperation`).
- [x] Server Actions call the same services as the `GET /api/v1/locations` Route
      Handler.
- [x] Idempotency keys generated per stock mutation and passed to the RPC. Header-based
      keys deferred until API mutations exist.

### 1.5 UI (vertical slice)

- [x] App shell per `DESIGN.md`; Overview with real counts only.
- [x] Sidebar navigation; list pages with tables and an "Add" button that opens a
      dedicated form page (locations, products, variants, stock postings, transfers).
- [x] Product-centric catalogue: product list/detail, multiple variants per product,
      add variant with barcode + first batch.
- [x] Catalogue edit: item (SKU) and product details, add barcode, add batch.
      Catalogue is flattened — every SKU is presented as a product (one variant per
      product row in the database); the variant hierarchy is not exposed in the UI.
- [x] CSV/XLSX import with preview, validation, duplicate detection, error report
      (`/catalogue/import`, `xlsx` parser, `importCatalogItems` service).
- [x] Stock overview (location-filtered, batch-aware) and movement history.
- [x] Opening stock, manual receipt, adjustment (reason required) as separate pages.
- [x] Transfers: `post_transfer` RPC writes paired dispatch/receipt ledger rows with
      source/destination in one transaction; transfer list via `transfer_log` view.
      Product detail shows dated movement history including `From → To`.
      Note: immediate single-step transfer; superseded by the Phase 3 document
      flow (the RPC is retained for compatibility).
- [ ] Adjustment approval workflow (Phase 4) — current adjustment posts immediately.
- [x] Barcode scanning baseline: manual entry, keyboard-wedge (Enter), and camera via
      the native `BarcodeDetector` API (no extra dependency; unsupported browsers get
      a manual-entry fallback). Used on stock postings and transfers.
- [x] Real loading/error/empty states; keyboard-accessible native controls.

### 1.6 Verification

- [x] Unit tests: schema parsing, import rows, adjustment guards, DB error mapping,
      FEFO ordering (`tests/unit`, 21 tests).
- [x] DB integration tests: 17 assertions in `supabase/tests/phase1_smoke.sql` via
      `psql`, plus `supabase/tests/concurrency.sh` (last-unit reservation race,
      duplicate receipt idempotency) against the real database.
- [x] Playwright committed suite (`tests/e2e`, 5 tests): auth redirect/sign-in/out,
      catalogue + edit + barcode + opening stock + transfer + product movement
      history, CSV import with duplicate rejection, responsive overflow checks.
- [x] Rendered pages checked at 390/768/1440px (`responsive.spec.ts`).
- [x] `lint`, `format:check`, `typecheck`, `test`, `build` reported with output.

## Phase 2 — Procurement

Suppliers → requisitions → approvals → purchase orders → GRNs (partial, quality) →
purchase returns → landed cost → price history → supplier performance.
No inventory increase from POs; only posted GRNs. Weighted-average cost update on
receipt (see decision D6).

- [x] Schema + RLS + permissions migrations (`20261203001300`–`01500`).
- [x] Atomic RPCs: requisition/PO create+transition, GRN create+post, return
      create+post, with idempotency, locking, over-receipt/over-return guards.
- [x] Accepted → `sellable`, damaged → `damaged`; landed cost allocation by value
      or qty; weighted-average cost and `price_history` from accepted receipts.
- [x] Server layer (`src/modules/procurement/*`) and procurement UI pages.
- [x] Idempotent replay returns stored result regardless of advanced state
      (forward fix `20261203001600`).
- [x] DB smoke `phase2_smoke.sql` 15/15; `supabase db lint` clean; unit tests pass.
- [ ] Playwright coverage for procurement screens (deferred).
- [ ] Supplier performance metrics (deferred to Phase 5 reporting).

## Phase 3 — Transfers and warehouse operations

Reservations → picking → packing → dispatch → in-transit → receive/discrepancy →
close. Source/destination conservation, damaged routing, printable challans/pick
lists/labels, bins and putaway. Discrepancies stay visible until reconciled.

Built (scope reduced to the conservation-critical flow):

- [x] Tables: `stock_transfers`, `stock_transfer_items`, `transfer_receipts`,
      `transfer_receipt_items`, `transfer_discrepancies`; RLS + read grants.
- [x] Single system `in_transit` location seeded; hidden from pickers.
- [x] RPCs: `create_transfer` (draft), `reserve_transfer` (reserved_qty only),
      `dispatch_transfer` (source → transit, consumes reservation),
      `receive_transfer` (partial, sellable/damaged), `close_transfer` (residual
      returned to source + open discrepancy), `cancel_transfer` (releases).
- [x] Idempotent replay returns the stored result after the state advanced;
      over-receipt rejected; each internal movement group nets to zero.
- [x] DB smoke `phase3_smoke.sql` 11/11; `supabase db lint` clean.
- [x] UI: transfer list, draft form (multi-line, barcode scan), detail with
      reserve/dispatch/receive/close/cancel and discrepancy display.
- Decision: approval/picking/packing requested-approved states deferred; the core
  flow starts at `draft` and jumps to `reserved`. One batch per line; the
  `transfer_allocations` table is deferred until a line can span batches.
- [x] Printable transfer challan at `/transfers/[id]/challan` (print stylesheet,
      dispatched/received signature blocks) linked from the transfer detail page.
- [x] Discrepancy resolution: `resolve_transfer_discrepancy` RPC + service + Server
      Action + inline resolution form on the transfer detail page.
- [ ] Pick list / carton labels, bins and putaway — deferred with the packing stage.
- Note: the old immediate `post_transfer` RPC and its server/UI helpers are
  retained (unused by the new UI) for compatibility; remove once no caller needs
  the single-step transfer. Stock already moved through it is listed read-only
  under "Single-step transfers" on `/transfers`, so ledger history is never
  hidden by the document flow.

## UI redesign (foundations complete)

Scope agreed 2026-12-06: refresh the design system and app shell, then the eight
highest-traffic screens, before Phase 4 features are built on top. Pointer and
phone are treated as equal targets on every redesigned screen.

- [x] Design tokens: surface ramp, brand tint scale (success/warning/danger/info
      soft), Geist Sans + Geist Mono via `next/font`, accent focus ring,
      reduced-motion and print rules.
- [x] Shared primitives in `src/components/ui/`: `PageHeader`, `Panel` +
      `PanelHeader`, `StatusBadge` (status → labelled tone), `DataTable`
      (dense desktop table and mobile cards from one column spec), `Stat` +
      `StatGrid`, `EmptyState`.
- [x] Shell: grouped sidebar with icons and an accent active marker, sticky top
      bar with a ⌘K command palette, mobile bottom tab bar with a "More" sheet.
- [x] Screens rebuilt: Overview (action dashboard from real queries), Stock,
      Products, Product detail, Transfers, Transfer detail, Procurement hub and
      the opening/receipt/adjustment forms.
- [x] Remaining screens migrated to the same primitives: requisitions,
      purchase orders (list, detail, receive), goods receipts (list, detail),
      purchase returns, suppliers, locations, catalogue new/edit, import,
      printable challan, transfer form, sign-in, and the route error/loading
      states. No page still uses the old `bg-surface rounded-md border` panel.
- [x] Overview dashboard: IST date filter (today / 7 / 30 / 90 days) driving a
      ledger-flow column chart, movement mix, value by location and four exception
      insights (expired stock, expiry within 30 days, stalled transfers, idle stock).
      Eight KPI figures cover availability, reservations, in-transit stock, value,
      expiry at risk and period in/out/net. Balance metrics are labelled as a current
      snapshot; inbound/outbound totals exclude internal transfers so they equal the
      real change in owned stock. Charts are server-rendered — no chart dependency
      added. Flow is read from at most the latest 2,000 ledger rows per period and
      says so when the cap is hit.
- [ ] Visual check at 390/768/1440 px not run (Playwright still pending).

## Phase 3.5 — Role-based inter-branch transfer requests (planned, not built)

Goal: a branch employee can see what other branches and warehouses hold and ask for
stock; only a manager who controls the source stock can approve it.

### Already exists — reuse, do not rebuild

- Lifecycle and approval stages: `draft → requested (submit) → approved (approve) →
picking (reserve) → packed (pack) → in_transit → partially_received/received →
closed`, plus `cancelled`. `transition_transfer` implements submit/approve/reject/
  pack with idempotency, `FOR UPDATE` and audit rows; reject requires a reason.
- `reserve_transfer` only runs from `approved`, so approving reserves nothing and
  dispatch stays the only stock movement in the flow.
- RLS already scopes `stock_transfers` to the source **or** destination location, so a
  requester at the destination can see their own request.

### Gaps

| #   | Gap                                                                                                                                                        | Consequence today                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| G1  | `create_transfer` requires `inventory.transfer` **and** location access on both source and destination; `branch_associate` has neither for another branch. | No employee can request stock from another location.                     |
| G2  | `transition_transfer` checks only `inventory.transfer` + source access for every action.                                                                   | Requester and approver are the same permission; no separation of duties. |
| G3  | `inventory_balances` is readable only for assigned locations.                                                                                              | Nobody can see what other branches hold, so a request cannot be sized.   |
| G4  | The transfer form needs a source the user already controls.                                                                                                | There is no request screen at all.                                       |

### Design

1. **Permissions** (one additive migration): `transfer.request` (raise a request naming
   another location as source) and `transfer.approve` (approve/reject a request whose
   source you control). `inventory.transfer` stays the source-side execution right
   (reserve, pack, dispatch). Mapping: `transfer.request` → branch_associate,
   branch_manager, warehouse_associate, warehouse_manager, inventory_manager;
   `transfer.approve` → branch_manager, warehouse_manager, inventory_manager; owners and
   super admins pass through `has_location_access`.
2. **New RPC `request_transfer(p_payload, p_idempotency_key)`**: requires
   `transfer.request` + destination access; source must be an active `branch` or
   `warehouse` (never `in_transit`, a zone or the same location); inserts the document in
   `requested` (requester is `created_by`), validates each variant, writes
   `transfer.requested` to `audit_logs`. No balance or ledger rows. A separate RPC is
   preferred over relaxing `create_transfer` because it keeps the existing
   both-ends-owned path unchanged and makes the cross-location path auditable by
   construction.
3. **`transition_transfer` permission split** (same signature): `submit` needs
   `transfer.request` or `inventory.transfer`; `approve`/`reject` need
   `transfer.approve` + source access; `pack` needs `inventory.transfer` + source access.
4. **Cross-location visibility RPC `list_network_availability(p_query, p_location_id)`**:
   `security definer`, fixed `search_path`, `EXECUTE` to authenticated only, requires
   `transfer.request`; returns location code/name/type, variant SKU/name and
   `available = on_hand - reserved` for `classification = 'sellable'`, excluding
   `IN-TRANSIT`; omits unit cost, batches and actor data. A `security_invoker` view plus
   a permissive balances policy was rejected: it would expose cost and batch detail to
   every branch and widen RLS permanently.
5. **Screens**: `/transfers/request` (source picker, SKU search with availability at the
   chosen source, lines, reason); an "Awaiting approval" filter on `/transfers` for
   holders of `transfer.approve`; Approve/Reject on transfer detail for source approvers
   (reject already requires a reason); a "Stock across locations" panel on product
   detail; one dashboard "Needs attention" row when requests await the viewer's
   approval.
6. **Optional**: `stock_transfers.approved_by` / `approved_at` columns for the detail
   page. Skip them unless the UI needs them — `audit_logs` already records actor, action
   and reason.

### Decisions needing sign-off

| #   | Question                                    | Recommendation                                                                                        | Why                                                                                   |
| --- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| D1  | Who approves a request?                     | **Decided 2026-12-07:** holder of `transfer.approve` at the source location; owner/super admin global | The location giving up the stock carries the risk and the availability check.         |
| D2  | Exact quantities across branches, or bands? | **Decided:** exact available quantity, never unit cost                                                | Needed to size a request; cost stays private to the owning location.                  |
| D3  | Reserve stock at approval?                  | **Decided:** no — reserve stays at picking                                                            | Approval-time reservations need the reservation expiry sweep that does not exist yet. |
| D4  | May any branch request from any location?   | **Decided:** yes, any active branch or warehouse                                                      | Add a location-group filter only when branches are actually grouped by ownership.     |
| D5  | Who sees a request?                         | **Decided:** source and destination, as RLS already does; the approver sees requester and reason      | The requester needs status; the source needs the queue.                               |

### Verification for the phase

- Allowed/denied matrix: branch associate can request and cannot approve; branch manager
  approves only where they hold source access; an in-transit or same-location source is
  rejected.
- Stock is untouched by request and approval (`on_hand_qty` and `reserved_qty` identical
  before and after); only dispatch moves stock.
- Two requests for the last unit can coexist; the second reserve fails cleanly with
  `INSUFFICIENT_STOCK` and the document stays `approved` with a cancel path.
- Audit rows for request/approve/reject; idempotent replay returns the same result; UI
  has real loading/empty/denied states and is keyboard operable.

### Size

Permissions + `request_transfer` ≈ 1 day; approval split + availability RPC ≈ 1.5 days;
request screen ≈ 2 days; approval queue, detail actions and dashboard row ≈ 1 day; tests
(SQL matrix, Vitest, one Playwright path) ≈ 1.5 days; docs ≈ 0.5 day. Roughly 7 working
days, database first so the rules are tested before any screen is built.

## Phase 4 — Inventory control

Stock counts (full/cycle/blind, freeze policy), expiry dashboards and quarantine,
tester/GWP conversions with approval, replenishment rules and requests, notification
centre and approval inbox.

## Phase 5 — Reporting and integrations

Reports (stock, movement, valuation, ageing, expiry, low/out/dead/slow/fast, turnover,
shrinkage, audits, transfers, suppliers, tester/GWP) with export; e-commerce/POS/HRM
adapters (CSV first, API only after verification), mapping, outbox, retries,
reconciliation. Sales-dependent metrics labelled incomplete until sales data exists.

## Phase 6 — Production hardening

Security audit (anonymous/authenticated direct access, RPC bypass, CSRF, uploads),
concurrency and load tests, accessibility, backups/restore drill, observability,
deployment/rollback runbook, readiness review.

## Acceptance scenarios → phase

| #   | Scenario                                                      | Phase                      |
| --- | ------------------------------------------------------------- | -------------------------- |
| 1   | Two users reserve the last unit; one succeeds                 | 1 (RPC) / 3 (transfer use) |
| 2   | Same receipt submitted twice; stock increases once            | 1                          |
| 3   | PO partially received across GRNs                             | 2                          |
| 4   | Transfer reserve → dispatch → receive                         | 3                          |
| 5   | Partial transfer receipt with missing quantity                | 3                          |
| 6   | Damaged transfer items become non-sellable                    | 3                          |
| 7   | Expired batches cannot be allocated                           | 1 (allocation) / 3         |
| 8   | FEFO selects the right batch                                  | 1                          |
| 9   | Cancelled reservations release stock                          | 1                          |
| 10  | Approved adjustment preserves history                         | 1                          |
| 11  | Reversal compensates original movement                        | 1                          |
| 12  | Branch employee cannot access another branch                  | 1                          |
| 13  | Replayed integration event does not deduct twice              | 5                          |
| 14  | Balances reconcile with the ledger                            | 1                          |
| 15  | Count handles concurrent movements                            | 4                          |
| 16  | Failed transaction leaves no partial balances                 | 1                          |
| 17  | Direct Data API writes to ledger/balances fail                | 1                          |
| 18  | Direct RPC call cannot bypass location permission             | 1                          |
| 19  | Concurrent same-key posts once; different payload rejected    | 1                          |
| 20  | Cached data cannot leak across users/locations                | 1                          |
| 21  | Expired batch rejected before the cron runs                   | 1                          |
| 22  | Concurrent first receipts for a missing balance row reconcile | 1                          |

## Architectural decisions (ADR-lite)

| ID  | Decision                                                                            | Why                                                                                                                   |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| D1  | Separate repository/app from `themakeupstore`                                       | Live commerce must not be modified; independent deploy and data                                                       |
| D2  | Modular monolith, one Next.js app                                                   | No microservice need; shared transaction boundary and types                                                           |
| D3  | Supabase JS + RPC only; no ORM                                                      | Atomic SQL is the requirement; an ORM adds a second transaction model                                                 |
| D4  | One atomic RPC per stock operation                                                  | Prevents partial stock state and HTTP-composed transactions                                                           |
| D5  | Append-only signed ledger + guarded balances                                        | Auditability and reconciliation; corrections via reversals                                                            |
| D6  | Valuation: moving weighted average per SKU×location                                 | Simple, consistent, no cost-layer complexity in v1; `inventory_cost_layers` deferred until FIFO valuation is required |
| D7  | Physical picking: FEFO for expiring stock, FIFO otherwise                           | Shelf-life safety; valuation stays independent                                                                        |
| D8  | Integer quantities, `NUMERIC` money, UTC timestamps, IST business date              | Exactness and correct expiry/day boundaries                                                                           |
| D9  | Balance identity via unique index with `NULLS NOT DISTINCT`                         | Postgres 15+; avoids sentinel rows for optional batch/bin                                                             |
| D10 | RBAC via tables (roles, permissions, role_permissions, user_roles) + user_locations | Configurable approvals and location scope without code changes                                                        |
| D11 | Idempotency records in private schema, scoped to actor + operation                  | Replay-safe mutations; not exposed via Data API                                                                       |
| D12 | Expiry eligibility checked in every allocation RPC, cron only for alerts            | Correctness cannot depend on a scheduled job                                                                          |
| D13 | Cloud dev Supabase project; Docker local stack optional                             | Docker absent; project isolation still required                                                                       |
| D14 | Sales-dependent reporting marked incomplete until integration data exists           | No fabricated metrics                                                                                                 |

## Open questions (do not guess)

- Exact GST treatment and whether purchase cost is tax-inclusive (accounting).
- Whether MRP vs selling price vs landed cost drives valuation displays.
- Month-only expiry labels: interpret as last day of month in IST? (proposed: yes)
- Which existing system owns stock at cut-over, and the reconciliation window.
- Whether testers/GWP are valued at cost or zero for reporting.
