# TMS Inventory

Warehouse & inventory management for THE MAKEUP STORE. Multi-location stock,
batch/expiry control, procurement, transfers, audits, replenishment and reporting.

Status: **Phases 1–3 built** (Phase 3 = two-phase transfers). Next.js 16, TypeScript,
Tailwind 4, Supabase SSR auth, domain services and screens for Overview, Products
(flat catalogue — every SKU is a product, with edit, CSV/XLSX import, barcode
scanning and movement history), Stock, Locations, Procurement (suppliers →
requisitions → purchase orders → goods receipts → returns) and Transfers (draft →
reserve → dispatch → receive/partial → close, printable challan, discrepancy
resolution). Twenty-eight migrations are applied to the dev project and types are
generated. Public self-signup is disabled. Phase 4 has adjustment approvals, stock
counts, the expiry dashboard with quarantine (release/dispose), tester/GWP/sample
conversions with approval and the notification centre; pgTAP is blocked by missing
Docker. Next: Phase 4 replenishment.
See `IMPLEMENTATION_PLAN.md`.

## Documents

| File                           | Purpose                                                 |
| ------------------------------ | ------------------------------------------------------- |
| `AGENTS.md`                    | Rules for AI agents and contributors                    |
| `IMPLEMENTATION_PLAN.md`       | Phases, status, blockers, decisions                     |
| `DESIGN.md`                    | Design tokens and UI conventions                        |
| `docs/architecture.md`         | Layers, transaction boundary, auth, caching, deployment |
| `docs/inventory-invariants.md` | The stock rules PostgreSQL must enforce                 |
| `docs/er-diagram.md`           | Schema and table dispositions                           |
| `docs/risks.md`                | Accounting, concurrency and integration hazards         |
| `docs/skills-inventory.md`     | Available and project-local skills                      |

## Prerequisites

- Node.js 24, pnpm 9
- Git
- A **separate** Supabase project for development (never the live commerce database)
- Optional: Docker Desktop for the local Supabase stack (`supabase start`)

Docker is currently not installed on the development machine. The selected path is a
dedicated cloud Supabase development project; `supabase start` remains optional.

## First-time setup

```bash
pnpm install
cp .env.example .env.local     # fill in the dev project values
supabase login
supabase link --project-ref <dev-project-ref>
supabase db push               # apply migrations to the DEV project
supabase gen types typescript --remote > src/types/database.ts
pnpm dev
```

Local stack instead of the cloud project (requires Docker):

```bash
supabase start
supabase db reset              # DESTROYS local data only
supabase gen types typescript --local > src/types/database.ts
```

Never run `supabase db reset` against a linked remote project.

## Creating staff accounts

Public self-signup is disabled. Bootstrap the first owner once in the Supabase
Dashboard (Authentication → Users → Add user), then assign the role with SQL:

```sql
insert into public.user_roles (user_id, role_id)
select '<auth-user-id>', id from public.roles where code = 'owner';
```

After that, sign in as the owner and use **Admin → Staff** (`/admin/users`) to
create everyone else: choose Admin or User, set a temporary password, assign a
role and one location (admins may cover all locations). A role capability table
shows what each role can do. The console also edits access and deactivates
accounts.
The first owner and multi-role accounts stay SQL-managed, so the console cannot
lock you out of the database.

Also disable new user signups on the remote project in the Supabase Dashboard
(Authentication settings). The local `supabase/config.toml` already sets
`enable_signup = false`.

## Verification commands

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test                      # Vitest unit tests
pnpm build
supabase db query --linked "select 1"   # connectivity check
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase3_smoke.sql
bash supabase/tests/concurrency.sh      # real-DB race checks, cleans up after itself
pnpm exec playwright test               # needs .env.local + supabase link
supabase test db               # pgTAP; blocked — requires Docker
```

The database smoke scripts (`supabase/tests/phase{1,2,3}_smoke.sql`) run against the
linked dev project through `psql` or `supabase db query --linked`. pgTAP
(`supabase test db`) cannot run without Docker, so those assertions live in the SQL
scripts until a local stack exists.

## CI/CD

GitHub Actions runs on push/PR via `.github/workflows/ci.yml`:

1. `pnpm install --frozen-lockfile`
2. `pnpm lint`, `pnpm format:check`, `pnpm typecheck`
3. `pnpm test` (unit)
4. `pnpm build`

Not yet in CI: a database job (pgTAP/integration against Postgres) and Playwright,
both of which need a database and Docker on the runner.

Deployment: Vercel for the Next.js app; Supabase migrations applied through the CLI
after review. Production credentials are set in Vercel project settings and never
committed. Staging and production use separate Supabase projects.

## Environment variables

See `.env.example`. Public values are limited to the app URL, Supabase URL and
publishable key. The secret key is server-only and used exclusively by privileged jobs
(imports/maintenance); routine requests use the signed-in user's session. Never expose
`SUPABASE_SECRET_KEY`, `DATABASE_URL`, `CRON_SECRET` or `INTEGRATION_WEBHOOK_SECRET` to
the browser.

## Blockers

- Docker is not installed, so pgTAP (`supabase test db`) cannot run; the SQL smoke
  scripts under `supabase/tests/` cover the same assertions against the dev project.
- POS API capability is unverified; no live POS integration will be written on
  assumption.
- Inventory ownership/cut-over must be agreed before any live synchronisation.

## Non-goals

Rewriting the existing e-commerce, POS or HRM applications. TMS Inventory is an
independent system with a defined integration layer.
