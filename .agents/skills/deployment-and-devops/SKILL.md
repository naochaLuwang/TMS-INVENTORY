---
name: deployment-and-devops
description: Deployment and operations for TMS Inventory — Vercel builds, Supabase CLI environments and migrations, GitHub Actions, secret management, health checks, structured logs, observability, production configuration, rollback and disaster recovery.
---

# Deployment and DevOps

Read `README.md`, `docs/architecture.md` and `IMPLEMENTATION_PLAN.md`.

## Environments

- `local` (optional Docker Supabase), `staging`, `production` — separate Supabase
  projects, keys, buckets and Vercel environments. Never point staging at the live
  commerce database.
- `.env.example` documents names only. Real secrets live in Vercel/Supabase settings,
  never in git or client bundles.
- Migration credentials are separate from runtime credentials.

## Migrations

- SQL files under version control; apply to staging first; review the diff and lock/
  backfill impact.
- Deploy order: backward-compatible migration → app deploy → cleanup migration.
  Destructive steps require explicit approval and a backup.
- Run migrations twice in a disposable database to prove idempotency.
- Record applied versions and keep a rollback/restore plan per release.

## CI (GitHub Actions)

`pnpm install --frozen-lockfile` → lint → format:check → typecheck → unit tests →
database job (pgTAP + integration) → build → preview deploy → Playwright smoke.
Fail the pipeline on warnings that indicate real risk; do not mask failures with
`continue-on-error`.

## Runtime

- Health endpoint: app status + DB reachability; no secrets/version leakage.
- Structured JSON logs with correlation id, module, operation, outcome, duration; no
  tokens/PII. Ship to the platform log drain; define retention.
- Alert on: failed stock RPCs, reconciliation mismatches, outbox dead letters, import
  failures, webhook signature failures, cron misses.
- Supabase Cron for expiry alerts/sweeps/reconciliation; monitor last-run and duration.
- Respect Vercel execution limits; move long work to durable jobs.

## Release checklist

- [ ] CI green; build artifact verified.
- [ ] Migrations applied and types regenerated.
- [ ] Env vars present per environment; secret key server-only.
- [ ] Smoke: sign in, stock read, one idempotent stock mutation on staging.
- [ ] RLS/denial checks pass.
- [ ] Rollback plan documented (previous deployment + compatible schema).
- [ ] Docs and `IMPLEMENTATION_PLAN.md` updated.

## Recovery

- Confirm database backup/PITR policy and rehearse a restore into a disposable
  project. Storage backup policy documented. Never test recovery on production data.
