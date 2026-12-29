import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"
import { adminMiddleware } from "@/server/auth.middleware"

import { groupsApi } from "./groups.api.server"

/**
 * Whether the groups have short links, and how many the shortener still has to take. Null when that can't be read:
 * the groups pages then show nothing about the sync instead of failing.
 */
export const getShortLinksStatus = createServerFn()
  .middleware([adminMiddleware])
  .handler(async ({ context }) => {
    try {
      return await (await groupsApi(context)).shortLinks()
    } catch (error) {
      console.error(error)
      return null
    }
  })

export const joinCodeInput = z.object({
  code: z.string().trim().min(1).max(32),
}) satisfies z.ZodType<ApiInput["groups"]["search"]["getByJoinCode"]>

/** The group of a join code, also while its short link is pending. Null for a code that names no group. */
export const findGroupByJoinCode = createServerFn()
  .middleware([adminMiddleware])
  .validator(joinCodeInput)
  .handler(async ({ data, context }) => {
    const group = await (await groupsApi(context)).byJoinCode(data)
    // The backend reads the type from a view, so its own type is unknown.
    return group && { ...group, type: z.enum(["tg", "wa"]).parse(group.type) }
  })
