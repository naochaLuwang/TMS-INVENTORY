"use client";

import { useState, useTransition } from "react";
import { Check, Copy, BellRing } from "lucide-react";
import { sendEodDigestNotificationAction } from "@/modules/reporting/actions";
import {
  primaryButtonClass,
  secondaryButtonClass,
} from "@/components/shared/form";

export function EodActions({
  day,
  whatsappText,
  canSendDigest,
}: {
  day: string;
  whatsappText: string;
  canSendDigest: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [notifyResult, setNotifyResult] = useState<string | null>(null);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(whatsappText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function handleSendDigest() {
    setNotifyResult(null);
    setNotifyError(null);
    startTransition(async () => {
      const res = await sendEodDigestNotificationAction(day);
      if (res.error) {
        setNotifyError(res.error);
      } else {
        setNotifyResult(
          res.sent && res.sent > 0
            ? `Sent EOD notification to ${res.sent} owner/admin account(s).`
            : "EOD notification already sent for this date.",
        );
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleCopy}
        className={secondaryButtonClass}
      >
        {copied ? (
          <>
            <Check className="mr-1.5 inline size-3.5" />
            Copied WhatsApp summary
          </>
        ) : (
          <>
            <Copy className="mr-1.5 inline size-3.5" />
            Copy WhatsApp summary
          </>
        )}
      </button>

      {canSendDigest ? (
        <button
          type="button"
          onClick={handleSendDigest}
          disabled={pending}
          className={primaryButtonClass}
        >
          <BellRing className="mr-1.5 inline size-3.5" />
          {pending ? "Sending…" : "Send to notifications"}
        </button>
      ) : null}

      {notifyResult ? (
        <span className="text-success text-[12.5px] font-medium">
          {notifyResult}
        </span>
      ) : null}
      {notifyError ? (
        <span className="text-danger text-[12.5px] font-medium">
          {notifyError}
        </span>
      ) : null}
    </div>
  );
}
