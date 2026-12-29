import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { groupsApi } from "@/features/groups/groups.api.server"
import { adminMiddleware, telegramGroupsWriteMiddleware } from "@/server/auth.middleware"

export const getTelegramGroups = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupsApi(context)).telegram())

export const telegramGroupVisibilityInput = z.object({ telegramId: z.number().int(), hide: z.boolean() })
export const telegramGroupChatInput = z.object({ chatId: z.number().int() })

export const setGroupVisibility = createServerFn({ method: "POST" })
  .middleware([telegramGroupsWriteMiddleware])
  .validator(telegramGroupVisibilityInput)
  .handler(async ({ data, context }) => {
    const updated = await (await groupsApi(context)).hideTelegram(data)
    if (!updated) throw new Error("GROUP_VISIBILITY_NOT_UPDATED")
    return { updated: true as const }
  })

export const leaveTelegramGroup = createServerFn({ method: "POST" })
  .middleware([telegramGroupsWriteMiddleware])
  .validator(telegramGroupChatInput)
  // The backend takes the performer from the access token.
  .handler(async ({ data, context }) => (await groupsApi(context)).leaveTelegram({ chatId: data.chatId }))
