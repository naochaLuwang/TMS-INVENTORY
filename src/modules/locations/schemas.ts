import { z } from "zod";
import { checkbox, optionalText, uuid } from "@/lib/validation/common";

export const locationTypes = [
  "warehouse",
  "branch",
  "receiving_zone",
  "dispatch_zone",
  "quarantine_zone",
] as const;

export const locationSchema = z.object({
  code: z
    .string()
    .trim()
    .min(1, "Code is required.")
    .max(32)
    .regex(/^[A-Z0-9-]+$/, "Use A–Z, 0–9 and hyphens."),
  name: z.string().trim().min(1, "Name is required.").max(120),
  type: z.enum(locationTypes),
  address: optionalText(300),
});

export type LocationInput = z.infer<typeof locationSchema>;

export const updateLocationSchema = locationSchema.extend({
  locationId: uuid,
  isActive: checkbox,
  onlineFulfillmentEnabled: checkbox,
});

export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
