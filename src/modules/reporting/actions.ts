"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requirePermission } from "@/lib/auth/session";
import { fromDbError, toActionError } from "@/lib/errors/app-error";
import { runOperation } from "@/lib/errors/run-operation";

export async function sendEodDigestNotificationAction(day: string): Promise<{
  ok?: boolean;
  sent?: number;
  error?: string;
  correlationId?: string;
}> {
  try {
    const data = await runOperation("reporting.eod.send_digest", async () => {
      await requirePermission("admin.roles");
      const supabase = await createClient();
      const { data: rpcData, error } = await supabase.rpc(
        "generate_eod_digest_notifications" as never,
        { p_day: day } as never,
      );
      if (error) throw fromDbError(error);
      return rpcData as unknown as { notifications_sent?: number };
    });
    revalidatePath("/notifications");
    revalidatePath("/reports/eod");
    return { ok: true, sent: Number(data?.notifications_sent ?? 0) };
  } catch (error) {
    const err = toActionError(error);
    return { error: err.error, correlationId: err.correlationId };
  }
}
