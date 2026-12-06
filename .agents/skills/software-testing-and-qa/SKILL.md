---
name: software-testing-and-qa
description: Testing standards for TMS Inventory — Vitest unit tests, pgTAP and real-PostgreSQL integration/concurrency tests, property-based tests where useful, API and Playwright E2E, inventory reconciliation and accessibility/browser checks. Use before declaring any feature complete.
---

# Software testing and QA

Read `IMPLEMENTATION_PLAN.md` (acceptance scenarios) and
`docs/inventory-invariants.md` (test obligations).

## Never claim done without evidence

Run the relevant commands and report real output. If a command cannot run (no
database, missing credentials), say so explicitly and mark the work unverified.

## Layers

- Unit (Vitest): parsing/validation, eligibility predicates, FEFO ordering, money
  rounding, state-transition guards, pure formatting.
- Database (pgTAP + integration on real PostgreSQL): constraints, RLS, grants, RPC
  behaviour, locking/concurrency, rollback, reconciliation. Mocks are not acceptable
  for transactional behaviour.
- API: status codes, error shape, auth/role/location denials, idempotency, pagination,
  validation.
- E2E (Playwright): sign-in → real flows per phase; scanner fallbacks; print layouts;
  mobile viewport.
- Property-based (where useful): ledger conservation, reservation arithmetic, rounding
  invariants.

## Mandatory concurrency/regression cases

1. Last unit reserved by two users → one success.
2. Duplicate receipt (same idempotency key) → one stock increase.
3. Concurrent first receipts for a missing balance row → one row, correct total.
4. Same key with different payload → rejected, no effect.
5. Forced failure at each stage → zero partial state.
6. Transfer dispatch/receive/partial/damaged → transit and totals conserved.
7. Expired batch rejected with cron disabled.
8. Reservation expiry/cancel returns availability.
9. Direct Data API write and direct RPC location bypass denied.
10. Reconciliation query returns zero after each scenario.

## Fixtures

- Deterministic seed data in `supabase/seed.sql` and test factories; never use
  production data. Use fixed dates relative to an injected business date, not
  `now()`, where boundaries matter.
- Isolate tests: separate schema/database per run, cleanup by transaction rollback or
  truncation.

## UI checks

- Rendered pages at 390/768/1440px: overflow, keyboard path, focus restore, error and
  empty states.
- Accessibility: labels, roles, contrast, target sizes; automated scan plus manual
  keyboard pass.
- No console errors; no unhandled promise rejections.

## Reporting

Document what passed, what failed, what was not run and why. Keep
`IMPLEMENTATION_PLAN.md` in sync. A failing lint/type/test/build must be reported, not
hidden behind "pre-existing".
