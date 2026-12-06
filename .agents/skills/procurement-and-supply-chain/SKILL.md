---
name: procurement-and-supply-chain
description: Procurement domain for TMS Inventory — suppliers, requisitions, approval workflows, purchase orders, GRNs, partial deliveries, quality inspection, purchase returns, free schemes, landed cost and supplier performance. Use for Phase 2 features or any purchasing logic.
---

# Procurement and supply chain

Read `docs/er-diagram.md` (Phase 2), `docs/inventory-invariants.md` and
`docs/risks.md` (R6, R16). Purchasing documents are not stock; only posted GRNs are.

## Lifecycles

Purchase order: Draft → Submitted → Approved → Ordered → Partially Received →
Received → Closed, plus Cancelled/Rejected where valid. Every transition is guarded in
SQL and audited; no skipping steps.

Requisition: Draft → Submitted → Approved/Rejected → Converted (or Closed). Requisition
approval is configurable by role/location.

## Rules

1. Creating, approving or ordering a PO never changes stock.
2. Inventory increases only from a posted GRN (or an explicit authorised opening
   balance / controlled receipt with reason and reference). No duplicate posting when
   procurement is enabled.
3. Partial receipts are normal: track ordered vs accepted vs damaged vs rejected vs
   outstanding per line; prevent over-receipt with locked counters.
4. Only accepted units enter sellable stock. Damaged/rejected units never do; record
   reason and route per policy (return, quarantine, write-off with approval).
5. Costs: supplier cost per unit, landed cost allocation (freight, duty, other) with an
   explicit documented method (by value or by quantity, consistent per GRN), no float
   arithmetic. Update moving average only on receipt.
6. Price history and last cost come from accepted receipts, never from the storefront
   selling price or MRP.
7. Promotional schemes (12+1, free testers, samples, gifts) are explicit lines with
   `scheme_type` and zero/explicit cost so purchased vs promotional stock stays
   distinguishable. Free units still need batches/expiry where applicable.
8. Purchase returns reference the received batch and post negative stock through the
   standard RPC; never edit the original receipt.
9. Supplier records are archived, not deleted, once referenced. Supplier performance
   uses delivered-on-time, accepted/damaged ratio and price variance — labelled when
   data is insufficient.

## Quality inspection

Receiving can hold a line in a receiving/quarantine classification pending inspection;
only the approved quantity is posted as sellable. Inspection outcome and actor are
audited.

## Verification

- Migration + grants: procurement reads restricted to authorised roles; writes
  service/RPC only; anonymous denied.
- Concurrency: duplicate GRN post, two concurrent partial receipts, over-receipt
  attempt.
- Accounting: landed cost totals reconcile; average cost updates only once.
- UI: partial delivery, damaged line, cancellation with audit, filtered history and
  print of the PO/GRN.
