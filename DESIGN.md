# DESIGN.md — TMS Inventory

Enterprise retail operations UI. Dense, calm, legible. The interface exists to make
stock decisions fast and safe; decoration is a cost.

Inspiration: Linear, Stripe Dashboard, professional retail ERP. Do not copy layouts;
borrow the restraint.

## Principles

1. Information first: numbers, status, location and next action are visible without
   hover, scroll or modal.
2. One primary action per screen; destructive actions are separated and confirmed.
3. Borders and spacing create structure; shadows and gradients are exceptional.
4. Status is text + colour, never colour alone.
5. Every value shown is real. Unavailable data is labelled, never shown as zero.
6. Desktop is dense; mobile is task-first (scan, receive, pick, count), not a shrunken
   dashboard.

## Design tokens

Defined as CSS variables (Tailwind 4 `@theme` compatible), consumed by shadcn/ui.
Names are semantic; components never hard-code raw hex.

### Colour

| Token                  | Value     | Use                                      |
| ---------------------- | --------- | ---------------------------------------- |
| `--background`         | `#FFFFFF` | page                                     |
| `--surface`            | `#FFFFFF` | cards, tables                            |
| `--surface-muted`      | `#F8FAFC` | app shell, table header, inset panels    |
| `--foreground`         | `#0F172A` | primary text                             |
| `--muted-foreground`   | `#64748B` | secondary text, labels                   |
| `--border`             | `#E2E8F0` | dividers, input borders                  |
| `--border-strong`      | `#CBD5E1` | focused/selected borders                 |
| `--primary`            | `#0F172A` | primary buttons, active nav              |
| `--primary-foreground` | `#FFFFFF` | text on primary                          |
| `--accent`             | `#E11D48` | brand accent, key highlights (sparingly) |
| `--success`            | `#047857` | posted, in stock, received               |
| `--warning`            | `#B45309` | low stock, near expiry, pending          |
| `--danger`             | `#B91C1C` | shortage, expired, destructive           |
| `--info`               | `#0369A1` | in transit, informational                |

Status pairs always include label + subtle background (`success/10`) + border
(`success/30`) + dark text token. Never a saturated filled pill except one critical
alert.

Do not use: large gradients, glassmorphism, purple/indigo "AI" accent, rainbow charts,
oversized rounded cards, glowing shadows, animated counters.

### Typography

- UI: Geist Sans (fallback system stack). Numerals/IDs/SKUs: Geist Mono or
  `font-variant-numeric: tabular-nums`.
- Scale: 12 (meta), 13 (table body, dense UI), 14 (body/forms), 16 (section lead),
  20 (page section), 24–28 (page title). Line height 1.4–1.5.
- Weights: 400 body, 500 labels/emphasis, 600 titles. Avoid 700+ except page title.
- Page title: 24px/600 `tracking-tight`. Subtitle 13px muted. Section title 14px/600.
- No all-caps body text; all-caps only 11px table micro-headers with letter-spacing.

### Spacing, radius, elevation

- 4px grid. Page padding: 24px desktop, 16px mobile. Card padding 16–20px.
- Radii: 6px inputs/buttons, 8px cards/panels, 999px only for status dots/counters.
- Elevation: 1px border + optional `shadow-xs`. Popovers/dialogs may use `shadow-md`.
- Table row height 40px desktop / 44px mobile; sticky header 36px.

### Motion

- 120–160ms ease-out for menus/popovers, 180ms for sheets. Respect
  `prefers-reduced-motion`. No entrance animations on page load, no skeleton shimmer
  loops beyond a slow pulse.

## Layout

- App shell: fixed 232px sidebar (collapsible to icons at `lg`), 56px top bar,
  content max-width 1440px with internal scroll.
- Sidebar groups exactly as the brief (Overview; Inventory; Procurement; Transfers;
  Warehouse; Operations; Reports; Integrations; Settings). Active item: muted
  background + 2px left accent, no pill.
- Page pattern: title + subtitle + primary action on the right → filter bar →
  content table/cards → pagination. KPI strip only on Overview and report pages.
- Mobile: top bar + bottom-safe primary action. Navigation via sheet. No sidebar.

## Components (shadcn/ui + project conventions)

- Button: `default` (primary), `secondary`, `outline`, `ghost`, `destructive`.
  Height 32px desktop / 40px mobile. Icon size 16px. Loading shows spinner + disabled
  state, never a fake success.
- Input/Select: 32px desktop, 40px mobile, 14px text, label above (13px/500), helper
  below, error replaces helper in `danger` with `aria-describedby`.
- Badge: status only, 11–12px, subtle background, dot optional. No decorative badges.
- Card: border, 8px radius, no shadow by default. Header 14px/600 + optional action.
- Dialog/Sheet: max 560px desktop; mobile sheet full-height with sticky footer.
  Destructive confirmations require typing a reason or the document reference.
- Tabs: underline style, 13px, used inside a record (Overview / Lines / History), not
  for top-level navigation.
- Toast: one line, action link optional, no celebratory copy.
- Empty state: title, one sentence, single next action, no illustration art.
- Pagination: 25 default, 50/100 options, "Showing 1–25 of 1,204", keyset/server-driven.

## Data tables

- Server-paginated and server-filtered. Never load the full table to filter client-side.
- Columns: identity first (SKU/name), then location/batch, then quantities, then cost,
  then status, then actions. Right-align numeric columns; tabular numerals.
- Show units and currency explicitly (`₹`, `pcs`). No ambiguous "12".
- Status cell uses the shared status map (document states below). Expiry uses
  "in 23 days" plus the IST date.
- Row actions: max 2 visible + overflow menu. Bulk actions in a sticky bar that names
  the count and scope ("12 selected at Wangkhei").
- Sorting: server-side, single primary sort; show the active sort in the header.
- Filter bar: search, location, brand/category, status, date range. Active filters
  render as removable chips; "Clear" appears only when filters exist.
- Column visibility persists per user; no hidden critical quantity columns.
- Mobile: horizontal scroll with frozen identity column, or a compact card list for
  pick/receive flows. Never truncate quantities or status.
- Loading: skeleton rows matching column widths. Error: inline message + Retry.
  Empty vs error vs no-permission are distinct states.

## Forms

- React Hook Form + Zod, schema shared with the server.
- One column on mobile, two on desktop for short fields; group by meaning
  (Document / Lines / Notes).
- Inline, field-level errors on blur and submit; a summary at the top for long forms.
- Money inputs accept decimals with 2 dp for totals and 4 dp for unit cost; never
  parse floats for arithmetic.
- Quantity inputs are integers, no negatives, no silent clamping — reject with a
  message.
- Autosave is not used for stock documents. Explicit Save/Draft, and the resulting
  state is shown after commit.
- Unsaved-changes guard on navigation.
- Approval steps show exactly what will change (before → after), actor and reason.

## Document status map

| Domain         | States                                                                                                    | Colour                                     |
| -------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Transfer       | Draft, Requested, Approved, Picking, Packed, Dispatched, In Transit, Partially Received, Received, Closed | neutral → info → success                   |
| Purchase order | Draft, Submitted, Approved, Ordered, Partially Received, Received, Closed, Cancelled                      | neutral → info → success; cancelled danger |
| Stock count    | Draft, Counting, Review, Approved, Closed                                                                 | neutral → warning → success                |
| Adjustment     | Draft, Pending Approval, Approved, Posted, Rejected                                                       | warning → success/danger                   |
| Batch          | Healthy, Near Expiry (180/90/60/30), Expired, Quarantined                                                 | success → warning → danger                 |

Discrepancies and shortages remain visible as warning rows with a link to reconcile.
Never auto-hide an unresolved discrepancy.

## Accessibility

- WCAG 2.2 AA contrast for text and UI; check `warning`/`success` on tinted
  backgrounds.
- Visible focus ring (`2px` `--border-strong` offset) on every interactive element.
- Full keyboard operation for tables, dialogs, sheets, scan input and menus.
  `Esc` closes overlays and restores focus to the opener.
- Forms: proper `<label>`, `aria-invalid`, `aria-describedby`, error announced via
  `aria-live`.
- Status changes and scan results announced through a polite live region.
- Tables use real `<table>` semantics, `scope` on headers, caption for context.
- Target size ≥ 24px desktop, ≥ 44px mobile. No hover-only information.
- Charts include a data table or text summary; never rely on colour alone.

## Loading, error and permission states

- Route-level `loading.tsx` skeletons that match the final layout.
- `error.tsx` with a correlation id and Retry; never expose stack traces or SQL.
- Distinguish: no data, no results for filters, no permission, expired session,
  offline, server error.
- Mutation failures preserve user input and state the outcome precisely
  ("Not saved — network error. Check before retrying.").
- Never show a success state for an unconfirmed server response.

## Mobile warehouse workflows

- Task-first home: Scan, Receive, Pick, Count, Transfer status, Alerts.
- Barcode scanning: camera viewfinder with continuous scan, dedupe by barcode within
  2 seconds, audible + haptic confirmation, running line list with quantities.
- Keyboard-wedge hardware scanners supported by a focused hidden input on scan pages.
- Manual SKU/barcode entry always available; never the only option.
- Every scan page shows location context and current document; switching location is
  deliberate, not accidental.
- Large tap targets, sticky primary action, one-handed reach. No complex tables on
  small screens.
- No offline stock posting in v1: show "Connection required to post stock" clearly.
  Queue and replay later only with an explicit idempotency design.

## Anti-patterns / review gate

Reject a UI change if it has: gradients as decoration, glass panels, giant hero cards,
decorative icons without meaning, fake charts, rounded-everything, low-contrast grey
text, colour-only status, unlabelled zeroes, dead buttons, or metrics not backed by a
query. Verify rendered pages in a browser at 390px, 768px and 1440px before calling
UI work done.
