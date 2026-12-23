import { z } from "zod"

import type { BackendClient } from "@/server/backend.server"

const creationDaysSchema = z.array(
  z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), count: z.number().int().nonnegative() })
)

const creationHistorySchema = z.union([
  creationDaysSchema.transform((days) => ({ days, error: null })),
  z.object({
    days: creationDaysSchema,
    error: z.null(),
  }),
  z.object({ error: z.string(), days: z.null().optional() }),
])

/**
 * New Telegram users per day. Parses the output of `tg.users.getCreationHistory` here, as an older backend answered
 * with the bare array; one without the procedure answers NOT_FOUND.
 */
export async function loadCreationHistory(backend: BackendClient) {
  const result = creationHistorySchema.parse(await backend.tg.users.getCreationHistory.query())
  if (result.error !== null) throw new Error(result.error)
  return result.days
}
