import "server-only";

import { createHmac, timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { AppError, type ErrorCode } from "@/lib/errors/app-error";
import { log } from "@/lib/logging/logger";
import { integrationSignaturePayload } from "./integration-signature";

function safeEqualHex(provided: string, expected: string): boolean {
  if (!/^[0-9a-f]{64}$/i.test(provided)) return false;
  const a = Buffer.from(provided, "hex");
  const b = Buffer.from(expected, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function isIntegrationAuthorized(
  request: Request,
  rawBody: string,
): Promise<boolean> {
  const secret = process.env.TMS_INTEGRATION_SECRET?.trim();
  if (!secret) {
    log("warn", "online_hold.auth_failed", { reason: "missing_secret" });
    return false;
  }
  const timestamp = request.headers.get("x-tms-timestamp") ?? "";
  const nonce = request.headers.get("x-tms-nonce") ?? "";
  const signature = request.headers.get("x-tms-signature") ?? "";
  if (!/^\d{10}$/.test(timestamp) || !/^[A-Za-z0-9_-]{16,128}$/.test(nonce)) {
    log("warn", "online_hold.auth_failed", { reason: "invalid_headers" });
    return false;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - Number(timestamp)) > 300) {
    log("warn", "online_hold.auth_failed", { reason: "timestamp_skew" });
    return false;
  }
  const expected = createHmac("sha256", secret)
    .update(
      integrationSignaturePayload({
        timestamp,
        nonce,
        method: request.method,
        pathname: new URL(request.url).pathname,
        body: rawBody,
      }),
    )
    .digest("hex");
  if (!safeEqualHex(signature, expected)) {
    log("warn", "online_hold.auth_failed", { reason: "signature_mismatch" });
    return false;
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("integration_register_nonce", {
    p_nonce: nonce,
    p_timestamp: Number(timestamp),
  });
  if (error || data !== true) {
    log("warn", "online_hold.auth_failed", {
      reason: "nonce_failed",
      message: error?.message,
    });
    return false;
  }
  return true;
}

function statusFor(code: ErrorCode): number {
  if (code === "UNAUTHENTICATED") return 401;
  if (code === "FORBIDDEN" || code === "LOCATION_FORBIDDEN") return 403;
  if (code === "NOT_FOUND") return 404;
  if (code === "RATE_LIMITED") return 429;
  if (code === "INTERNAL") return 500;
  if (code === "VALIDATION_FAILED") return 400;
  return 409;
}

export function integrationErrorResponse(error: unknown) {
  const appError =
    error instanceof AppError
      ? error
      : new AppError("INTERNAL", "Something went wrong.", 500);
  return NextResponse.json(
    {
      error: {
        code: appError.code,
        message: appError.message,
        ...(appError.correlationId
          ? { correlationId: appError.correlationId }
          : {}),
      },
    },
    { status: statusFor(appError.code) },
  );
}
