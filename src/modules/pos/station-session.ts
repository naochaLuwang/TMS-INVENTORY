import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { fromDbError } from "@/lib/errors/app-error";

const STATION_COOKIE = "tms_pos_station";
const STATION_MAX_AGE = 60 * 60 * 12;

export type PosStationSession = {
  token: string;
  stationId: string;
  stationName: string;
  locationId: string;
  locationCode: string;
  locationName: string;
};

export async function getPosStationToken(): Promise<string | null> {
  const token = (await cookies()).get(STATION_COOKIE)?.value;
  return token && /^[0-9a-f]{64}$/.test(token) ? token : null;
}

export const getPosStationSession = cache(
  async (): Promise<PosStationSession | null> => {
    const token = await getPosStationToken();
    if (!token) return null;

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_pos_station_session", {
      p_token: token,
    });
    if (error) throw fromDbError(error);
    if (!data || typeof data !== "object" || Array.isArray(data)) return null;

    const row = data as Record<string, unknown>;
    if (
      typeof row.station_id !== "string" ||
      typeof row.location_id !== "string"
    ) {
      return null;
    }

    return {
      token,
      stationId: row.station_id,
      stationName: String(row.station_name ?? ""),
      locationId: row.location_id,
      locationCode: String(row.location_code ?? ""),
      locationName: String(row.location_name ?? ""),
    };
  },
);

export async function setPosStationCookie(token: string) {
  (await cookies()).set(STATION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: STATION_MAX_AGE,
  });
}

export async function clearPosStationCookie() {
  (await cookies()).set(STATION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
