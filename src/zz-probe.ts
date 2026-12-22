import type { z } from "zod"
import type { ApiOutput } from "@/lib/api/types"
import type { itemPageSchema } from "@/features/telegram/moderation/moderation.contract"
type Out = ApiOutput["tg"]["moderation"]["list"]
type Broken = { items: { nope: number }[] }
declare const out: Out
export const a: z.infer<typeof itemPageSchema> = out
export const b: Broken = out
