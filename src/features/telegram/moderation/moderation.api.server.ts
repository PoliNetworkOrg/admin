import type { z } from "zod"

import { env } from "@/env"
import { createUntypedBackendClient } from "@/server/backend.server"

import {
  type ActInput,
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
  /** Presses the card's button in the bot, as the signed-in person's Telegram account. */
  act: (input: ActInput) => Promise<ActResult>
  log: (input: LogInput) => Promise<LogPage>
}

function backendModerationApi(accessToken: string | null): ModerationApi {
  const client = createUntypedBackendClient(accessToken)
  const query = async <T, I>(path: string, input: I, schema: z.ZodType<T>) =>
    schema.parse(await client.query(`tg.${path}`, input))

  return {
    list: (input) => query("moderation.list", { ...input, limit: PAGE_SIZE }, itemPageSchema),
    openCounts: () => query("moderation.openCounts", undefined, openCountsSchema),
    act: async (input) => actResultSchema.parse(await client.mutation("tg.moderation.act", input)),
    log: ({ view, ...input }) =>
      query(
        "auditLog.list",
        { ...input, limit: PAGE_SIZE, ...(view === "review" ? { review: true } : { by: view }) },
        logPageSchema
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
