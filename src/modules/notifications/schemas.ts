import { z } from "zod";
import { uuid } from "@/lib/validation/common";

export const notificationReadSchema = z.object({
  id: uuid,
});

export type NotificationReadInput = z.infer<typeof notificationReadSchema>;
