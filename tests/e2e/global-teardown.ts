import { existsSync, readFileSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { userFile, type TestUser } from "./helpers";

export default async function globalTeardown() {
  if (!existsSync(userFile)) return;
  const user = JSON.parse(readFileSync(userFile, "utf8")) as TestUser;
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const sql = `
begin;
alter table public.inventory_movements disable trigger inventory_movements_append_only;
delete from public.inventory_movements where variant_id in (
  select v.id from public.product_variants v
  join public.products p on p.id = v.product_id
  where p.name like 'E2E Product %'
);
delete from public.inventory_balances where variant_id in (
  select v.id from public.product_variants v
  join public.products p on p.id = v.product_id
  where p.name like 'E2E Product %'
);
alter table public.inventory_movements enable trigger inventory_movements_append_only;
delete from public.products where name like 'E2E Product %';
delete from public.locations where code like 'BR-%';
delete from auth.users where id = '${user.id}';
commit;
`;
    execFileSync("psql", [databaseUrl, "-v", "ON_ERROR_STOP=1", "-c", sql], {
      stdio: "pipe",
    });
  }

  rmSync(userFile, { force: true });
}
