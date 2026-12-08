import { ChevronLeft, ChevronRight } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"

import { IconButton } from "@/components/primitives"

import type { PdfFocus } from "./pdf-viewer"
import type { BoxPlacement } from "./signature-box"

/** A box to step to: its `id` is the box's `boxId`. */
export type NavSpot = BoxPlacement & { id: string }

/** How long a box stepped to stays ringed. */
const FLASH_MS = 1600

/** Whether a key press belongs to a field or an open menu or dialog, not to the page. */
function typing(event: KeyboardEvent) {
  const target = event.target
  if (target instanceof HTMLElement) {
    if (target.isContentEditable || target.closest("input, textarea, select, [role='combobox']")) return true
  }
  return document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]') !== null
}

/**
 * Previous and next through the boxes, in the order given (reading order): each step brings the box to the middle of
 * the viewer and rings it for a moment. `[` and `]` step from anywhere on the page outside a field.
 */
export function useSpotNav(spots: NavSpot[], show: (focus: PdfFocus) => void) {
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [flash, setFlash] = useState<{ id: string; count: number } | null>(null)
  const index = spots.findIndex((s) => s.id === currentId)

  function go(by: 1 | -1) {
    if (spots.length === 0) return
    const next = index < 0 ? (by > 0 ? 0 : spots.length - 1) : (index + by + spots.length) % spots.length
    const spot = spots[next]
    setCurrentId(spot.id)
    setFlash((current) => ({ id: spot.id, count: (current?.count ?? 0) + 1 }))
    show({ page: spot.page, y: spot.y + spot.height / 2, height: spot.height })
  }

  useEffect(() => {
    if (!flash) return
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS)
    return () => window.clearTimeout(timer)
  }, [flash])

  const latest = useRef(go)
  useLayoutEffect(() => {
    latest.current = go
  })
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "[" && event.key !== "]") return
      if (event.metaKey || event.ctrlKey || event.altKey || event.repeat || event.isComposing || typing(event)) return
      event.preventDefault()
      latest.current(event.key === "]" ? 1 : -1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return { index: index < 0 ? null : index, count: spots.length, flashing: flash?.id ?? null, go }
}

/** "‹ Spot 2 of 5 ›" in the viewer's toolbar; "5 spots" before the first step. Hidden without at least two boxes. */
export function SpotNav({ nav }: { nav: ReturnType<typeof useSpotNav> }) {
  if (nav.count < 2) return null
  return (
    <div className="flex shrink-0 items-center">
      <IconButton
        label="Previous spot ["
        ariaLabel="Previous spot"
        aria-keyshortcuts="["
        icon={ChevronLeft}
        onClick={() => nav.go(-1)}
      />
      <span className="min-w-[5.5em] text-center text-[13px] text-(--pn-fg-muted) tabular-nums" aria-live="polite">
        {nav.index === null ? (
          `${nav.count} spots`
        ) : (
          <>
            <span className="@max-[520px]:hidden">
              Spot {nav.index + 1} of {nav.count}
            </span>
            <span className="@min-[521px]:hidden">
              {nav.index + 1}/{nav.count}
            </span>
          </>
        )}
      </span>
      <IconButton
        label="Next spot ]"
        ariaLabel="Next spot"
        aria-keyshortcuts="]"
        icon={ChevronRight}
        onClick={() => nav.go(1)}
      />
    </div>
  )
}
