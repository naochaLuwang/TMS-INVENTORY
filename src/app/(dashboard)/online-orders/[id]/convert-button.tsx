"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { convertOnlineOrderToPosAction } from "@/modules/integrations/order-billing";
import { secondaryLinkClass } from "@/components/shared/form";

export function ConvertToPosButton({
  orderId,
  locationId,
  locationCode,
}: {
  orderId: string;
  locationId: string;
  locationCode: string;
}) {
  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState<string>();
  const router = useRouter();

  async function handleConvert() {
    setIsConverting(true);
    setError(undefined);
    try {
      const result = await convertOnlineOrderToPosAction(orderId, locationId);
      if (!result.ok) {
        setError(result.error);
        setIsConverting(false);
        return;
      }
      router.push(`/pos/sales/${result.saleId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Conversion failed.");
      setIsConverting(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleConvert}
        disabled={isConverting}
        className={secondaryLinkClass}
        title={`Create a POS bill at ${locationCode}`}
      >
        {isConverting ? "Converting…" : `Convert to POS (${locationCode})`}
      </button>
      {error ? (
        <span role="alert" className="text-danger text-[11px]">
          {error}
        </span>
      ) : null}
    </span>
  );
}
