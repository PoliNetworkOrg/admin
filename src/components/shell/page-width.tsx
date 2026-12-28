import { Maximize, Minimize } from "lucide-react"
import { useCallback, useSyncExternalStore } from "react"

import { IconButton } from "@/components/primitives/icon-button"
import { cn } from "@/lib/utils"

// Shared with the pre-paint script in __root.tsx, which sets the attribute before the first paint.
const STORAGE_KEY = "polinetwork-page-width"
const ATTRIBUTE = "data-page-width"
/**
 * On `<html>` while the column moves: the top bar ignores the pointer (`top-bar.tsx`), or its other controls, sliding
 * under a still pointer, would light up and open their tooltips on the way.
 */
const MOVING_ATTRIBUTE = "data-page-width-moving"
/** As long as `columnClass` transitions. */
const MOVE_MS = 320

let moveTimer: number | undefined

function markMoving() {
  window.clearTimeout(moveTimer)
  document.documentElement.setAttribute(MOVING_ATTRIBUTE, "")
  moveTimer = window.setTimeout(() => document.documentElement.removeAttribute(MOVING_ATTRIBUTE), MOVE_MS)
}

function readFullWidth() {
  return document.documentElement.getAttribute(ATTRIBUTE) === "full"
}

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [ATTRIBUTE] })
  return () => observer.disconnect()
}

/**
 * Whether pages drop the template width and fill the column (`full-width:` in Tailwind). One preference for
 * every page, kept in localStorage; `PageBar` and `PageContent` animate their shared edges between the two.
 */
export function usePageWidth() {
  const fullWidth = useSyncExternalStore(subscribe, readFullWidth, () => false)
  const toggleFullWidth = useCallback(() => {
    const next = !readFullWidth()
    markMoving()
    if (next) document.documentElement.setAttribute(ATTRIBUTE, "full")
    else document.documentElement.removeAttribute(ATTRIBUTE)
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "full" : "fixed")
    } catch (error) {
      console.error(error)
    }
  }, [])
  return { fullWidth, toggleFullWidth }
}

const swapIcon =
  "col-start-1 row-start-1 size-4.5 transition-[opacity,scale,filter] duration-200 ease-(--pn-ease-out) motion-reduce:transition-none"
const swapHidden = "scale-50 opacity-0 blur-[2px]"

/**
 * In the top bar once the column is wide enough for full width to gain something: 48px more than the template (1280px,
 * 1600px on Overview, plus both 36px gutters).
 */
export function PageWidthToggle({ wide, className }: { wide: boolean; className?: string }) {
  const { fullWidth, toggleFullWidth } = usePageWidth()
  return (
    <IconButton
      label="Full width"
      icon={Maximize}
      tone={fullWidth ? "info" : "default"}
      aria-pressed={fullWidth}
      onClick={toggleFullWidth}
      className={cn(
        className,
        "hidden",
        wide ? "@min-[1720px]/column:inline-flex" : "@min-[1400px]/column:inline-flex",
        fullWidth && "text-(--pn-accent) hover:text-(--pn-accent)"
      )}
      iconNode={
        <span aria-hidden className="grid place-items-center">
          <Maximize strokeWidth={1.75} className={cn(swapIcon, fullWidth && swapHidden)} />
          <Minimize strokeWidth={1.75} className={cn(swapIcon, !fullWidth && swapHidden)} />
        </span>
      }
    />
  )
}
