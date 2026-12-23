import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

import { ITEM_ACTIONS, ITEM_KINDS, LOG_TYPES, LOG_VIEWS } from "./moderation.types.ts"

/*
 * What the moderation server functions (and their MCP operations) accept, checked before calling the backend, which
 * validates again.
 */

type Input = ApiInput["tg"]

export const itemListInputSchema = z.object({
  /** `open`: waiting for a moderator. `ended`: decided, superseded or expired. */
  state: z.enum(["open", "ended"]),
  kind: z.enum(ITEM_KINDS).optional(),
  /** The previous page's `nextCursor`. */
  cursor: z.object({ at: z.date(), id: z.string() }).optional(),
}) satisfies z.ZodType<Input["moderation"]["list"]>
export type ItemListInput = z.output<typeof itemListInputSchema>

export const actInputSchema = z.object({
  id: z.string().min(1).max(64),
  action: z.enum(ITEM_ACTIONS),
}) satisfies z.ZodType<Input["moderation"]["act"]>
export type ActInput = z.output<typeof actInputSchema>

/** `view` is the dashboard's own: `moderation.api.server.ts` turns it into the backend's `by` and `review`. */
export const logInputSchema = z.object({
  type: z.enum(LOG_TYPES).optional(),
  view: z.enum(LOG_VIEWS).optional(),
  /** The previous page's `nextCursor`. */
  cursor: z.number().int().positive().optional(),
})
export type LogInput = z.output<typeof logInputSchema>
