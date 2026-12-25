import "server-only";

import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, fromDbError } from "@/lib/errors/app-error";
import { log } from "@/lib/logging/logger";
import type {
  BindOnlineHoldInput,
  CommitOnlineHoldInput,
  ConsumeOnlineHoldInput,
  OnlineHoldResult,
  OnlineReturnResult,
  ReleaseOnlineHoldInput,
  ReserveOnlineHoldInput,
  ReturnOnlineHoldInput,
} from "./online-hold-contract";

export async function runIntegrationOperation<T>(
  operation: string,
  fn: (correlationId: string) => Promise<T>,
): Promise<T> {
  const correlationId = randomUUID();
  const startedAt = Date.now();
  try {
    const result = await fn(correlationId);
    log("info", "integration.completed", {
      operation,
      correlationId,
      durationMs: Date.now() - startedAt,
      outcome: "success",
    });
    return result;
  } catch (error) {
    const appError =
      error instanceof AppError
        ? error
        : new AppError("INTERNAL", "Something went wrong.", 500);
    appError.correlationId = correlationId;
    log("error", "integration.failed", {
      operation,
      correlationId,
      durationMs: Date.now() - startedAt,
      outcome: "error",
      code: appError.code,
    });
    throw appError;
  }
}

function asHoldResult(data: unknown): OnlineHoldResult {
  if (!data || typeof data !== "object") {
    throw new AppError("INTERNAL", "Unexpected integration response.", 500);
  }
  return data as OnlineHoldResult;
}

export async function reserveOnlineHold(
  input: ReserveOnlineHoldInput,
): Promise<OnlineHoldResult> {
  return runIntegrationOperation("online_hold.reserve", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_reserve_hold", {
      p_external_order_id: input.externalOrderId,
      p_lines: input.lines.map((line) => ({
        external_variant_id: line.externalVariantId ?? null,
        barcode: line.barcode ?? null,
        qty: line.qty,
      })),
      p_location_id: input.locationId ?? null,
      p_ttl_minutes: input.ttlMinutes ?? 20,
      p_idempotency_key: input.idempotencyKey ?? null,
    });
    if (error) throw fromDbError(error);
    const result = asHoldResult(data);
    if (!["held", "committed", "consumed"].includes(result.status)) {
      throw new AppError("CONFLICT", `Online hold is ${result.status}.`, 409);
    }
    return result;
  });
}

export async function commitOnlineHold(
  input: CommitOnlineHoldInput,
): Promise<OnlineHoldResult> {
  return runIntegrationOperation("online_hold.commit", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_commit_hold", {
      p_external_order_id: input.externalOrderId,
      p_payment_reference: input.paymentReference ?? null,
      p_idempotency_key: input.idempotencyKey ?? null,
    });
    if (error) throw fromDbError(error);
    const result = asHoldResult(data);
    if (result.status === "expired") {
      throw new AppError("HOLD_EXPIRED", "This stock hold has expired.", 409);
    }
    if (result.status !== "committed") {
      throw new AppError("CONFLICT", `Online hold is ${result.status}.`, 409);
    }
    return result;
  });
}

export async function releaseOnlineHold(
  input: ReleaseOnlineHoldInput,
): Promise<OnlineHoldResult> {
  return runIntegrationOperation("online_hold.release", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_release_hold", {
      p_external_order_id: input.externalOrderId,
      p_idempotency_key: input.idempotencyKey ?? null,
    });
    if (error) throw fromDbError(error);
    return asHoldResult(data);
  });
}

export async function consumeOnlineHold(
  input: ConsumeOnlineHoldInput,
): Promise<OnlineHoldResult> {
  return runIntegrationOperation("online_hold.consume", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_consume_hold", {
      p_external_order_id: input.externalOrderId,
      p_reason: input.reason ?? null,
      p_idempotency_key: input.idempotencyKey ?? null,
    });
    if (error) throw fromDbError(error);
    const result = asHoldResult(data);
    if (result.status !== "consumed") {
      throw new AppError("CONFLICT", `Online hold is ${result.status}.`, 409);
    }
    return result;
  });
}

export async function bindOnlineHold(
  input: BindOnlineHoldInput,
): Promise<OnlineHoldResult> {
  return runIntegrationOperation("online_hold.bind", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_bind_hold", {
      p_external_order_id: input.externalOrderId,
      p_website_order_id: input.websiteOrderId,
      p_idempotency_key: input.idempotencyKey ?? null,
    });
    if (error) throw fromDbError(error);
    return asHoldResult(data);
  });
}

export async function returnOnlineHold(
  input: ReturnOnlineHoldInput,
): Promise<OnlineReturnResult> {
  return runIntegrationOperation("online_hold.return", async () => {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("online_return_hold", {
      p_external_order_id: input.externalOrderId,
      p_lines: input.lines.map((line) => ({
        external_variant_id: line.externalVariantId ?? null,
        barcode: line.barcode ?? null,
        qty: line.qty,
      })),
      p_idempotency_key: input.idempotencyKey,
    });
    if (error) throw fromDbError(error);
    if (!data || typeof data !== "object") {
      throw new AppError("INTERNAL", "Unexpected integration response.", 500);
    }
    return data as OnlineReturnResult;
  });
}
