# AGENTS.md — TMS Inventory

Repository-specific instructions for AI coding agents. Read this file, then the
documents it points to, before changing code.

## Mission

Build a production-grade Warehouse & Inventory Management System for THE MAKEUP
STORE: multi-location stock, batch/expiry control, procurement, transfers, audits,
replenishment and reporting. Inventory correctness outranks everything else.

Priority order: inventory correctness → security → reliability → operational
usability → maintainability → performance → visual polish.

## Current status

**Phases 1–3 complete; Phases 3.5–3.9 and Phase 4.0 built.** Next.js 16 app,
Supabase schema/RLS/RPCs, auth, flattened product catalogue (one product = one SKU, auto `MUS-` SKU, no add-variant UI), stock postings,
procurement (suppliers → requisitions → POs → GRNs, direct purchase invoices
without a PO → returns), two-phase
transfers with approval/picking/packing (request → approve → reserve → pack →
dispatch → in-transit → receive/discrepancy), role-based inter-branch transfer
requests, an admin console (`/admin`) for staff provisioning with username-based sign-in,
single-location accounts and a role capability matrix, role-aware navigation and
action gating,
strict per-location stock/procurement isolation, destination receiving for branch
managers, stock adjustment approval (submit → approve/post or reject), cycle stock
counts (snapshot → count → submit → approve variance as one adjustment, or cancel), movement
history, CSV/XLSX import, barcode scanning, and unit/DB tests. Transfer lines stay
one batch per request line (requests FEFO-split at creation); pick lists/carton
labels and the requester-withdrawal path are deferred. Phase 4.2 (expiry
dashboard, quarantine, release and disposal) and Phase 4.3 (tester/GWP/sample
conversions with approval) and Phase 4.4 (notification centre and approval
inbox) are built. Phase 4.5 (replenishment: reorder rules, suggestion list and
transfer requests raised from them) is built; full-count freeze and blind entry
are deferred. Phase 5 started with the reporting slice (stock valuation and
movement history with CSV/XLSX export); online-store integration core is built
TMS-side (per-location stock holds with FEFO/expiry/idempotency, commit/release/
consume, expiry sweep, outbox, service-role routes); the website remains
untouched and still uses its own stock counter until the gated adapter phase.
Integrations are otherwise not started, but
online-order shipping labels (`/online-orders/labels`, 4 × 6 in, CODE128 ref +
tracking QR) are built. Native POS
is built: shifts with opening float, cash movements and drawer reconciliation;
FEFO checkout with GST-inclusive line maths, split tenders, line discounts and
price overrides gated by permission; printed receipts; void and prorated
returns with restocking (expired batches return as expired); a billbook-style
New sale form, sales metrics, and a simplified shift/drawer page; location-scoped
CRM customers with search/create in POS billing and atomic sale attachment;
passcode-gated POS stations sharing a location drawer; partial/unpaid sales with
a tracked due balance; POS permissions and receipt settings per location, plus
optional per-batch selling prices with batch selection during POS scanning. The first owner is bootstrapped in the Supabase Dashboard; later
staff are created from `/admin`. pgTAP is blocked by missing Docker.
See `IMPLEMENTATION_PLAN.md`. Do not describe unbuilt features as complete.

## Read first

1. `docs/inventory-invariants.md` — rules the database must enforce.
2. `docs/architecture.md` — layers, transaction boundary, auth, caching.
3. `docs/er-diagram.md` — schema and table dispositions.
4. `DESIGN.md` — UI conventions.
5. `IMPLEMENTATION_PLAN.md` — current phase, blockers, decisions.
6. `docs/risks.md` — known accounting/concurrency/integration hazards.

## Non-negotiable engineering rules

### Inventory transaction boundary

- Every stock-changing operation is **one** atomic PostgreSQL RPC. Never compose a
  transaction from multiple Supabase HTTP calls.
- The RPC writes, in the same transaction: document status transitions, ledger
  entries, balance changes, reservations, audit records and the idempotency record.
- Reject insufficient stock, expired/ineligible batches, invalid state transitions
  and unauthorised location access **inside** the transaction.
- Ledger rows are append-only and signed. Corrections are compensating movements.
- Balances are guarded (`on_hand >= 0`, `reserved >= 0`) and locked in a
  deterministic order. Missing balance rows are created safely under concurrency.
- Idempotency keys are scoped to actor/integration + operation, store a payload
  fingerprint, and reject reuse with a different payload.
- Browser clients must never write `inventory_movements`, `inventory_balances`,
  `stock_reservations` or any stock column. Revoke those privileges; do not rely on
  the UI or a process-local mutex.

### Auth and data access

- Supabase SSR auth with request-scoped clients and verified claims. Never trust a
  user-supplied actor id or an unverified session payload.
- RLS on all exposed tables. Explicit role **and** location checks. Treat every
  exposed RPC as a public API entry point.
- Prefer security-invoker functions. Security-definer functions need a dedicated
  owner, fixed `search_path`, schema-qualified names, narrow `EXECUTE` grants and
  explicit identity/permission/location checks. Revoke default `PUBLIC` execution.
- Service-role/secret key only in explicitly privileged server jobs with independent
  authorisation and audit logging. Never in the client bundle.
- Cookie-authenticated mutations require origin/CSRF protection and non-GET methods.
- No shared caching of user/location data. Invalidate after committed mutations.
  Realtime is a notification, never the source of truth.

### Money and quantities

- Monetary values: PostgreSQL `NUMERIC`, never binary floats. Unit costs
  `NUMERIC(14,4)`; document totals rounded half-up at the document level.
- Stock quantities: integers for individually sold units.
- Store timestamps as UTC (`timestamptz`); display in Asia/Kolkata. Business-date
  and expiry eligibility use the IST date explicitly.

### Serverless

- No in-memory queues, timers, local disk state or work after the response.
- Durable jobs use database/outbox records with leases, bounded batches, retry and
  failure monitoring. Schedules use Supabase Cron.

### Honesty and scope

- No fake metrics, placeholder buttons, mock "production" features or invented
  external endpoints/credentials.
- Do not add dependencies, abstractions or options nobody needs. Use what the
  codebase already has.
- Keep docs synchronised with code. Record decisions in `IMPLEMENTATION_PLAN.md`.
- Ask before: changing financial accounting/valuation, destructive or irreversible
  migrations, touching production data, deciding inventory ownership, or activating
  a POS/e-commerce integration.

## Skills

Load only the skills relevant to the task. Inventory changes require at least
`retail-inventory-domain` + `inventory-transaction-integrity` + `supabase-postgresql`.

| Skill                             | Use when                                                               |
| --------------------------------- | ---------------------------------------------------------------------- |
| `retail-inventory-domain`         | Any stock, batch, expiry, reservation, valuation or reporting logic    |
| `nextjs-fullstack-engineering`    | App Router pages, Server Actions, Route Handlers, data access, caching |
| `supabase-postgresql`             | Schema, migrations, RLS, grants, indexes, functions, concurrency       |
| `inventory-transaction-integrity` | Mandatory for every inventory mutation                                 |
| `enterprise-frontend-design`      | Screens, tables, forms, dashboards, responsive behaviour               |
| `barcode-warehouse-operations`    | Scanning, labels, receiving/picking/packing, printable docs            |
| `procurement-and-supply-chain`    | Suppliers, requisitions, POs, GRNs, returns, landed cost               |
| `inventory-security`              | Auth, RBAC, location access, API/upload/webhook security               |
| `software-testing-and-qa`         | Vitest, pgTAP, Playwright, concurrency/regression testing              |
| `deployment-and-devops`           | Vercel, Supabase CLI, CI, environments, observability, rollback        |
| `system-integration`              | E-commerce/POS/HRM adapters, imports, webhooks, reconciliation         |

Skill files live in `.agents/skills/<name>/SKILL.md`. Source and activation
conditions are tracked in `docs/skills-inventory.md`.

## Commands (available after the Phase 1 scaffold)

```bash
pnpm install
pnpm dev
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
supabase start          # requires Docker
supabase db reset       # local only, destroys local data
supabase gen types typescript --linked > src/types/database.ts
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1_smoke.sql
bash supabase/tests/concurrency.sh   # real-DB race checks, cleans up after itself
supabase test db          # pgTAP, requires Docker (unavailable on this machine)
pnpm exec playwright test # needs .env.local + supabase link + psql
```

Until the scaffold exists these commands will fail; that is expected and must be
reported as such, not worked around with mocks.

## Definition of done for a module

1. Domain rules and invariants documented.
2. Migration + generated types committed.
3. Atomic RPC with idempotency, locking and guards.
4. RLS/grants and authorisation tests for allowed and denied callers.
5. Server-side Zod validation; typed error responses with correlation IDs.
6. Unit + database integration tests (concurrency cases where relevant).
7. UI uses real data, real loading/error/empty states, keyboard accessible.
8. `lint`, `format:check`, `typecheck`, `test`, `build` pass — or failures are
   reported honestly with the exact command output.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
