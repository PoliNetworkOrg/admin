import { useEffect, useState } from "react"

/**
 * A list's search field, prefilled from the route's `?q=`: a later navigation to the same page with another one (the
 * search, a link) replaces what was typed. `onReplace` returns the list to its first page.
 */
export function useUrlQuery(urlQuery: string, onReplace?: () => void) {
  const [query, setQuery] = useState(urlQuery)
  const [synced, setSynced] = useState(urlQuery)
  if (urlQuery !== synced) {
    setSynced(urlQuery)
    setQuery(urlQuery)
    onReplace?.()
  }
  return [query, setQuery] as const
}

/** Brings the item a link names (`?faq=12`) into view, when it isn't already. */
export function useScrollToLinked(elementId: string | null) {
  useEffect(() => {
    if (elementId) document.getElementById(elementId)?.scrollIntoView({ block: "center" })
  }, [elementId])
}
