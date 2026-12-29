import { useServerFn } from "@tanstack/react-start"
import { useCallback, useEffect, useState } from "react"

import { useLoaded } from "@/features/people/people-hooks"

import { hasJoinCode, joinCodeFrom } from "./short-links"
import { findGroupByJoinCode } from "./short-links.functions"

const TYPING_MS = 300

/**
 * Which of `groups` a search for a join code (or a whole short link) names. The loaded groups carry only the codes that
 * work now, so a code none of them has, such as a pending one, is asked of the backend.
 */
export function useJoinCodeSearch(
  query: string,
  groups: readonly { type: "tg" | "wa"; id: number; joinUrl: string | null }[],
  enabled: boolean
) {
  const code = enabled ? joinCodeFrom(query) : null
  const unknown = code !== null && !groups.some((group) => hasJoinCode(group, code)) ? code : null
  const [asked, setAsked] = useState<string | null>(null)
  useEffect(() => {
    const timer = window.setTimeout(() => setAsked(unknown), TYPING_MS)
    return () => window.clearTimeout(timer)
  }, [unknown])

  const find = useServerFn(findGroupByJoinCode)
  const load = useCallback(() => find({ data: { code: asked ?? "" } }), [find, asked])
  const found = useLoaded(asked !== null && asked === unknown ? load : null).data

  return useCallback(
    (group: (typeof groups)[number]) =>
      hasJoinCode(group, code) || (found !== null && found.type === group.type && found.id === group.id),
    [code, found]
  )
}
