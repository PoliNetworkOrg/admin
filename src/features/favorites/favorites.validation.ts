import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

export const setFavoriteInputSchema = z.object({
  /** `telegram/users` (`favoriteKey`). */
  section: z
    .string()
    .max(80)
    .regex(/^[a-z0-9-]+\/[a-z0-9-]+$/),
  favorite: z.boolean(),
}) satisfies z.ZodType<ApiInput["me"]["favorites"]["set"]>
export type SetFavoriteInput = z.output<typeof setFavoriteInputSchema>

/** With the account that pressed the star: another tab may have signed in as someone else since. */
export const setMyFavoriteInputSchema = setFavoriteInputSchema.extend({ account: z.string().min(1) })
