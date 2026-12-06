---
name: nextjs-fullstack-engineering
description: Next.js App Router full-stack patterns for TMS Inventory — Server/Client component boundaries, Server Actions, Route Handlers, server-only domain services, Supabase SSR auth, strict TypeScript, Zod contracts, caching and serverless limits. Use when building or reviewing app pages, APIs, data access or mutations.
---

# Next.js full-stack engineering

Read `docs/architecture.md` and `AGENTS.md`. Verify the installed Next.js version's
official docs before relying on middleware/proxy or cookie APIs (names changed across
recent major versions).

## Boundaries

- Server Components: layouts, initial reads, static structure. Call the server data
  access layer directly; never HTTP-call your own Route Handlers.
- Client Components: interactive tables, filters, forms, scanners. Keep them at the
  leaves; pass serialisable props.
- Server Actions: internal form mutations. Route Handlers (`/api/v1/**`): versioned
  REST, webhooks, integrations.
- Both call the **same** server-only domain services. No duplicated business rules.
- Put `import "server-only"` in data-access/domain modules. Never import them from
  client components or expose secrets.

## Data access

- `src/lib/supabase/server.ts` for request-scoped, cookie-bound clients; a browser
  client only where the browser must query directly (avoid for stock data).
- Resolve the user with the verified-claims API supported by the installed
  `@supabase/ssr`; do not trust `getSession()` alone for authorisation.
- Generated `Database` types; repository functions return narrowed domain types.
- RPC calls are typed; map Postgres errors to `AppError` codes, never leak SQL text.
- No `select *` in UI queries; list explicit columns; paginate server-side.

## Validation and contracts

- Zod schema per operation, shared between form and server. Parse at the boundary.
- Quantity: integer, > 0. Money: decimal string → `NUMERIC`, never `Number` arithmetic
  for totals. Barcode: strip whitespace, preserve leading zeros.
- Responses: `{ data }` or `{ error: { code, message, correlationId, details? } }`.
- Idempotency key required for stock mutations; forwarded to the RPC.

## Caching and freshness

- Authenticated/user/location data: no shared caching (`no-store` / dynamic). Private
  data must not land in a shared cache keyed by URL.
- After commit: invalidate the affected path/tag; let TanStack Query refetch. Realtime
  is a hint only.
- TanStack Query keys include location + filters + page + sort.
- Do not cache RPC results across users.

## Rendering and UX states

- Route-level `loading.tsx`, `error.tsx`, `not-found.tsx`; skeletons matching layout.
- Distinguish empty, filtered-empty, unauthorised, offline and server error.
- Accessible labels, focus management, `aria-live` for async results.
- Mobile flows are task-first; do not shrink desktop tables into unusable grids.

## Serverless

- No in-memory state, timers or work after response. Queue durable work in the DB.
- Bound query cost and payload size; stream/export large reports to Storage.
- Respect execution timeouts; never run unbounded loops over the ledger.

## Definition of done

- `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass (or
  failures reported with output).
- No client bundle contains server-only modules or secrets.
- Authorisation tested server-side, not just by hiding UI.
