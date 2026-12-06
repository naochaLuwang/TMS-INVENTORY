---
name: inventory-security
description: Security requirements for TMS Inventory — verified Supabase JWT checks, RBAC, location-based access, API/CSRF/rate-limit controls, OWASP input handling, secrets, privilege separation, audit trails, secure uploads and integration authentication.
---

# Inventory security

Security is second only to inventory correctness. Read `docs/risks.md` (R5, R11, R13).

## Identity

- Authenticate with Supabase SSR; verify the token/claims on the server using the
  supported verified-user API. Do not trust unverified session payloads, unsigned
  claims, client-supplied actor ids, user ids, role ids or location ids.
- Resolve roles/permissions and location scope from the database for the authenticated
  identity on every request (or a server-side cached, correctly scoped lookup).
- Enforce authorisation in domain services **and** in RLS/RPCs. Hiding UI is not
  authorisation.

## Access control

- Default deny. Owner/super-admin global; others scoped by `user_locations`.
- Every mutation checks permission + target location inside the transaction.
- Treat every exposed RPC as a public API: assume hostile arguments.
- Revoke direct writes to ledger/balances/reservations/audit/idempotency tables.
- Separate migration credentials from runtime credentials. Secret key only in isolated
  server jobs with their own authorisation and audit logging.

## Web/API

- Mutations are POST/PATCH/DELETE with origin/CSRF protection; never via GET.
- Zod validation at boundaries; reject unknown fields; bound string/array sizes.
- Parameterised SQL only; no string-built SQL with user input.
- Rate-limit sensitive endpoints (auth, imports, exports, scans, webhooks).
- Restrict CORS to known origins; security headers set once and reviewed.
- Consistent error responses without stack traces, SQL, secrets or other users' data.
- Idempotency for stock-changing requests; replay protection for webhooks (HMAC +
  timestamp + event id dedupe).

## Files and integrations

- Private buckets; MIME/size allowlist; server-side validation; signed short-lived
  URLs; never trust file extensions or client MIME.
- Integration secrets stored server-side (private schema/env), never returned to the
  browser; webhook signatures verified with timing-safe comparison.
- Least-privilege integration accounts; log integration actions with actor/connection.

## Audit and privacy

- Audit stock/permission/export/import actions with actor, timestamp, entity, reason,
  correlation id; redact secrets and unnecessary PII.
- Do not log tokens, keys, passwords, full card data, or full addresses.
- Prevent shared caching of private data; verify with a cross-user test.

## Required tests

- Anonymous and ordinary-staff direct writes to stock tables fail.
- Direct RPC calls with another location id fail.
- Role/permission escalation attempts fail.
- CSRF/origin-missing mutation rejected.
- Webhook with bad signature/replay rejected.
- Upload with wrong MIME/size rejected.
- Private data not present in shared cache/response for another user.
