#!/usr/bin/env bash
# Real-PostgreSQL concurrency checks for the stock RPCs.
#
#   set -a; source .env.local; set +a
#   bash supabase/tests/concurrency.sh
#
# Creates a committed fixture (concurrent sessions must see it), runs the races,
# then cleans up. Fails loudly if an invariant is violated.
set -u -o pipefail

: "${DATABASE_URL:?DATABASE_URL is required}"

USER_ID="cccccccc-cccc-4ccc-8ccc-ccccccccccc1"
LOC="cccccccc-cccc-4ccc-8ccc-ccccccccccc2"
PROD="cccccccc-cccc-4ccc-8ccc-ccccccccccc3"
VARIANT="cccccccc-cccc-4ccc-8ccc-ccccccccccc4"
BATCH="cccccccc-cccc-4ccc-8ccc-ccccccccccc5"
REF1="cccccccc-cccc-4ccc-8ccc-ccccccccccc6"
REF2="cccccccc-cccc-4ccc-8ccc-ccccccccccc7"
CLAIMS="{\"sub\":\"$USER_ID\",\"role\":\"authenticated\"}"
FAILURES=0

q() { psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 -tAc "$1"; }
run_sql() { psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1; }

cleanup() {
  run_sql <<SQL
alter table public.inventory_movements disable trigger inventory_movements_append_only;
delete from public.inventory_movements where variant_id = '$VARIANT';
alter table public.inventory_movements enable trigger inventory_movements_append_only;
delete from public.inventory_balances where variant_id = '$VARIANT';
delete from public.stock_reservations where variant_id = '$VARIANT';
delete from public.products where id = '$PROD';
delete from public.locations where id = '$LOC';
delete from private.idempotency_keys where actor_id = '$USER_ID';
delete from auth.users where id = '$USER_ID';
SQL
}
trap cleanup EXIT

check() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "PASS: $name"
  else
    echo "FAIL: $name (expected $expected, got $actual)"
    FAILURES=$((FAILURES + 1))
  fi
}

run_sql <<SQL
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  '$USER_ID', '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'concurrency@test.local', '', now(), now(), now()
);
insert into public.user_roles (user_id, role_id)
select '$USER_ID', id from public.roles where code = 'inventory_manager';
insert into public.locations (id, code, name, type)
values ('$LOC', 'CONC-WH', 'Concurrency Warehouse', 'warehouse');
insert into public.user_locations (user_id, location_id) values ('$USER_ID', '$LOC');
insert into public.products (id, name, track_batches)
values ('$PROD', 'Concurrency Product', true);
insert into public.product_variants (id, product_id, sku, name)
values ('$VARIANT', '$PROD', 'CONC-SKU-1', 'Concurrency Variant');
insert into public.product_batches (id, variant_id, batch_no)
values ('$BATCH', '$VARIANT', 'CONC-B1');
SQL

run_sql <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '$CLAIMS', true);
select public.post_opening_balance(
  '$LOC', '$VARIANT', '$BATCH', null, 'sellable', 1, 5.0, 'CONC-OPEN', 'conc-open-1'
);
commit;
SQL

reserve() {
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 >"$2" 2>&1 <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '$CLAIMS', true);
select public.reserve_stock('$LOC', '$VARIANT', '$BATCH', 1, 'test', '$1', null, 'conc-res-$1');
commit;
SQL
}

reserve "$REF1" /tmp/conc-res-1.log & P1=$!
reserve "$REF2" /tmp/conc-res-2.log & P2=$!
wait "$P1"; S1=$?
wait "$P2"; S2=$?

SUCCESSES=0
[ "$S1" -eq 0 ] && SUCCESSES=$((SUCCESSES + 1))
[ "$S2" -eq 0 ] && SUCCESSES=$((SUCCESSES + 1))
check "only one reservation wins the last unit" "1" "$SUCCESSES"
check "one active reservation row" "1" \
  "$(q "select count(*) from public.stock_reservations where variant_id = '$VARIANT' and status = 'active'")"
check "reserved quantity is exactly one" "1" \
  "$(q "select reserved_qty from public.inventory_balances where variant_id = '$VARIANT'")"

receipt() {
  psql "$DATABASE_URL" -q -v ON_ERROR_STOP=1 >"$1" 2>&1 <<SQL
begin;
set local role authenticated;
select set_config('request.jwt.claims', '$CLAIMS', true);
select public.post_purchase_receipt(
  '$LOC',
  '[{"variant_id":"$VARIANT","batch_id":"$BATCH","qty":2,"unit_cost":6}]'::jsonb,
  'CONC-GRN', 'conc-receipt-1'
);
commit;
SQL
}

receipt /tmp/conc-receipt-1.log & P1=$!
receipt /tmp/conc-receipt-2.log & P2=$!
wait "$P1"; S1=$?
wait "$P2"; S2=$?

check "duplicate receipt applies once" "3" \
  "$(q "select on_hand_qty from public.inventory_balances where variant_id = '$VARIANT'")"
check "duplicate receipt writes one ledger group" "1" \
  "$(q "select count(distinct movement_group_id) from public.inventory_movements where variant_id = '$VARIANT' and movement_type = 'purchase_receipt'")"

if [ "$FAILURES" -gt 0 ]; then
  echo "$FAILURES concurrency check(s) failed"
  exit 1
fi
echo "All concurrency checks passed"
