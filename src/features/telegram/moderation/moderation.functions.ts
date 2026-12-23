import { createServerFn } from "@tanstack/react-start"

import { telegramModerationManageMiddleware, telegramModerationLogReadMiddleware } from "@/server/auth.middleware"

import { moderationApi } from "./moderation.api.server"
import { actInputSchema, itemListInputSchema, logInputSchema } from "./moderation.validation"

/** Moderation › To handle: the newest open cards of each kind, and how many there are. */
export const getOpenModerationItems = createServerFn({ method: "GET" })
  .middleware([telegramModerationManageMiddleware])
  .handler(async ({ context }) => {
    const api = await moderationApi(context)
    const [counts, reports, reviews, granted] = await Promise.all([
      api.openCounts(),
      api.list({ state: "open", kind: "report" }),
      api.list({ state: "open", kind: "campaign_review" }),
      api.list({ state: "open", kind: "granted_message" }),
    ])
    return {
      counts,
      items: { report: reports.items, campaign_review: reviews.items, granted_message: granted.items },
    }
  })

/** How many cards of each kind are open, for the tabs while another view shows. */
export const getModerationOpenCounts = createServerFn({ method: "GET" })
  .middleware([telegramModerationManageMiddleware])
  .handler(async ({ context }) => (await moderationApi(context)).openCounts())

/** One page of the cards in a state, newest first; `cursor` is the previous page's `nextCursor`. */
export const getModerationItems = createServerFn({ method: "GET" })
  .middleware([telegramModerationManageMiddleware])
  .validator(itemListInputSchema)
  .handler(async ({ data, context }) => (await moderationApi(context)).list(data))

/** The cards that ask for a decision, for the panel: a message sent with a grant only asks to be looked at. */
export const getModerationPendingCount = createServerFn({ method: "GET" })
  .middleware([telegramModerationManageMiddleware])
  .handler(async ({ context }) => {
    const counts = await (await moderationApi(context)).openCounts()
    return counts.report + counts.campaign_review
  })

/**
 * Presses a card's button in the bot, as the signed-in person's Telegram account: same action, permission and records
 * as in Telegram. The backend checks the permission of that one action.
 */
export const actOnModerationItem = createServerFn({ method: "POST" })
  .middleware([telegramModerationManageMiddleware])
  .validator(actInputSchema)
  .handler(async ({ data, context }) => (await moderationApi(context)).act(data))

/** One page of the moderation log, newest first; `cursor` is the previous page's `nextCursor`. */
export const getModerationLog = createServerFn({ method: "GET" })
  .middleware([telegramModerationLogReadMiddleware])
  .validator(logInputSchema)
  .handler(async ({ data, context }) => (await moderationApi(context)).log(data))
