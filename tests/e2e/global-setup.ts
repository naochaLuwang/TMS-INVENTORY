import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { userFile } from "./helpers";

const sql = (statement: string) =>
  execFileSync("supabase", ["db", "query", "--linked", statement], {
    stdio: "pipe",
  });

export default async function globalSetup() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    throw new Error(
      "E2E requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.",
    );
  }

  const email = `e2e.${Date.now()}@test.local`;
  const password = "TestPass123!";

  const response = await fetch(`${url}/auth/v1/admin/users`, {
    method: "POST",
    headers: {
      apikey: secret,
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password, email_confirm: true }),
  });
  if (!response.ok) {
    throw new Error(`Could not create E2E user: ${await response.text()}`);
  }
  const user = (await response.json()) as { id: string };

  sql(
    `insert into public.user_roles (user_id, role_id) ` +
      `select '${user.id}', id from public.roles where code = 'owner' ` +
      `on conflict do nothing;`,
  );

  writeFileSync(userFile, JSON.stringify({ id: user.id, email, password }));
}
