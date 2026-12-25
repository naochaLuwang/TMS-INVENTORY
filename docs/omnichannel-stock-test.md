# Omnichannel Stock Test & Production Rollout Guide

Use this checklist to safely verify end-to-end stock synchronization between **TMS Inventory** (`ops.themakeupstorewangkhei.com`) and **THE MAKEUP STORE** (`themakeupstore`) using a **1-SKU canary** before enabling it across your full catalogue.

---

## 1. Pre-Flight Environment Checklist

### Hostinger — `tms-inventory` (`ops.themakeupstorewangkhei.com`)

- `TMS_INTEGRATION_SECRET`: 32-byte hex secret (must match `themakeupstore` exactly)
- `CRON_SECRET`: 32-byte hex secret for `/api/v1/integrations/online-orders/worker`
- `WEBSITE_BASE_URL`: `https://<your-website-domain>` (no trailing slash)
- `WEBSITE_SUPABASE_URL` & `WEBSITE_SUPABASE_SERVICE_ROLE_KEY`: set to `THE MAKEUP STORE` Supabase project
- **Hostinger Cron Job** (every 2 minutes):
  ```bash
  curl -fsS -X POST "https://ops.themakeupstorewangkhei.com/api/v1/integrations/online-orders/worker" \
    -H "Authorization: Bearer <YOUR_CRON_SECRET>" > /dev/null
  ```

### Hostinger — `themakeupstore` (Website)

- `TMS_INVENTORY_URL`: `https://ops.themakeupstorewangkhei.com`
- `TMS_INTEGRATION_SECRET`: exact same 32-byte hex secret as TMS
- `TMS_INVENTORY_INTEGRATION_ENABLED`: start as `false` for initial deploy, then set to `true` for the canary test below.

---

## 2. Prepare 1 Canary SKU

1. In **TMS → `/locations`**, edit your primary warehouse/store and ensure **Online fulfillment enabled** is checked.
2. In **TMS → `/catalogue`**, click **Sync online products** so barcodes are linked in `external_product_mappings`.
3. Pick **1 test SKU** that has:
   - Real sellable stock in TMS (for example, `5` units at your online-fulfillment location)
   - A matching `barcode` on `themakeupstore`
4. Set `TMS_INVENTORY_INTEGRATION_ENABLED=true` on `themakeupstore` (Hostinger) and restart/redeploy.
   - _All 1,886 variants still default to `inventory_owner = 'website'`, so live orders remain unaffected._
5. In **THE MAKEUP STORE Supabase SQL Editor**, switch **only your 1 test SKU** to TMS ownership by barcode:
   ```sql
   update public.product_variants
   set inventory_owner = 'tms'
   where barcode = 'YOUR-TEST-BARCODE';
   ```

---

## 3. Run the 6 Omnichannel Test Cases

### Test 1 — Worker & Stock Sync Sanity Check

1. Open **TMS → `/online-orders/sync`** and click **Run worker & sweep expired**.
2. Confirm no errors appear in the Outbox queue.

### Test 2 — Online Checkout Hold (`reserve` → `commit` → `bind`)

1. On `themakeupstore`, add **1 unit** of your test SKU to cart and complete a test order (COD or Razorpay).
2. **Verify in TMS:**
   - Open **TMS → `/online-orders/sync`**: a hold appears with status **`committed`** and `website_order_id` populated.
   - Open **TMS → `/stock`**: `reserved` increased by `1` (available = `4`), `on_hand` is still `5`.
3. **Verify on `themakeupstore`:**
   - `product_variants.stock` was **not** double-decremented by the website checkout RPC.

### Test 3 — Order Cancellation (`release`)

1. In `themakeupstore` Admin, **cancel** the test order from Test 2.
2. **Verify in TMS:**
   - **TMS → `/online-orders/sync`**: the hold transitions to **`released`**.
   - **TMS → `/stock`**: `reserved` returns to `0` (available = `5`).

### Test 4 — Order Dispatch / Pickup (`consume`)

1. Place another test order on `themakeupstore` for **1 unit** of the test SKU.
2. In `themakeupstore` Admin, mark the order as **`shipped`** (or **`picked_up`** for BOPIS).
3. **Verify in TMS:**
   - **TMS → `/online-orders/sync`**: the hold transitions to **`consumed`**.
   - **TMS → `/stock`**: `on_hand` decreases by `1` (from `5` to `4`) and `reserved` is `0`.
   - **TMS → `/catalogue/[id]`**: movement history shows the outbound online deduction.

### Test 5 — Order Edit Guard

1. On `themakeupstore` Admin, try to **edit** an order containing the test SKU.
2. **Verify:** It blocks with:
   `Orders containing TMS-managed stock cannot be edited. Cancel and reorder instead.`

### Test 6 — In-Store POS Sale → Website Stock Sync

1. Enable `online_stock_auto_push` in TMS (`integration_settings`) or run a stock push from **TMS → `/catalogue`**.
2. Sell **1 unit** of the test SKU in **TMS → `/pos`**.
3. **Verify on `themakeupstore`:** `product_variants.stock` updates automatically to match TMS available stock (`3`).

---

## 4. Instant Rollback (If Needed at Any Time)

1. Set `TMS_INVENTORY_INTEGRATION_ENABLED=false` on `themakeupstore` in Hostinger and restart, **OR**
2. Revert the test variant in `THE MAKEUP STORE` SQL Editor:
   ```sql
   update public.product_variants
   set inventory_owner = 'website'
   where barcode = 'YOUR-TEST-BARCODE';
   ```
3. Zero customer data or order history is lost.

---

## 5. Full Rollout

Once Tests 1–6 pass cleanly:

1. Ensure all active online SKUs have matching barcodes synced in TMS (`external_product_mappings`) and accurate `on_hand` balances in TMS.
2. Switch synced variants to `inventory_owner = 'tms'` in batches (e.g. by brand or category).
3. Keep monitoring **TMS → `/online-orders/sync`** for the first 48 hours.
