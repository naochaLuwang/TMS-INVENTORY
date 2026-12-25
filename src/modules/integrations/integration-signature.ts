import { createHash, createHmac, randomUUID } from "crypto";

export function integrationSignaturePayload(input: {
  timestamp: string;
  nonce: string;
  method: string;
  pathname: string;
  body: string;
}): string {
  const bodyHash = createHash("sha256").update(input.body).digest("hex");
  return [
    input.timestamp,
    input.nonce,
    input.method.toUpperCase(),
    input.pathname,
    bodyHash,
  ].join("\n");
}

export function signIntegrationRequest(input: {
  secret: string;
  method: string;
  pathname: string;
  body: string;
  nowMs?: number;
  nonce?: string;
}) {
  const timestamp = Math.floor((input.nowMs ?? Date.now()) / 1000).toString();
  const nonce = input.nonce ?? randomUUID();
  const payload = integrationSignaturePayload({
    timestamp,
    nonce,
    method: input.method,
    pathname: input.pathname,
    body: input.body,
  });
  const signature = createHmac("sha256", input.secret)
    .update(payload)
    .digest("hex");
  return {
    "content-type": "application/json",
    "x-tms-timestamp": timestamp,
    "x-tms-nonce": nonce,
    "x-tms-signature": signature,
  };
}
