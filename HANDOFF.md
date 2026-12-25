# TMS Online-Store Integration — Phase 2 Handoff

## Completed (all lint/typecheck/tests/build pass)

| Category                                                                 | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 1 migration** `20261225000100_online_holds_and_outbox.sql`       | Applied; all 173 unit tests pass                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| **Integration code**                                                     | HMAC signing (`integration-signature.ts`), signed website stock‑display client (`website-internal-client.ts`), HTTP auth (`online-hold-http.ts`) all written                                                                                                                                                                                                                                                                                                               |
| **TMS Phase 2 migration** `20261225000200_online_integration_phase2.sql` | Written (968 lines) — includes nonce HMAC replay protection, `integration_request_nonces` table, `online_hold_ref`, `online_reserve_hold`/`commit_hold`/`release_hold`/`consume_hold` wrappers with website_order_id binding, `online_return_hold` with restock, legacy pickup/delivery fulfillment consolidation, `reserve_online_pickup`, `handover_online_pickup`, `system_reserve_online_delivery`, `system_release_online_delivery`, `dispatch_online_delivery` RPCs. |
| **TMS route files**                                                      | All 6 API routes exist under `src/app/api/v1/integrations/online-orders/`: reserve, commit, consume, release, bind, return                                                                                                                                                                                                                                                                                                                                                 |
| **Documentation**                                                        | `IMPLEMENTATION_PLAN.md`, `AGENTS.md`, `.env.example` updated                                                                                                                                                                                                                                                                                                                                                                                                              |
| **Lint/typecheck/build**                                                 | All pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Active (not yet applied/verified)

| Category                                   | What's missing / next step                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TMS migration apply**                    | Run `20261225000200_online_integration_phase2.sql` on TMS Supabase project; then execute smoke‑test SQL (pending)                                                                                                                                                                                                                                                                 |
| **Website migration**                      | Create `20261225000100_tms_inventory_ownership.sql` — adds `inventory_owner text not null default 'website'` column + check constraint `product_variants_inventory_owner_check` to `product_variants` table                                                                                                                                                                       |
| **Website adapter** `lib/tms-inventory.ts` | Must implement: <br>• HMAC checkoutKey validation on `/api/internal/tms-stock` <br>• Pre‑payment reserve via `reserveOnlineHold` <br>• `commitOnlineHold` after Razorpay order creation <br>• `bindOnlineHold` to bind hold to website_order_id <br>• `consumeOnlineHold` on status → `shipped`/`picked_up` <br>• Failure handling: refund via `returnOnlineHold`, outbox enqueue |
| **Outbox worker**                          | Not implemented — needs `SKIP LOCKED` leases, bounded batches, retry, idempotent command processing for: bind, release, consume, return                                                                                                                                                                                                                                           |
| **Checkout wire**                          | `create-order` route + `placeOrder` must: <br>• Require/validate `checkoutKey` <br>• Call `reserveOnlineHold` → `commitOnlineHold` → `bindOnlineHold` before Razorpay order creation <br>• In `placeOrder`: reserve/commit TMS, filter TMS‑managed variants from `p_stock`, bind after order commit, enqueue outbox on failure                                                    |
| **Order edits blocking**                   | TMS‑managed variants cannot be edited — guard in `calculateOrderEdit` (app/actions/order-edits.ts) to throw "Orders containing TMS‑managed stock cannot be edited. Cancel and reorder instead."                                                                                                                                                                                   |
| **Status consume automation**              | Call `consumeOnlineHold` when order status transitions to `shipped` (delivery) or `picked_up` (pickup) — either via trigger or adapter in `updateOrderStatus`                                                                                                                                                                                                                     |

## Critical Constraints / Risks

- **No staging environment** — production DB backup required before any write migration
- **Feature flag** `TMS_INVENTORY_INTEGRATION_ENABLED` defaults **off**; must stay off until full rollout
- **Website remains order‑status source** — TMS cannot directly update order status
- **Legacy fulfillment wrappers** exist in Phase 2 migration; website-side consume triggers needed
- **Razorpay webhook** only changes payment status; captured‑without‑order recovery must be handled in adapter
- **Outbox** uses `integration_outbox` table (Phase 1) with `SKIP LOCKED` leases; worker must process `online_hold.bound`, `online_hold.returned`, `online_hold.consume`, etc.

## Rollout Sequence (recommended)

1. **Apply TMS Phase 2 migration** to local TMS instance → run smoke SQL tests
2. **Create website migration** `20261225000100_tms_inventory_ownership.sql` and apply to website project
3. **Create website adapter** `lib/tms-inventory.ts` with all checkout flow logic
4. **Wire checkout**: update `create-order` route and `placeOrder` to require checkoutKey, call TMS holds, bind after commit
5. **Implement outbox worker** with `SKIP LOCKED` leases and retry
6. **Add order‑edit guard** for TMS variants
7. **Enable feature flag** `TMS_INVENTORY_INTEGRATION_ENABLED` and canary rollout

## Next Move (when resuming)

1. Apply `20261225000200_online_integration_phase2.sql` on TMS and run associated smoke tests
2. Create website migration + adapter
3. Wire checkout flow and outbox worker
4. Run full typecheck/lint/tests/build and verify all pass
5. Document backup, canary rollout, and rollback steps before enabling feature flag
