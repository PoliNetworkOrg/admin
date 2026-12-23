import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"

import { NO_PEOPLE_ROLES } from "@/components/shell/nav"
import { searchReadMiddleware } from "@/server/auth.middleware"

import type { SearchSource } from "./search-doc"
import { kindVisible, SOURCE_KINDS } from "./search-kinds"

export const searchSourceInput = z.object({ kind: z.enum(SOURCE_KINDS) })

/**
 * One kind of the search, whole: the browser searches it in memory. Any account the dashboard admits may call it, so it
 * applies the rule of the kind's own section first; the backend checks its lists on top.
 */
export const getSearchSource = createServerFn()
  .middleware([searchReadMiddleware])
  .validator(searchSourceInput)
  .handler(async ({ data, context }): Promise<SearchSource> => {
    // Drafts also open to whoever a draft is assigned to, which only the backend knows: it returns just those.
    if (!kindVisible(data.kind, context.permissions, { ...NO_PEOPLE_ROLES, regulations: true }))
      return { status: "forbidden" }
    const { loadSearchSource } = await import("./search-sources.server")
    try {
      return await loadSearchSource(data.kind, context)
    } catch (error) {
      console.error(error)
      return { status: "error" }
    }
  })
