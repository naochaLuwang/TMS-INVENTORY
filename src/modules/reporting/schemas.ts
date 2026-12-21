import { z } from "zod";

const optionalUuid = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.string().uuid("Invalid location.").optional(),
);

export const stockReportQuerySchema = z.object({ loc: optionalUuid });

export const salesReportQuerySchema = z.object({ loc: optionalUuid });

export const movementReportQuerySchema = z.object({
  loc: optionalUuid,
  type: z.preprocess(
    (value) =>
      typeof value === "string" && value.trim() !== ""
        ? value.trim()
        : undefined,
    z.string().max(40).optional(),
  ),
});

export const reportFormatSchema = z.enum(["csv", "xlsx"]).catch("csv");

export type StockReportQuery = z.infer<typeof stockReportQuerySchema>;
export type MovementReportQuery = z.infer<typeof movementReportQuerySchema>;
