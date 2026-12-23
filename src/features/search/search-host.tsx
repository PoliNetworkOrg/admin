import { type ComponentType, useEffect, useState } from "react"

import { appToast } from "@/components/shell/toast"

import type { SearchOverlayProps } from "./search-overlay"

/** The overlay's code stays out of every page's bundle, and is there by the time someone reaches for it. */
const loadOverlay = () => import("./search-overlay")

/**
 * The search, mounted by the shell. Once opened it stays mounted, closed: what it loaded and what was typed are there
 * the next time.
 */
export function SearchHost(props: SearchOverlayProps) {
  const { open, onOpenChange } = props
  const [Overlay, setOverlay] = useState<ComponentType<SearchOverlayProps> | null>(null)

  useEffect(() => {
    // Safari has no requestIdleCallback.
    const timer = window.setTimeout(() => {
      loadOverlay().catch((error) => console.error(error))
    }, 2000)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!open || Overlay) return
    let current = true
    loadOverlay().then(
      (module) => current && setOverlay(() => module.SearchOverlay),
      (error) => {
        console.error(error)
        if (!current) return
        onOpenChange(false)
        appToast.error("Couldn't open the search. Reload the page to try again.")
      }
    )
    return () => {
      current = false
    }
  }, [open, Overlay, onOpenChange])

  return Overlay ? <Overlay {...props} /> : null
}
