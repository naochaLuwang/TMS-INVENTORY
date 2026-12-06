---
name: barcode-warehouse-operations
description: Barcode and warehouse operations for TMS Inventory — EAN/UPC, internal SKUs, batch QR, camera and keyboard-wedge scanning, bins, receiving, picking, packing, dispatch, labels and printable documents. Use for scan flows, warehouse screens and printed output.
---

# Barcode and warehouse operations

Read `DESIGN.md` (mobile workflows) and `docs/architecture.md`. Scanning is an input
method; the atomic RPC remains the only stock writer.

## Barcode rules

- Store barcodes as text, preserve leading zeros, trim whitespace, case-sensitive.
- `product_barcodes` supports multiple aliases per variant: manufacturer (EAN-13,
  UPC-A), internal, legacy. Global uniqueness prevents mis-scans; a duplicate barcode
  must fail loudly at import and creation.
- Internal SKU is human-readable and stable; internal barcode/QR encodes the variant (or
  batch) id/reference, not mutable business fields.
- EAN/UPC checksum validated on entry/import where the symbology requires it.
- Batch QR payload: `batch_id` (opaque), optional variant and expiry for display only;
  never trust scanned expiry for eligibility — the RPC re-checks the database.

## Scanning UX

- Camera (ZXing or equivalent), continuous mode, dedupe within ~2 seconds, audible +
  haptic confirmation, visible last-scan line and running quantity.
- Keyboard-wedge hardware scanners: focused hidden input on scan pages; handle rapid
  key bursts and trailing Enter; never steal focus from forms.
- Manual SKU/barcode entry always available.
- Unknown/ambiguous barcode: show candidate matches with location/batch context; never
  silently pick one.
- Show location + document context permanently. Switching location is deliberate.
- No offline posting in v1; state "Connection required to post stock".

## Warehouse flows

- Receiving: scan PO/GRN → variant → batch/expiry → accepted/damaged qty → review →
  post. Partial deliveries supported.
- Putaway: suggest bin, allow override with reason, record bin movement.
- Picking: FEFO suggestion, scan verification, short-pick reason, no negative stock.
- Packing/dispatch: pack list, seal/carton reference, challan, transit posting.
- Branch receiving: scan transfer, verify quantities, route damage to non-sellable.
- Counts: scan-to-count, blind mode, recount flag, variance review.

## Labels and documents

- Barcode labels (variant/internal), batch QR labels, bin labels.
- Pick lists, packing slips, transfer challans, GRNs, count sheets.
- Print layouts are dedicated (A4 or 4x6 label) with print CSS that hides app chrome;
  verify with PDF/print emulation at the real size.
- Printed documents show document number, date (IST), location, actor and page count;
  never show internal secrets or unauthorised locations.

## Verification

- Test scan → post with camera mock/keyboard input, duplicate scan, unknown barcode,
  expired batch, wrong location.
- Verify printed pages fit and barcodes scan from the output.
- Browser check at 390px for one-handed operation and 1440px for desk workflows.
