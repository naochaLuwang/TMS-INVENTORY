"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { landingPathForRoles } from "./landing";
import { staffEmailFor } from "./username";

const signInSchema = z.object({
  identifier: z.string().trim().min(1).max(160),
  password: z.string().min(1),
});

export type SignInState = { error?: string };

export async function signIn(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const parsed = signInSchema.safeParse({
    identifier: formData.get("identifier"),
    password: formData.get("password"),
  });

  if (!parsed.success) {
    return { error: "Enter your username and password." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: staffEmailFor(parsed.data.identifier),
    password: parsed.data.password,
  });

  if (error || !data.user) {
    return { error: "Invalid username or password." };
  }

  const { data: roleRows } = await supabase
    .from("user_roles")
    .select("roles(code)")
    .eq("user_id", data.user.id);
  const roleCodes = (roleRows ?? []).flatMap((row) => {
    const role = row.roles as { code: string } | { code: string }[] | null;
    return (Array.isArray(role) ? role : role ? [role] : []).map(
      (entry) => entry.code,
    );
  });

  redirect(landingPathForRoles(roleCodes));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/sign-in");
}
