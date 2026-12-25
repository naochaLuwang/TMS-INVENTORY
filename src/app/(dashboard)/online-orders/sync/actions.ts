"use server";

import { revalidatePath } from "next/cache";
import { requireCapability } from "@/lib/auth/viewer";
import { createAdminClient } from "@/lib/supabase/admin";
import { runOutboxWorker } from "@/modules/integrations/outbox-worker";

export async function runOutboxWorkerNowAction() {
  await requireCapability("pos.sell");
  await runOutboxWorker(50);
  revalidatePath("/online-orders/sync");
}

export async function retryOutboxEventAction(formData: FormData) {
  await requireCapability("pos.sell");
  const id = Number(formData.get("id"));
  if (!Number.isInteger(id) || id <= 0) return;

  const admin = createAdminClient();
  await admin
    .from("integration_outbox")
    .update({
      status: "pending",
      next_attempt_at: new Date().toISOString(),
      locked_at: null,
      last_error: null,
    })
    .eq("id", id);

  await runOutboxWorker(20);
  revalidatePath("/online-orders/sync");
}
