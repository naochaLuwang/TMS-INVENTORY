---
name: retail-inventory-domain
description: Retail inventory domain rules for cosmetics and skincare — ledger, balances, reservations, batches, FEFO/FIFO, classifications, valuation, expiry and reconciliation. Activate for any stock, batch, availability, valuation or inventory reporting logic.
---

# Retail inventory domain

Use before writing any inventory rule. Combine with
`inventory-transaction-integrity` for mutations and `supabase-postgresql` for SQL.

## Read

- `docs/inventory-invariants.md` (authoritative)
- `docs/er-diagram.md`
- `docs/risks.md` (R1, R2, R4, R6, R14, R15)

## Definitions (do not redefine per feature)

- `on_hand`: physical units at a location/classification; includes reserved.
- `reserved`: promised to an open document at the same location; never extra stock.
- `available`: `on_hand(sellable) − reserved`, restricted to eligible batches.
- `in_transit`: dispatched, not yet received/returned; held at the system transit
  location, still counted once in total stock.
- `non_sellable`: tester, GWP, sample, damaged, expired, quarantined.

Classifications: sellable, tester, gwp, sample, damaged, expired, quarantined.

## Rules

1. The ledger is append-only and signed. Balances are derived and guarded; they must
   always equal the ledger sum for their identity `(variant, location, batch, bin,
classification)`.
2. Never edit/delete a posted movement. Correct with a linked reversal or compensating
   movement.
3. Batch-tracked variants always carry a batch on stock movements. Non-batch products
   use `NULL` batch (balance identity handles NULL with `NULLS NOT DISTINCT`).
4. Expiry eligibility uses the IST business date and is checked at allocation/posting,
   not only by cron. Month-only labels (`08/2026`) = last day of month, IST (pending
   business confirmation).
5. FEFO order: `expiry_date ASC NULLS LAST, received_at ASC, batch_id ASC`. FIFO for
   non-expiring products. Manual override needs permission + reason and still rejects
   expired stock.
6. Physical picking strategy is FEFO/FIFO; financial valuation is moving weighted
   average (D6). Do not conflate them. Cost layers are deferred.
7. Money is `NUMERIC`; unit cost 4 dp, line totals rounded to 2 dp, document total is
   the sum of rounded lines. Never use JS floats for money.
8. Internal movements conserve total quantity; only external moves (receipt, sale,
   return, disposal) change the total.
9. Testers/GWP are never available for sale and are valued separately; conversions
   require approval and conserve total units.
10. Counts never overwrite balances; variance becomes an approved adjustment.
11. Sales-dependent metrics stay labelled unavailable/incomplete until verified sales
    integration data exists. No fabricated velocity/turnover.
12. Opening balances are explicit, approved documents — never a silent copy of another
    system's stock.

## Checklist before merging

- [ ] Effect on `on_hand`, `reserved`, `available`, `in_transit` stated for each path.
- [ ] Expiry/batch eligibility enforced in SQL.
- [ ] Ledger rows + balance updates + audit in one transaction.
- [ ] Reversal path exists.
- [ ] Reconciliation query still returns zero.
- [ ] Tests cover expiry, FEFO and conservation for this change.
