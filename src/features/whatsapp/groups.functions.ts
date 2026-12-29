import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { groupsApi } from "@/features/groups/groups.api.server"
import { adminMiddleware, whatsappGroupsWriteMiddleware } from "@/server/auth.middleware"

import { whatsappInviteLink } from "./whatsapp.validation"

export const getWhatsappGroups = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => (await groupsApi(context)).whatsapp())

export const whatsappGroupInput = z.object({
  title: z.string().trim().min(1).max(200),
  link: whatsappInviteLink,
  hide: z.boolean().optional(),
})

export const editWhatsappGroupInput = whatsappGroupInput.omit({ hide: true }).extend({ id: z.number() })
export const whatsappGroupIdInput = z.object({ id: z.number() })
export const whatsappGroupVisibilityInput = z.object({ id: z.number().int(), hide: z.boolean() })

/** One group as it is now: its `joinUrl` comes a moment after its invite link is saved. */
export const getWhatsappGroup = createServerFn()
  .middleware([adminMiddleware])
  .validator(whatsappGroupIdInput)
  .handler(async ({ data, context }) => (await groupsApi(context)).whatsappById({ id: data.id }))

export const createWhatsappGroup = createServerFn({ method: "POST" })
  .middleware([whatsappGroupsWriteMiddleware])
  .validator(whatsappGroupInput)
  .handler(async ({ data, context }) => (await groupsApi(context)).addWhatsapp(data))

export const editWhatsappGroup = createServerFn({ method: "POST" })
  .middleware([whatsappGroupsWriteMiddleware])
  .validator(editWhatsappGroupInput)
  .handler(async ({ data, context }) => {
    const updated = await (await groupsApi(context)).editWhatsapp(data)
    if (!updated) throw new Error("NOT_FOUND")
    return updated
  })

export const deleteWhatsappGroup = createServerFn({ method: "POST" })
  .middleware([whatsappGroupsWriteMiddleware])
  .validator(whatsappGroupIdInput)
  .handler(async ({ data, context }) => {
    const deleted = await (await groupsApi(context)).deleteWhatsapp({ id: data.id })
    if (!deleted) throw new Error("NOT_FOUND")
    return { error: null }
  })

export const setWhatsappGroupVisibility = createServerFn({ method: "POST" })
  .middleware([whatsappGroupsWriteMiddleware])
  .validator(whatsappGroupVisibilityInput)
  .handler(async ({ data, context }) => {
    const updated = await (await groupsApi(context)).hideWhatsapp(data)
    if (!updated) throw new Error("GROUP_VISIBILITY_NOT_UPDATED")
    return { updated: true as const }
  })
