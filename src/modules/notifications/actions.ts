"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth/session";
import { fromDbError } from "@/lib/errors/app-error";
import { notificationReadSchema } from "./schemas";

export async function markNotificationReadAction(
  formData: FormData,
): Promise<void> {
  const parsed = notificationReadSchema.safeParse({
    id: formData.get("id"),
  });
  if (!parsed.success) return;

  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data.id)
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) throw fromDbError(error);
  revalidatePath("/notifications");
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .is("read_at", null);

  if (error) throw fromDbError(error);
  revalidatePath("/notifications");
}
