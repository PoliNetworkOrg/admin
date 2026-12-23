import { TRPCClientError } from "@trpc/client"
import type { z } from "zod"

import { env } from "@/env"
import { createBackendClient } from "@/server/backend.server"

import { NO_ANSWER } from "./moderation-copy"
import {
  type ActInput,
  type ActRefusal,
  type ActResult,
  actResultSchema,
  type ItemListInput,
  type ItemPage,
  itemPageSchema,
  type LogInput,
  type LogPage,
  logPageSchema,
  type OpenCounts,
  openCountsSchema,
} from "./moderation.contract"

/** How many rows one request reads. */
export const PAGE_SIZE = 50

/** The backend's `tg.moderation.*` procedures and `tg.auditLog.list`. */
export type ModerationApi = {
  /** Newest first. */
  list: (input: ItemListInput) => Promise<ItemPage>
  openCounts: () => Promise<OpenCounts>
  /** Presses the card's button in the bot, as the signed-in person's Telegram account. Throws when the answer is lost. */
  act: (input: ActInput) => Promise<ActResult | ActRefusal>
  log: (input: LogInput) => Promise<LogPage>
}

/** The backend answers with these before it asks the bot, so nothing happened and its message says why. */
const REFUSALS = ["BAD_REQUEST", "UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND", "PRECONDITION_FAILED"]

/** Parses an answer the published package types as `T`: a copy of the contract that falls behind it does not compile. */
const parse = <T>(schema: z.ZodType<T>, answer: NoInfer<T>): T => schema.parse(answer)

function backendModerationApi(accessToken: string | null): ModerationApi {
  const { moderation, auditLog } = createBackendClient(accessToken).tg

  return {
    list: async (input) => parse(itemPageSchema, await moderation.list.query({ ...input, limit: PAGE_SIZE })),
    openCounts: async () => parse(openCountsSchema, await moderation.openCounts.query()),
    act: async (input) => {
      try {
        return parse(actResultSchema, await moderation.act.mutate(input))
      } catch (error) {
        console.error(error)
        if (error instanceof TRPCClientError && REFUSALS.includes(error.data?.code)) return { refusal: error.message }
        throw new Error(NO_ANSWER)
      }
    },
    log: async ({ view, ...input }) =>
      parse(
        logPageSchema,
        await auditLog.list.query({
          ...input,
          limit: PAGE_SIZE,
          ...(view === "review" ? { review: true } : { by: view }),
        })
      ),
  }
}

type ModerationContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  permissions: readonly string[]
}

/** The moderation API for this request: the sample cards in agent mode, the backend otherwise. */
export async function moderationApi(context: ModerationContext): Promise<ModerationApi> {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN) {
    const { fakeModerationApi } = await import("./moderation.fake.server")
    return fakeModerationApi(context.permissions)
  }
  return backendModerationApi(context.session.accessToken)
}
