import { z } from "zod";

export const uuid = z.string().uuid("Invalid id.");

export const quantity = z.coerce
  .number()
  .int("Whole units only.")
  .positive("Must be greater than zero.");

export const optionalMoney = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.coerce.number().min(0, "Must be zero or more.").max(1e12).optional(),
);

export const optionalPercent = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.coerce
    .number()
    .min(0, "Must be between 0 and 100.")
    .max(100, "Must be between 0 and 100.")
    .refine(
      (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-9,
      "Use at most 2 decimal places.",
    )
    .optional(),
);

export const optionalInt = z.preprocess(
  (value) =>
    value === "" || value === null || value === undefined ? undefined : value,
  z.coerce.number().int("Whole numbers only.").min(0).optional(),
);

export const optionalText = (max = 200) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() : value),
    z.string().max(max).optional(),
  );

export const checkbox = z.preprocess(
  (value) => value === "on" || value === "true" || value === true,
  z.boolean(),
);

export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input.";
}
