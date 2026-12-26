import { z } from "zod";
import { add, change, restrictions } from "./commerce";

export const previewInput = restrictions.extend({ version: z.int32().nonnegative().optional() });
export const proposal = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("add"), input: add }),
  z.strictObject({ action: z.literal("update"), id: z.uuid(), input: change }),
  z.strictObject({ action: z.literal("replace"), id: z.uuid(), input: add }),
]);
export const confirmation = z.strictObject({ confirmationId: z.uuid() });
export const placement = confirmation.extend({ challengeId: z.uuid().optional() });
export const consent = placement.extend({ approve: z.literal(true) });
export const limitConsent = confirmation.extend({
  approve: z.literal(true), budgetPaise: z.int32().nonnegative(), maxEtaMinutes: z.int32().nonnegative().nullable(),
});
export type Proposal = z.infer<typeof proposal>;
export type Preview = z.infer<typeof previewInput>;
export type Channel = "browser" | "external";
export type Actor = { userId: string; channel: Channel };
