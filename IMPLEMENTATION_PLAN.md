# IMPLEMENTATION_PLAN.md

Living plan. Update after every meaningful change. Do not mark work done until its
verification command has actually run.

Status: Phase 1, Phase 2 and Phase 3 (two-phase transfers) complete. Phase 3.5
(role-based inter-branch transfer requests), Phase 3.6 (admin console), Phase
3.7 (single-location accounts and strict location isolation), Phase 3.8
(role-aware access and navigation) and Phase 3.9 (destination transfer receiving)
are built: request
→ approve/reject → reserve → pack → dispatch → receive, plus staff provisioning
from `/admin` for owners/super admins. Phase 4.0 (stock adjustment approval) is
built: submit → approve/post or reject, with the direct posting path closed to
clients. Phase 4.1 (cycle stock counts) is built: snapshot → count → submit →
approve (variance posted as one adjustment) or cancel. Phase 4.2 (expiry
dashboard, quarantine, release and disposal) is built. Phase 4.3 (tester/GWP/
sample conversions with approval) is built. Phase 4.4 (notification centre and
approval inbox) is built. Phase 4.5 (replenishment: reorder rules, suggestions
and transfer requests raised from them) is built. Phase 5 started: the reporting
slice (stock valuation and movement history with CSV/XLSX export) is built;
integrations are not started. Procurement includes direct purchase invoices
without a PO: draft create/cancel plus atomic post via the shared receipt RPC,
supplier invoice duplicate guard (unique per supplier unless cancelled), batch
selection/price history, and direct-invoice purchase returns including
non-batch lines. Native POS (Phase 5.3) is built: per-location
shifts with opening float, cash movements and close reconciliation; FEFO
checkout with GST-inclusive line maths, split tenders, permission-gated
discounts and price overrides; printed receipts; void and prorated returns
with restocking; POS permissions, RLS and receipt settings; location-scoped
customers saved for CRM and searchable/creatable from POS billing, passcode-
gated POS stations sharing a location drawer, partial/unpaid sales with a
tracked due balance, and optional per-batch selling prices with batch selection
at POS scanning, and configurable brand/category/product/variant preset
discounts applied automatically as line discounts. Verified by
`supabase/tests/pos_smoke.sql` (118/118).
Database verified by
`supabase/tests/phase35_smoke.sql` (15/15), `phase3_smoke.sql` (14/14),
`phase37_location_scope.sql` (4/4), `phase38_transfer_receive.sql` (6/6),
`phase4_admin_smoke.sql` (11/11), `phase4_adjustment_approval.sql` (17/17),
`phase4_stock_count.sql` (17/17), `phase4_quarantine.sql` (22/22),
`phase4_conversions.sql` (19/19), `phase4_notifications.sql` (11/11),
`phase4_replenishment.sql` (16/16), `purchase_invoices_smoke.sql` (11/11) and
`phase1_smoke.sql` (17/17) against the dev project; `supabase db lint`
clean; app gates (typecheck, lint, format,
unit tests, build) pass. Transfer and admin screens are not yet browser-tested
(Playwright still pending).
Adjustment approval, cycle counts, expiry/quarantine, tester/GWP conversions,
the notification centre and replenishment are done. Full-count location freeze
and blind count entry remain deferred. pgTAP remains blocked by missing Docker.
Public self-signup is disabled; the first owner is bootstrapped in the Supabase
Dashboard, then staff accounts are created from the admin console.
Last updated: 2026-12-20 (staff usernames and password reset added).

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
- [x] Product-centric catalogue flattened to one product = one SKU (Phase 1.7):
      one product per catalogue row, a single product/SKU details form, barcode
      and batch panels, and no add-variant or SKU-level status UI.
      `update_catalog_item` saves the product and its SKU in one transaction;
      a unique index enforces one SKU per product; `create_product_variant` is
      dropped. A backfill created the SKU for the product that lacked one.
- [x] Catalogue management (Phase 1.6/1.7): `/catalogue` has one flat Products
      table (no tabs or grouping), URL-driven search over SKU/product/shade/
      size/barcode, brand, category, status and tracking filters, 25-row paging,
      row edit links, MRP and batch/barcode summaries, per-product stock totals
      (inventory-permission gated) and Brand/Category columns with filters.
      Archive/restore via `set_catalog_status` RPC (blocked while stock, active
      reservations or open transfers exist; product archive/restore cascades to
      its SKU). Archived items are hidden by the default active status filter.
      `listCatalogView` is the lean list query; `listCatalog` stays for stock
      option pickers. Import creates one product per row and rejects duplicate
      product names, SKUs and barcodes instead of merging into an existing
      product.
- [x] CSV/XLSX import with preview, validation, duplicate detection, error report
      (`/catalogue/import`, `xlsx` parser, `importCatalogItems` service).
- [x] Stock overview (location-filtered, batch-aware) and movement history.
      Product movement history shows signed transfer directions; external legs
      are shown once per reference and internal in-transit location legs hidden.
- [x] Opening stock, manual receipt, adjustment (reason required) as separate pages.
- [x] Transfers: `post_transfer` RPC writes paired dispatch/receipt ledger rows with
      source/destination in one transaction; transfer list via `transfer_log` view.
      Product detail shows dated movement history including `From → To`.
      Note: immediate single-step transfer; superseded by the Phase 3 document
      flow (the RPC is retained for compatibility).
- [x] Adjustment approval workflow (Phase 4.0): create → submit → approve/post or
      reject. The direct posting RPC is closed to clients.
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
- [x] Atomic RPCs: requisition/PO create+transition, GRN/direct purchase invoice
      create+post, return create+post, with idempotency, locking,
      over-receipt/over-return and duplicate supplier-invoice guards.
- [x] Direct purchase invoices (no PO): draft create/cancel, atomic post through
      the shared receipt engine, supplier invoice number/date, duplicate guard,
      batch/expiry, landed cost and price history; direct invoice returns,
      including non-batch products. Verified by `purchase_invoices_smoke.sql`
      (11/11) and unit tests.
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
- Note: the old immediate `post_transfer` RPC and its DB view remain retained
  for compatibility; their unused server/UI helpers were removed. Stock already
  moved through it remains in the ledger but is no longer listed on `/transfers`.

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
      added. Flow is read from at most the latest 2,000 ledger rows per period and says so when the cap is hit.
- [x] Stock screen rebuilt for catalogue scale: URL-driven search (SKU, product or
      shade), a location filter and three views — by product (one row per product with
      every location combined, sorted by value at cost), by batch, and movements —
      each paged at 25 rows with server-rendered pagination. Balances are read in
      pages up to 5,000 rows instead of being silently cut at 200, and both screens
      say when that cap is hit. Ledger search and paging run in SQL, so a long history
      is not read to show one page.
- [ ] Visual check at 390/768/1440 px not run (Playwright still pending).

## Phase 3.5 — Role-based inter-branch transfer requests (built)

Goal: a branch employee can see what other branches and warehouses hold and ask for
stock; only a manager who controls the source stock can approve it.

### Built

- [x] Permissions `transfer.request` and `transfer.approve`, granted by role as
      designed below; owner/super admin cover both. Migration `20261203001900`.
- [x] `request_transfer` writes a `requested` document and audit row, requires
      `transfer.request` + destination access, and accepts any active branch or
      warehouse (never in-transit, a zone or the same location). No balance or
      ledger rows.
- [x] Request lines are variant + quantity; `request_transfer` allocates them across
      the source's eligible batches in FEFO order at creation, so the existing
      one-batch-per-line reserve/dispatch/receive path is unchanged. Reserve still
      re-checks availability under lock and fails cleanly if stock has moved.
- [x] `list_network_locations` and `list_network_availability` (security definer,
      fixed `search_path`, authenticated only, `transfer.request` required). The
      availability result omits unit cost, batch and actor data; excludes expired
      batches and the in-transit location. `list_transfer_request_candidates`
      (`20261224000100`) adds destination-scoped candidates with other-location
      availability and server search/pagination.
- [x] `transition_transfer` permission split: submit (request/transfer + source
      access), approve/reject (`transfer.approve` + source access), pack
      (`inventory.transfer` + source access).
- [x] `reserve_transfer` / `dispatch_transfer` now need source access only;
      `close_transfer` / `resolve_transfer_discrepancy` accept either side when the
      caller holds `inventory.transfer`.
- [x] Screens: `/transfers/request` (destination-first product finder with
      network availability, server search/pagination, source chips, line
      quantities and reason); "Awaiting your approval" panel on `/transfers`; detail
      actions gated by capability (approve/reject vs pick/dispatch vs receive);
      "Stock across locations" panel on product detail; overview insight when
      requests await the viewer's approval. "Request stock" link shown only to
      holders of `transfer.request`.
- [x] Verified: `phase35_smoke.sql` 15/15 (FEFO split, no stock change on
      request/approve, requester cannot approve, non-source approver denied,
      same-location rejected, idempotent replay, reject with reason, expired/in-transit
      excluded, conservation); `phase3_smoke.sql` still 14/14; `supabase db lint`
      clean; typecheck, lint, format, 51 unit tests, build pass. Types regenerated.

### Deferred / known gaps

- A requester cannot withdraw their own request; cancel stays source-side.
- Destination receipt still requires `inventory.transfer`, so a branch with only
  `branch_manager`/`branch_associate` cannot receive (pre-existing; not changed here).
- Playwright coverage for request/approval and the 390/768/1440 visual check.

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

## Phase 3.6 — Admin console and staff provisioning (built)

Goal: create and manage staff accounts from a separate admin area instead of
running SQL, without exposing the service key to the browser.

### Built

- [x] Separate `(admin)` route group at `/admin` with its own shell; gated by
      `admin.roles` (owner/super admin). Non-admins are redirected to `/`; the
      Admin link appears only for them in the desktop and mobile nav.
- [x] Staff list (name, username, type, locations, active) and create form with
      an Admin/User account type. Admin maps to `super_admin`; User takes one
      business role. Admin sets a temporary password (12–72 chars).
- [x] Staff sign in with a username; `profiles.username` is unique case-
      insensitively and new auth users use `username@STAFF_EMAIL_DOMAIN`
      (`staff.tms.local` by default). Existing real-email accounts still sign in
      with their email. Editing a staff member can reset their password.
- [x] Edit name/role/locations/active. Deactivation updates `profiles.is_active`
      and applies a Supabase sign-in ban; activation removes the ban. Owner and
      multi-role accounts are shown as SQL-managed and are not editable here.
- [x] `admin_upsert_staff` (`security definer`, fixed `search_path`, authenticated
      only) replaces roles/locations transactionally, validates roles and
      active branch/warehouse locations, writes `audit_logs` (`staff.create` /
      `staff.update`, before/after without secrets), and guards self-deactivation
      and removal of the last active owner.
- [x] Server action uses a server-only service-key client to create a confirmed
      auth user (profile row comes from the existing trigger), then calls the RPC.
      If assignment fails, the auth user is deleted (compensating rollback).
- [x] `src/lib/supabase/admin.ts` is `server-only`; the secret key never reaches
      the client bundle. Actions re-check `admin.roles` server-side; the RPC
      enforces it again.
- [x] Verified: `phase4_admin_smoke.sql` 10/10 (anon cannot execute; non-admin
      denied; role/location replacement; audit actor; deactivation; self and
      last-owner guards; unknown role/location rejected); `supabase db lint`
      clean; typecheck, lint, 56 unit tests, format and build pass. Service-key
      create/ban/delete verified against the dev project and cleaned up.

### Deferred / known gaps

- The first owner (and any recovery owner) is still bootstrapped in the Supabase
  Dashboard + SQL. Multi-role accounts stay SQL-managed.
- No email invites, self-service password reset, permanent delete, audit viewer
  or bulk import. Admins can reset a staff password from the edit screen.
- Deactivation bans new sign-ins/refreshes, but an already-issued access token
  keeps its read access until it expires; stock RPCs already reject inactive
  users via `app.is_active_user()`.
- No browser test of the admin screens yet.

## Phase 3.7 — Single-location accounts and strict location isolation (built)

Goal: every non-admin staff account belongs to exactly one location, and no
branch can read or write another branch's stock, documents or procurement rows.

### Built

- [x] `user_locations_user_single_idx` unique index on `user_locations.user_id`
      (guarded by a duplicate check in the migration). Owners/super admins still
      see every location by role.
- [x] `admin_upsert_staff` rejects more than one location and requires exactly
      one for non-admin accounts (`VALIDATION_FAILED: one location per account`).
- [x] Admin console location checkboxes replaced by a single select; org-wide
      admins may leave it as "All locations (admin)".
- [x] Parent-location RLS added to procurement child tables
      (`purchase_requisition_items`, `purchase_order_items`,
      `goods_receipt_items`, `purchase_return_items`, `purchase_order_events`),
      closing a direct-Data-API path to another branch's rows. Stock, transfers
      and parent procurement documents were already location-scoped.
- [x] Catalogue, batches, suppliers and price history remain shared by design.
- [x] Role capability matrix on the create/edit staff screens shows ticks and
      crosses per feature, loaded from `roles` / `role_permissions`, with a note
      that each role is limited to its own location.
- [x] Verified: `phase37_location_scope.sql` 4/4 (other-location children
      hidden, cross-location child write blocked, own-location children visible,
      second location rejected); `phase4_admin_smoke.sql` 11/11; `phase3_smoke`
      14/14 and `phase35_smoke` 15/15 still pass; `supabase db lint` clean.

### Notes

- `phase3_smoke.sql` now runs its source/destination transfer flow as an owner,
  because a single-location non-admin can no longer hold both ends. Role-based
  cross-location requests remain covered by `phase35_smoke.sql`.
- The role matrix is informational; the database remains the source of truth for
  permissions.

## Phase 3.8 — Role-aware access and navigation (built)

Goal: every visible action belongs to the signed-in role, and no module shows a
dead end.

### Built

- [x] `src/lib/auth/viewer.ts` reads the viewer's permissions and accessible
      location count once per request (`getViewer`, `can`, `canAny`,
      `requireCapability`). The database remains the source of truth.
- [x] Sidebar and mobile navigation are permission-aware. The mobile “More”
      sheet keeps destinations only; creation shortcuts were removed. Empty
      groups disappear, and Admin stays hidden from non-admins.
- [x] Mutation pages redirect unauthorised direct visits: stock opening,
      receipt and adjustment; catalogue new, import and edit; location new;
      procurement create/edit/receive/return; and transfer creation.
- [x] CTAs are hidden when unusable: stock CTAs, catalogue Add/Import/Edit,
      location Add, procurement Add supplier/New PO/New requisition, supplier
      edit/archive, requisition submit/approve/reject, PO actions, GRN post and
      purchase-return actions, and transfer New transfer.
- [x] “New transfer” is shown only with `inventory.transfer` and at least two
      accessible business locations, so single-location staff see the request
      flow instead of a blocked form.
- [x] `runOperation` now performs an early permission check from the operation
      name for unambiguous writes (catalogue, stock, locations, procurement and
      transfer create/reserve/dispatch/cancel). RPCs still enforce permission
      and location inside the transaction; state-dependent transfer transitions
      defer to the RPC.
- [x] The overview page only fetches and renders transfer and procurement data
      the viewer may access. Header and empty-state actions follow the role, and
      single-location accounts see “Request stock” instead of transfer creation.
- [x] Transfer detail and challan pages apply the same module-access guard as
      navigation. Earlier single-step transfer history is no longer surfaced on
      `/transfers`; the two-phase workflow is the only transfer UI.
- [x] Verified: typecheck, lint, format, 57 unit tests and build pass; DB smoke
      suites still pass (`phase3` 14/14, `phase35` 15/15, `phase37` 4/4,
      `phase4` 11/11). Browser verification is still pending.

## Phase 3.9 — Destination transfer receiving (built)

Goal: the location that receives stock can finish the transfer without access to
the source location.

### Built

- [x] `receive_transfer` now requires `inventory.receive` at the destination
      instead of `inventory.transfer` at both ends.
- [x] `close_transfer` and `resolve_transfer_discrepancy` accept either
      `inventory.receive` at the destination or `inventory.transfer` at the
      source through `app.assert_transfer_receive_permission`.
- [x] `getTransferCapabilities` reports receive and close from the new rules, so
      receiving and close panels appear for branch managers at the destination.
- [x] `runOperation` gates `transfers.receive` on `inventory.receive`; close and
      discrepancy resolution defer to the RPC.
- [x] Verified: `phase35_smoke.sql` now receives as a destination
      `branch_manager` (15/15); `phase38_transfer_receive.sql` proves receipt,
      short close, discrepancy resolution and denial for a request-only
      associate (6/6); all earlier smoke suites and `supabase db lint` still
      pass. Browser verification is still pending.

### Deferred

- Source-only roles still cannot close a transfer owned by a remote destination;
  that is intentional until a source-side cancellation/dispute path is designed.

## Phase 4 — Inventory control

Stock counts (full/cycle/blind, freeze policy), expiry dashboards and quarantine,
tester/GWP conversions with approval, replenishment rules and requests, notification
centre and approval inbox.

### Phase 4.0 — Stock adjustment approval (built)

Goal: corrections move no stock until a manager at the location approves them, and
the direct post path cannot bypass the decision.

- [x] Migration `20261203002400_adjustment_approval.sql`: `stock_adjustments` +
      `stock_adjustment_items`, `adjustment_status` (`submitted`, `posted`,
      `rejected`), RLS read-only for staff with the permission and location access.
- [x] Permissions: `inventory.adjust` raises an adjustment (now also
      `warehouse_associate` / `branch_associate`), `inventory.adjust.approve`
      approves or rejects it (managers, owner/super admin), limited to the
      document's location.
- [x] `create_stock_adjustment` validates every line and writes the submitted
      document with audit and idempotency; it never touches balances.
- [x] `transition_stock_adjustment` is the single atomic posting operation:
      approve locks the document, applies the signed lines in the shared lock order,
      writes the ledger group, updates balances, status, audit and idempotency;
      reject records a required reason and moves no stock.
- [x] `post_adjustment` execution is revoked from clients (service_role only), so
      the approval step cannot be bypassed.
- [x] UI: `/stock/adjustments` list and `/stock/adjustments/[id]` detail with
      approve/reject for approvers; the adjustment form now submits for approval.
      Stock page links to the list.
- [x] Verified: `phase4_adjustment_approval.sql` 17/17 (no stock on submit,
      requester cannot approve, other-location approver denied, approval applies
      the delta + ledger + status, idempotent replay, reject needs a reason and
      moves no stock, over-removal rejected and document stays submitted, direct
      RPC denied, audit rows); `phase1_smoke.sql` updated to the new flow (17/17);
      `supabase db lint` clean; typecheck, lint, format, 62 unit tests and build
      pass; types regenerated.
- [ ] Browser verification of the adjustment screens.
- [x] Phase 4.1 — Cycle stock counts (built): `start_stock_count` snapshots each
      positive balance at the location, `save_stock_count_lines` records counted
      quantities (no stock), `submit_stock_count` locks entry, and
      `approve_stock_count` recomputes variance against the current balance and
      posts one adjustment in the same transaction; `cancel_stock_count` moves no
      stock. One open count per location; movements after `started_at` require
      `p_acknowledge_movements`. UI: `/stock/counts` + `/stock/counts/[id]`.
      Verified by `phase4_stock_count.sql` 17/17; permissions `inventory.count`
      and `inventory.count.approve`.
- [ ] Full-count location freeze and blind entry are deliberately deferred.
- [x] Notifications (Phase 4.4) and replenishment (Phase 4.5) were built later
      as their own slices.

### Phase 4.2 — Expiry dashboard and quarantine (built)

Goal: staff see what is close to expiry and isolate or write off stock safely,
while expired batches never return to sellable.

- [x] Migration `20261203002600_expiry_quarantine.sql`: permission
      `inventory.quarantine` (owner, super admin, inventory manager, warehouse
      manager, branch manager).
- [x] `quarantine_stock` (one atomic RPC): moves available sellable units to the
      `quarantined` classification at the same location in one ledger group
      (sellable -q, quarantined +q, movement type `conversion`); reserved units
      cannot be quarantined; reason required; idempotent; audit row.
- [x] `resolve_quarantine` (one atomic RPC): `release` returns quarantined units
      to sellable only if the batch is not expired in IST (otherwise
      `BATCH_EXPIRED`); `dispose` posts a `disposal` movement and reduces total
      stock; reason required; idempotent; audit row.
- [x] Balances are locked in the shared order (quarantined before sellable);
      existing balances, grants and RLS are unchanged (no new tables).
- [x] Screens: `/stock/expiry` expiry dashboard (bands expired / 30 / 90 / 180 /
      healthy, location and band filters, IST today) and `/stock/quarantine`
      (quarantine form, quarantined list with release and dispose actions); links
      from the Stock header. Client-side redirection is permission-gated in the
      UI; the database still enforces permission and location.
- [x] Verified: `phase4_quarantine.sql` 22/22 (permission and location denials,
      reserved units blocked, conservation and ledger groups, idempotent replay
      and mismatch, release/dispose effects, expired release rejected, direct
      write denied, reconciliation zero, audit rows); `supabase db lint` exits 0
      with two unused-variable warnings on the two new functions; types
      regenerated; typecheck, lint, format, 74 unit tests and build pass.
- [ ] Browser verification of the expiry and quarantine screens.
- [ ] Moving expired sellable balances into the `expired` classification in bulk
      is still manual (adjustment or quarantine flow); a scheduled sweep is not
      built.

### Phase 4.3 — Tester/GWP conversions (built)

Goal: sellable units become testers, gifts with purchase or samples only through
an approved document, conserving total units and value.

- [x] Migration `20261203002700_stock_conversions.sql`: `stock_conversions` +
      `stock_conversion_items`, `conversion_status` (`submitted`, `posted`,
      `rejected`); source is always `sellable`, target is `tester`, `gwp` or
      `sample`; RLS read-only for staff with the permission and location access.
- [x] Permissions `inventory.convert` (associates and managers raise) and
      `inventory.convert.approve` (managers, owner/super admin).
- [x] `create_stock_conversion` validates every line (variant, batch ownership,
      bin, non-expired source in IST), writes the submitted document with audit
      and idempotency; it never touches balances.
- [x] `transition_stock_conversion` is the single atomic posting operation:
      approve locks the document, locks balances in the shared classification
      order, rejects insufficient available stock, writes two ledger rows per
      line (`conversion`, one group: sellable −q, target +q, source average cost
      carried), updates status, audit and idempotency; reject records a required
      reason and moves no stock.
- [x] UI: `/stock/conversion` form, `/stock/conversions` list and
      `/stock/conversions/[id]` detail with approve/reject for approvers; Stock
      header link.
- [x] Verified: `phase4_conversions.sql` 19/19 (no stock on submit, requester
      cannot approve, other-location approver denied, approval splits balances
      and conserves the ledger group, cost carried, idempotent replay, reject
      needs a reason and moves no stock, over-conversion rejected and document
      stays submitted, expired source rejected, direct insert denied,
      reconciliation zero, audit rows); `supabase db lint` exits 0 (warning
      only); types regenerated; typecheck, lint, format, 77 unit tests and build
      pass.
- [ ] Browser verification of the conversion screens.
- [ ] Tester/GWP valuation (cost vs zero) is still an open question
      (`docs/risks.md` R15); the mechanics carry cost until it is decided.

### Phase 4.4 — Notification centre and approval inbox (built)

Goal: approvals and decisions are visible without polling each document list,
and notifications never become the source of truth.

- [x] Migration `20261203002800_notifications.sql`: `notifications` (recipient,
      kind, title, body, href, entity link, `dedupe_key`, `read_at`), unique
      `(user_id, dedupe_key)`, indexes for newest-first and unread reads.
- [x] RLS: users read their own rows only; column grant allows updating
      `read_at` only. No client insert/delete.
- [x] Definer helper `app.notify` (deduplicated insert, revoked from clients).
- [x] Triggers on `stock_adjustments` and `stock_conversions` write notifications
      in the same transaction: submission notifies approvers at that location
      (not the requester); approval/rejection notifies the requester (not the
      deciding actor). Delivery adapters stay out of scope.
- [x] UI: `/notifications` inbox (unread first styling, mark read, mark all
      read), linked from the sidebar and mobile menu.
- [x] Verified: `phase4_notifications.sql` 11/11 (approver notified on submit,
      requester and other locations not, requester notified on decision,
      conversion submissions notify too, cross-user reads and updates denied,
      own mark-read works, other columns not updatable, direct insert and
      `app.notify` denied, dedupe key unique); `supabase db lint` exits 0;
      types regenerated; typecheck, lint, format, 79 unit tests and build pass.
- [ ] Email/WhatsApp/push delivery adapters are not built.
- [ ] Counts and transfer requests do not yet emit notifications (extend the
      same trigger pattern when needed).
- [ ] Browser verification of the inbox.

### Phase 4.5 — Replenishment (built)

Goal: a location sets reorder points per product, sees exactly what fell below
them, and requests the shortfall from another location without retyping lines.

- [x] Migration `20261203002900_replenishment.sql`: permission
      `inventory.replenish` (owner, super admin, inventory manager, warehouse
      manager, branch manager); `reorder_rules` (per location + variant,
      `reorder_point`, `target_qty`, `is_active`, unique per pair,
      `target_qty > reorder_point`), RLS read-only for staff with the permission
      and location access.
- [x] `set_reorder_rule` (one atomic RPC): validates location type and active
      variant, upserts the rule with audit (`reorder_rule.saved`) and
      idempotency. It moves no stock and is not blocked by a location freeze.
- [x] `list_replenishment_suggestions`: active rules where available sellable
      stock (non-expired batches by IST date, minus reservations) is at or below
      the reorder point; suggested quantity is `target - available`.
- [x] Acting on a suggestion reuses the existing transfer-request workflow
      (`request_transfer`): the source manager still approves, and reserve →
      dispatch → receive moves the stock. No separate `replenishment_requests`
      document is built; `stock_transfers` already carries approval and the
      movement.
- [x] UI: `/stock/replenishment` (location switch, rule form with edit prefill,
      rules table, suggestion list with per-line quantities and a source
      picker); linked from the Stock header.
- [x] Verified: `phase4_replenishment.sql` 16/16 (permission and location
      denials, rule upsert, idempotent replay and mismatch, target validation,
      unknown variant, suggestion thresholds, inactive rule, expired batch
      excluded, cross-location reads empty, direct insert denied, audit rows,
      no stock moved); `supabase db lint` clean for the new functions; types
      regenerated; typecheck, lint, format, 83 unit tests and build pass.
- [ ] Browser verification of the replenishment screen.
- [ ] Replenishment does not raise purchase requisitions for the warehouse
      (supplier-side replenishment); only transfer requests are raised.
- [ ] Suggestions do not account for in-transit or open transfer requests yet;
      requesting the same line twice is possible until the first request is
      approved.

## Phase 5 — Reporting and integrations

Reports (stock, movement, valuation, ageing, expiry, low/out/dead/slow/fast, turnover,
shrinkage, audits, transfers, suppliers, tester/GWP) with export; e-commerce/POS/HRM
adapters (CSV first, API only after verification), mapping, outbox, retries,
reconciliation. Sales-dependent metrics labelled incomplete until sales data exists.

### Phase 5.1 — Reporting (built slice)

Goal: real reports over the ledger with exports, and no invented sales metrics.

- [x] `/reports` index: links to the built reports and the existing expiry,
      transfer and procurement views; fast/slow movers, turnover, days of cover
      and sell-through are listed as unavailable until a sales integration.
- [x] Stock valuation report (`/reports/stock`): per product and location,
      sellable/reserved/available, non-sellable, weighted unit cost and value at
      moving average cost; location filter; totals strip; truncation warning.
- [x] Movement history report (`/reports/movements`): IST date-range (today/7d/
      30d/90d), location and movement-type filters over `inventory_movements`,
      paged, reusing `listMovementsPage` (extended with `fromIso`/`toIso`/
      `movementType`).
- [x] CSV/XLSX export for both reports via `GET /api/v1/reports/[report]`
      (`format`, page filters); authenticated, RLS-scoped, formula-injection
      guarded, and refused with 422 when a report hits its read cap (5,000
      movements / 5,000 balances) rather than exporting incomplete data.
- [x] Pure aggregation and export helpers in `src/modules/reporting/` with unit
      tests (aggregation, totals, CSV escaping, XLSX round-trip).
- [x] Verified: typecheck, lint, format, 93 unit tests and build pass. No
      migration: reports are read-only queries over existing tables.
- [ ] Browser verification of the report pages and downloads.
- [ ] Shrinkage, dead stock, supplier, transfer, tester/GWP and audit reports are
      not built yet; expiry/ageing stays on the stock screen for now.
- [ ] Reporting reads are capped (5,000 balances, 5,000 movements per export);
      very large networks will need keyset pagination or SQL-side aggregation.

### Phase 5.3 — Native POS (built)

- [x] Migration `20261203003400_pos.sql`: `pos_settings`, `pos_shifts`,
      `pos_cash_movements`, `sales`, `sale_lines`, `sale_line_allocations`,
      `sale_tenders`, `sales_returns`, `sale_return_lines`,
      `sale_return_tenders`; RLS read-only to staff except `pos_settings`;
      permissions `pos.read/sell/shift/discount/price_override/void/refund/settings`.
- [x] Atomic RPCs: `open_pos_shift`, `record_pos_cash_movement`, `close_pos_shift`,
      `complete_sale`, `void_sale`, `create_sale_return`,
      `get_pos_shift_summary`; one open shift per location; FEFO allocation;
      expired batches ineligible; void only for the open shift with no returns;
      returns restock original batches (expired stock lands in `expired`);
      expected drawer cash = float + cash sales − cash refunds + pay-ins − pay-outs.
- [x] Screens: `/pos` terminal (search/scan, cart, split tenders, customer),
      `/pos/sales` (today/month/avg/refund metrics, collections split, New sale),
      `/pos/sales/new` (billbook-style billing form),
      `/pos/sales/[id]` (receipt, print, void, return),
      `/pos/shift` (simplified drawer reconciliation, cash in/out, close shift,
      collapsed history), `/pos/settings`; nav entries and command palette;
      error/permission mappings.
- [x] Migration `20261203003500_pos_sales_metrics.sql`: read-only
      `get_pos_sales_metrics` RPC (IST today/month, tenders, refunds, averages)
      for the sales metrics strip.
- [x] Migration `20261203003600_crm_customers.sql`: location-scoped `customers`
      (name, phone, GSTIN; unique phone per location when present), read-only RLS
      for POS staff with location access, `sales.customer_id`, and transactional
      `complete_sale_with_customer` wrapper that saves a new customer or reuses
      an existing one (duplicate phone refused) atomically with `complete_sale`.
      POS terminal and billbook form have customer search / walk-in selection /
      new-customer entry. CRM history UI, customer editing and follow-ups are not
      built yet.
- [x] Migrations `20261203003700_pos_stations.sql`,
      `20261203003800_fix_pos_station_session.sql` and
      `20261203003900_admin_station_location.sql`: multiple passcode-gated POS
      stations per location, bcrypt secrets and hashed 12-hour sessions in the
      private schema, five-attempt/five-minute lockout, station-gated POS
      wrappers, admin station CRUD (including moving a station to another
      location), `/admin/stations` screens and a centred station unlock gate.
      One shared shift/drawer per location; `sales.station_id` records the
      terminal.
- [x] Migration `20261203004000_pos_partial_payment.sql`: `sales.paid_total` and
      `sales.due_total` with `paid_total + due_total = grand_total`; tenders may
      be below (never above) the total; an unpaid balance requires a customer;
      returns are blocked while a balance is due. POS terminal and bill form
      show editable payments, Paid/Due totals, and an always-visible discount
      column (editable only with `pos.discount`).
- [x] Migration `20261203004600_shift_summary_due.sql`: shift summary adds
      `sales_paid` and `sales_due`, keeping expected cash cash-only. `/pos/shift`
      shows total sales, collected cash/UPI/card, unpaid due and refunds by
      tender, with explanatory subtext removed.
- [x] Migrations `20261203004700_pos_shift_quantity.sql` and
      `20261203004800_shift_history_live_expected.sql`: shift summary/history
      include `quantity_sold`; history RPC reports transaction and quantity
      totals with live expected cash for open shifts. Closing a shift redirects
      to its read-only printable receipt (`/pos/shift/[id]`) with total sales,
      cash/UPI/card/unpaid, transactions, quantity sold and drawer reconciliation;
      `/pos/shift` shows transaction/quantity counts and links closed shifts to
      receipts.
- [x] Migration `20261203004200_pos_dashboard.sql` (+ fix
      `20261203004300_fix_pos_dashboard.sql`): `get_pos_dashboard` aggregates
      daily POS revenue, payment mix, top products, branch sales, recent sales
      and open shifts. `/dashboard` now combines those with online-order totals,
      status/payment charts and the existing inventory health sections.
- [x] Decision: GST is inclusive per line (taxable = round(net / (1 + rate/100), 2),
      GST = net − taxable); invoice-level round-off is not implemented.
- [x] Migration `20261203004400_batch_pricing.sql`: optional
      `product_batches.selling_price`, validated/audited in `add_variant_batch`;
      `complete_sale` accepts optional line `batch_id`, restricts allocation to
      that batch and prices from the selected batch. POS terminal and bill form
      show batch/expiry/price, offer a batch chooser for scans matching multiple
      batches, and send the selected batch id.
- [x] Decision: with a named batch, catalog price falls back from that batch's
      `selling_price` to variant selling price, product selling price, variant
      MRP and product MRP; without it the variant selling price comes first.
      Any difference from the catalog price needs `pos.price_override`.
- [x] Migration `20261221001900_preset_discounts.sql` (+
      `20261221002100_reject_manual_discount_without_permission.sql`): nullable
      `preset_discount_percent` on brands, categories, products and variants
      resolved variant → product → direct category → brand; `NULL` inherits and
      `0` disables. `complete_sale` applies the resolved preset as the line
      discount, rejects caller-supplied line discounts without `pos.discount`,
      and uses an explicit value (including `0`) to override when permitted.
      `/catalogue/presets` manages brand/category presets; product and SKU forms
      manage their overrides; the POS cart shows and totals automatic preset
      discounts without editable access for cashiers.
- [x] Migration `20261221002000_drop_old_cash_movement_overloads.sql`: removed
      stale 6-argument cash-movement overloads left by the category migration;
      smoke fixtures pin the cashier role matrix and cross-location customer
      search (`pos_smoke.sql` 118/118).
- [x] Verified: `supabase/tests/pos_smoke.sql` 118/118; unit suite 150/150
      (including preset schema validation, precedence and cart stacking);
      typecheck, lint, format:check and build pass.
      payment/due parsing, batch selection parsing, price fallback, passcodes and
      customer form parsing; typecheck, lint, format and build pass.
- [ ] Browser/Playwright verification of POS screens and printed receipt layout.
- [ ] Due-balance collection screen and customer credit limits are not built.
- [ ] Offline queue, card terminal integration, e-receipt delivery, cash
      denomination count and shift handover signatures are not built.
- [ ] Sales-dependent reports (fast/slow movers, turnover) can now draw on
      native sales but are not built yet.

### Phase 5.2 — Integrations (in progress: online store)

TMS-only online hold core is built:

- `online_stock_holds` + `integration_outbox` (additive; RLS, service-role RPCs only).
- `online_reserve_hold`, `online_commit_hold`, `online_release_hold`,
  `online_consume_hold` RPCs: strict variant/barcode mapping, FEFO allocation,
  expiry eligibility in IST, idempotency, held → committed → consumed lifecycle,
  release/expiry, signed sale movement on consume, and outbox events.
- Integration routes under `/api/v1/integrations/online-orders/{reserve,commit,release,consume}`
  use `TMS_INTEGRATION_SECRET` (shared header, upgrade to HMAC in the website
  adapter phase).
- Real-PostgreSQL smoke test `supabase/tests/online_holds_smoke.sql`; two-connection
  last-unit contention was verified manually (one hold succeeds, one
  `INSUFFICIENT_STOCK`).

Website audit (Phase 0, read-only; website repo not modified):

- Website `commit_secure_checkout` decrements `product_variants.stock` (and gift
  product stock) in its checkout transaction; `pos`/admin/restock paths also write
  stock directly. Website stock decrement must be disabled for TMS-owned stock.
- Website Razorpay webhook verifies `x-razorpay-signature`, then updates only
  `orders.payment_status` (plus COD-to-prepaid RPC); it does not call TMS.
- Website DB has `protect_checkout_finances` and `protect_checkout_items` triggers
  guarding checkout financial fields, plus loyalty/tier/fulfillment triggers; order
  status actions also send push/WhatsApp, release points and restock on cancel.
- Website already calls TMS reserve (delivery only, after commit, fire-and-forget)
  and release (cancel) when `TMS_INVENTORY_URL` + `TMS_INTEGRATION_SECRET` are set;
  it ignores the response, does not reserve pickup orders, and still uses its own
  stock counter. No website code or DB was changed by TMS.

Deferred: website adapter (fail-closed flag, checkout hold, Razorpay commit,
pickup + delivery, status outbox consumer), stock display push enablement, returns,
reconciliation, and HMAC request signing. Blocked on a verified website staging
copy/audit of trigger side effects before enabling writes.

### App routing (built)

The signed-in overview moved from `/` to `/dashboard`; `/` is now a public
landing page, and the proxy allows it unauthenticated while every other app route
still redirects to `/sign-in`. All in-app links, permission redirects and the
post-sign-in destination use `/dashboard`.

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

| ID  | Decision                                                                            | Why                                                                                                                                                                                                            |
| --- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Separate repository/app from `themakeupstore`                                       | Live commerce must not be modified; independent deploy and data                                                                                                                                                |
| D2  | Modular monolith, one Next.js app                                                   | No microservice need; shared transaction boundary and types                                                                                                                                                    |
| D3  | Supabase JS + RPC only; no ORM                                                      | Atomic SQL is the requirement; an ORM adds a second transaction model                                                                                                                                          |
| D4  | One atomic RPC per stock operation                                                  | Prevents partial stock state and HTTP-composed transactions                                                                                                                                                    |
| D5  | Append-only signed ledger + guarded balances                                        | Auditability and reconciliation; corrections via reversals                                                                                                                                                     |
| D6  | Valuation: moving weighted average per SKU×location                                 | Simple, consistent, no cost-layer complexity in v1; `inventory_cost_layers` deferred until FIFO valuation is required                                                                                          |
| D7  | Physical picking: FEFO for expiring stock, FIFO otherwise                           | Shelf-life safety; valuation stays independent                                                                                                                                                                 |
| D8  | Integer quantities, `NUMERIC` money, UTC timestamps, IST business date              | Exactness and correct expiry/day boundaries                                                                                                                                                                    |
| D9  | Balance identity via unique index with `NULLS NOT DISTINCT`                         | Postgres 15+; avoids sentinel rows for optional batch/bin                                                                                                                                                      |
| D10 | RBAC via tables (roles, permissions, role_permissions, user_roles) + user_locations | Configurable approvals and location scope without code changes                                                                                                                                                 |
| D11 | Idempotency records in private schema, scoped to actor + operation                  | Replay-safe mutations; not exposed via Data API                                                                                                                                                                |
| D12 | Expiry eligibility checked in every allocation RPC, cron only for alerts            | Correctness cannot depend on a scheduled job                                                                                                                                                                   |
| D13 | Cloud dev Supabase project; Docker local stack optional                             | Docker absent; project isolation still required                                                                                                                                                                |
| D14 | Sales-dependent reporting marked incomplete until integration data exists           | No fabricated metrics                                                                                                                                                                                          |
| D15 | Order shipping labels printed from `/online-orders/labels?ids=…` (no DB writes)     | Ids validated/capped server-side, `jsbarcode` CODE128 for the order ref, QR generated server-side; entry points are per-row links plus a `Print labels (N)` link for the current view — no row-selection state |

## Open questions (do not guess)

- Exact GST treatment and whether purchase cost is tax-inclusive (accounting).
- Whether MRP vs selling price vs landed cost drives valuation displays.
- Month-only expiry labels: interpret as last day of month in IST? (proposed: yes)
- Which existing system owns stock at cut-over, and the reconciliation window.
- Whether testers/GWP are valued at cost or zero for reporting.
