---
name: enterprise-frontend-design
description: Enterprise retail UI standards for TMS Inventory — dense data tables, information hierarchy, forms, responsive dashboards, design tokens, keyboard navigation, mobile warehouse workflows, loading/error states and browser verification. Use when building or reviewing screens.
---

# Enterprise frontend design

Read `DESIGN.md`. It is authoritative; this skill is the quick operating checklist.

## Direction

White/neutral surfaces, refined type, subtle borders, restrained rose accent, compact
readable tables. Reference Linear and Stripe Dashboard for discipline, not for copying.
No gradients as decoration, glassmorphism, oversized cards, excessive rounding,
decorative charts, animated counters, purple "AI" palettes or dead buttons.

## Information hierarchy

- Page: title + one-line subtitle + one primary action.
- Filters above content; active filters visible and removable.
- Numbers first: quantity, unit, location, batch, expiry, status, then metadata.
- Show context, not duplications: "Wangkhei · 3 batches · nearest expiry 12 Sep".
- Unavailable data is labelled ("sales data not connected"), never rendered as 0.

## Tables

- Server-paginated/filtered/sorted; 25/50/100 page sizes; show range and total.
- Identity column first, numerics right-aligned with `tabular-nums`, explicit units.
- Row height 40px desktop; sticky header; max 2 visible row actions + overflow.
- Bulk bar names the selection scope. Column visibility persists per user.
- Mobile: frozen first column with horizontal scroll, or a task-specific card list.
- States: skeleton, error + retry, empty, filtered-empty, no permission — all distinct.

## Forms

- React Hook Form + Zod; label above, helper below, inline error with `aria-describedby`.
- Group by meaning (Document / Lines / Notes / Attachments). One column mobile.
- Reject invalid quantities/money with a message; never silently clamp.
- Explicit Save/Draft; unsaved-changes guard; confirmation for destructive or posting
  actions with reason and before→after summary.
- Approvals show actor, reason, and exact stock/location effects.

## Accessibility

WCAG 2.2 AA, visible focus rings, full keyboard operation, real table semantics,
`aria-live` for scan/status results, status never colour-only, 44px targets on mobile,
reduced-motion respected. Charts need a text/table alternative.

## Mobile

Task-first: Scan, Receive, Pick, Count. Sticky primary action, large targets, location
context always visible, hardware-scanner input + manual entry, no offline posting in v1.

## Verification (required)

Render and inspect at 390px, 768px and 1440px. Check overflow, keyboard paths, focus
restore, error/empty states and contrast. Screenshots alone are insufficient; use a
browser to interact. Fix real issues, not just visual spacing.
