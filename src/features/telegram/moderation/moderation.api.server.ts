import { TRPCClientError } from "@trpc/client"

import { env } from "@/env"
import { createBackendClient } from "@/server/backend.server"

import { NO_ANSWER } from "./moderation-copy"
import type { ActRefusal, ActResult, ItemPage, LogPage, OpenCounts } from "./moderation.types"
import type { ActInput, ItemListInput, LogInput } from "./moderation.validation"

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

function backendModerationApi(accessToken: string | null): ModerationApi {
  const { moderation, auditLog } = createBackendClient(accessToken).tg

  return {
    list: (input) => moderation.list.query({ ...input, limit: PAGE_SIZE }),
    openCounts: () => moderation.openCounts.query(),
    act: async (input) => {
      try {
        return await moderation.act.mutate(input)
      } catch (error) {
        console.error(error)
        if (error instanceof TRPCClientError && REFUSALS.includes(error.data?.code)) return { refusal: error.message }
        throw new Error(NO_ANSWER)
      }
    },
    log: ({ view, ...input }) =>
      auditLog.list.query({ ...input, limit: PAGE_SIZE, ...(view === "review" ? { review: true } : { by: view }) }),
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
