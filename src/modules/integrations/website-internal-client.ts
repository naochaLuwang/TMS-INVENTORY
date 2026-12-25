import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { signIntegrationRequest } from "./integration-signature";

export async function postWebsiteStockCache(
  items: { externalVariantId: string; qty: number }[],
): Promise<{ updated: number }> {
  const base = process.env.WEBSITE_BASE_URL?.replace(/\/+$/, "");
  const secret = process.env.TMS_INTEGRATION_SECRET;
  if (!base || !secret) {
    throw new AppError(
      "INTERNAL",
      "Online store internal endpoint is not configured.",
      503,
    );
  }
  const pathname = "/api/internal/tms-stock";
  const body = JSON.stringify({ items });
  const response = await fetch(`${base}${pathname}`, {
    method: "POST",
    headers: signIntegrationRequest({
      secret,
      method: "POST",
      pathname,
      body,
    }),
    body,
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!response.ok) {
    throw new AppError(
      "INTERNAL",
      `Online store stock display update failed (${response.status}).`,
      502,
    );
  }
  const json = (await response.json().catch(() => null)) as {
    data?: { updated?: number };
  } | null;
  return { updated: Number(json?.data?.updated ?? 0) };
}
