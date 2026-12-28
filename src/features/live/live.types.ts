import type { LiveTopic } from "@polinetwork/backend"
import { z } from "zod"

import { everyMember } from "../../lib/api/every-member.ts"

/** Where the browser opens its WebSocket: the only path that accepts one (`src/server/websocket-upgrades.ts`). */
export const LIVE_PATH = "/api/live"

/** What the backend says has changed. */
export const LIVE_TOPICS = everyMember<LiveTopic>()([
  "tg.moderation",
  "tg.auditLog",
  "tg.groups",
  "tg.grants",
  "web.reports",
])

export type { LiveTopic }

/** The server pings this often: a proxy closes a connection that stays silent, and the browser can tell it is lost. */
export const PING_MS = 25_000

/** What the dashboard's server tells the browser. Never data: only what to read again. */
const liveMessageSchema = z.discriminatedUnion("type", [
  /** The backend tells about changes from now on; earlier ones may have been missed. */
  z.object({ type: z.literal("ready") }),
  z.object({ type: z.literal("changed"), topic: z.enum(LIVE_TOPICS) }),
  z.object({ type: z.literal("ping") }),
])

export type LiveMessage = z.infer<typeof liveMessageSchema>

/** The message, or null for one this version doesn't know, such as a topic added by a newer server. */
export function readLiveMessage(text: string): LiveMessage | null {
  try {
    return liveMessageSchema.safeParse(JSON.parse(text)).data ?? null
  } catch (error) {
    console.error(error)
    return null
  }
}
