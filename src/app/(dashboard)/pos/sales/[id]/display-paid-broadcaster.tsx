"use client";

import { useEffect } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  POS_DISPLAY_BROADCAST,
  posDisplayChannelName,
  type PosDisplayState,
} from "@/lib/pos-display";

export function DisplayPaidBroadcaster({
  locationId,
  locationName,
  customerName,
  invoiceNo,
  grandTotal,
  dueTotal,
}: {
  locationId: string;
  locationName: string;
  customerName: string | null;
  invoiceNo: string;
  grandTotal: number;
  dueTotal: number;
}) {
  useEffect(() => {
    const payload: PosDisplayState = {
      locationId,
      locationName,
      customerName,
      status: "paid",
      items: [],
      subtotal: grandTotal,
      discountTotal: 0,
      extraCharge: 0,
      walletUsed: 0,
      coinsUsed: 0,
      grandTotal,
      payableTotal: dueTotal,
      invoiceNo,
      updatedAt: Date.now(),
    };

    const bc =
      typeof BroadcastChannel !== "undefined"
        ? new BroadcastChannel(POS_DISPLAY_BROADCAST)
        : null;
    bc?.postMessage(payload);

    const supabase = createClient();
    const channel = supabase.channel(posDisplayChannelName(locationId));
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        void channel.send({
          type: "broadcast",
          event: "state",
          payload,
        });
      }
    });

    const timer = window.setTimeout(() => {
      bc?.close();
      void supabase.removeChannel(channel);
    }, 2000);

    return () => {
      window.clearTimeout(timer);
      bc?.close();
      void supabase.removeChannel(channel);
    };
  }, [locationId, locationName, customerName, invoiceNo, grandTotal, dueTotal]);

  return null;
}
