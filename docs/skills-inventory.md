# Skills inventory — TMS Inventory

Records which skills exist, where they come from, and when to activate them. Update
this file whenever a skill is added, removed or changed. Do not claim a skill is
installed unless its file is present.

## Policy

- Load only skills relevant to the current task; never load the whole set.
- Repository-local skills are authoritative for project rules. They defer to official
  Next.js/Supabase/PostgreSQL documentation for version specifics.
- Third-party skills must be reviewed (instructions, scripts, permissions) before use.
  No package is installed based on a skill's suggestion alone; verify the package name
  and version from the official registry/docs first.
- Secrets are never placed in skills, docs or examples.

## Repository-local skills (created in Phase 0)

All live under `.agents/skills/<name>/SKILL.md` in this repository.

| Skill                             | Source    | Activate when                                                                             | Key references                                 |
| --------------------------------- | --------- | ----------------------------------------------------------------------------------------- | ---------------------------------------------- |
| `retail-inventory-domain`         | This repo | Any stock, batch, expiry, reservation, valuation or reporting logic                       | `docs/inventory-invariants.md`                 |
| `nextjs-fullstack-engineering`    | This repo | App Router pages, Server/Client boundaries, actions, route handlers, data access, caching | `docs/architecture.md`                         |
| `supabase-postgresql`             | This repo | Schema, migrations, RLS, grants, indexes, functions, locks, query plans                   | `docs/er-diagram.md`, Supabase/PostgreSQL docs |
| `inventory-transaction-integrity` | This repo | **Every** inventory mutation (mandatory with the two above)                               | `docs/inventory-invariants.md`                 |
| `enterprise-frontend-design`      | This repo | Screens, tables, forms, dashboards, responsive/mobile workflows                           | `DESIGN.md`                                    |
| `barcode-warehouse-operations`    | This repo | Scanning, labels, receiving/picking/packing, printable documents                          | `DESIGN.md`, `docs/architecture.md`            |
| `procurement-and-supply-chain`    | This repo | Suppliers, requisitions, POs, GRNs, returns, landed cost, schemes                         | `docs/er-diagram.md`                           |
| `inventory-security`              | This repo | Auth, RBAC, location access, API/upload/webhook security, audit                           | `docs/risks.md`                                |
| `software-testing-and-qa`         | This repo | Vitest, pgTAP, integration/concurrency tests, Playwright                                  | `IMPLEMENTATION_PLAN.md`                       |
| `deployment-and-devops`           | This repo | Vercel, Supabase CLI, CI, environments, observability, rollback                           | `README.md`                                    |
| `system-integration`              | This repo | E-commerce/POS/HRM adapters, imports, webhooks, reconciliation                            | `docs/risks.md` (R1, R9)                       |

## Vendored third-party skills

Copied into `.agents/skills/<name>` from upstream and kept byte-for-byte (excluded from
Prettier in `.prettierignore`). They never override project rules: `AGENTS.md`,
`DESIGN.md` and the repository-local skills above win on any conflict, and a vendored
skill may not add dependencies, rewrite accepted design tokens or change inventory
behaviour on its own.

| Skill    | Source                             | Licence                                          | State                                                                                                        |
| -------- | ---------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| `unslop` | https://github.com/heydamir/unslop | CC BY 4.0 (credit Damir Sokolovsky, `@heydamir`) | Installed 2026-12-07. Design craft review only: spacing, colour, icons, copy, type, layout, details, motion. |

`unslop` ships two optional Node scripts. `scripts/snapshot.mjs` and
`scripts/story.mjs` need the `playwright` (or `playwright-core`) package resolvable
from the project and, for the story video, `ffmpeg` on `PATH`. Neither is installed
here, so both scripts exit with `Playwright is not installed`; the skill's audit and
redline instructions work without them. Do not add Playwright as a production
dependency for this — the project already has `@playwright/test` for its own checks.

## Skills available in the environment (not created here)

Discovered in the agent environment; listed for awareness. They are not vendored into
this repository and may change outside it.

| Skill                         | Location                                       | Relevance to TMS Inventory                                                 |
| ----------------------------- | ---------------------------------------------- | -------------------------------------------------------------------------- |
| `supabase`                    | `~/.agents/skills/supabase`                    | High — Supabase products, SSR, RLS, CLI, debugging                         |
| `frontend-design`             | `~/.agents/skills/frontend-design`             | Medium — visual direction for new UI                                       |
| `design-taste-frontend`       | `~/.claude/skills/design-taste-frontend`       | Medium — anti-templated landing/portfolio UI (less relevant for dense ERP) |
| `design-system`               | `~/.agents/skills/design-system`               | Medium — token architecture and component specs                            |
| `design`                      | `~/.agents/skills/design`                      | Low–medium — brand/logo/marketing assets, not ERP screens                  |
| `tdd`                         | `~/.claude/skills/tdd`                         | High in Phase 1 — test-first for inventory operations                      |
| `vercel-react-best-practices` | `~/.claude/skills/vercel-react-best-practices` | High — React/Next performance and data-fetching patterns                   |
| `vercel-react-native-skills`  | `~/.agents/skills/vercel-react-native-skills`  | None — this app is responsive web, not native                              |
| `graphify`                    | `~/.config/opencode/skills/graphify`           | Low — useful only for exploring a large existing codebase                  |
| `find-skills`                 | `~/.agents/skills/find-skills`                 | Low — discovery only; review anything it suggests                          |
| `ponytail` (and variants)     | opencode package cache                         | Low — general coding style; the project rules here take precedence         |
| `customize-opencode`          | built-in                                       | None for product code; only for opencode configuration                     |

## Phase activation map

| Phase | Load                                                                                                                                                                                                                               |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | (docs only) project skills for authoring                                                                                                                                                                                           |
| 1     | `retail-inventory-domain`, `inventory-transaction-integrity`, `supabase-postgresql`, `nextjs-fullstack-engineering`, `inventory-security`, `software-testing-and-qa`, `enterprise-frontend-design`, `barcode-warehouse-operations` |
| 2     | Phase 1 set + `procurement-and-supply-chain`                                                                                                                                                                                       |
| 3     | Phase 1 set (transfers, barcode, security)                                                                                                                                                                                         |
| 4     | Phase 1 set + audit/replenishment parts of the domain skill                                                                                                                                                                        |
| 5     | Phase 1 set + `system-integration`, reporting part of the domain skill                                                                                                                                                             |
| 6     | `inventory-security`, `software-testing-and-qa`, `deployment-and-devops`                                                                                                                                                           |

## Verification before implementation

At the Phase 1 scaffold, confirm against official documentation:

- Current stable Next.js App Router version and the `@supabase/ssr` middleware/cookie
  pattern for that version.
- Supabase publishable/secret key model and `getClaims`/verified-user API.
- `NULLS NOT DISTINCT` availability on the project's PostgreSQL version.
- ZXing browser package name/version and licence.

Record confirmed versions in `package.json` and `IMPLEMENTATION_PLAN.md`. Do not invent
package names from memory.
