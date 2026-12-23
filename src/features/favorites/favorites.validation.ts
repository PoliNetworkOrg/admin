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
