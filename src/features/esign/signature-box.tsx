import { Check, X } from "lucide-react"
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react"

import { Sensitive, useUnlessPrivate } from "@/components/primitives"
import { cn } from "@/lib/utils"

import { dropOnPage } from "./placement"

export type BoxPlacement = { page: number; x: number; y: number; width: number; height: number }

type SignatureBoxProps = {
  placement: BoxPlacement
  /** The signer's name, and their role under it. */
  label: string
  role?: string | null
  /** 1-based order shown in the corner when several signers share a document. */
  number?: number
  /** A mark repeats the signer's first signature instead of being a signature of its own. */
  kind?: "signature" | "mark"
  state: "active" | "pending" | "signed"
  /** Draggable, resizable and movable with the arrow keys. */
  editable?: boolean
  /** Drawn with a ring, e.g. while its menu is open elsewhere on the page. */
  highlighted?: boolean
  onChange?: (placement: BoxPlacement) => void
  onRemove?: () => void
  /**
   * The box of a place just signed, over the stamp that replaces it: hidden from assistive tech and the pointer.
   * "fading" dissolves it in 200 ms (after the dialog's 150 ms exit with `afterDialog`), then calls `onLeft`.
   */
  leaving?: "waiting" | "fading"
  afterDialog?: boolean
  onLeft?: () => void
  /** The pointer entered (true) or left (false) the box, e.g. to point out its signer elsewhere on the page. */
  onHover?: (hovering: boolean) => void
  /** A click on a box that isn't editable, e.g. an empty spot opening its signer picker. */
  onActivate?: () => void
  /** Why the box can't be used where it is (`boxProblem`): drawn in red with the reason. */
  problem?: string | null
  /** Identifies the box in the page (`data-box`), e.g. for the spot navigation to find it. */
  boxId?: string
}

const MIN = 0.04

type Drag = {
  mode: "move" | "resize"
  startX: number
  startY: number
  origin: BoxPlacement
  /** Where the pointer holds the box, from its top-left corner, and the box's size, in pixels. */
  grabX: number
  grabY: number
  width: number
  height: number
  /** The pointer now. */
  x: number
  y: number
  /** Another page's place the box moves to if dropped now. */
  target: BoxPlacement | null
  /** The animation frame scrolling the viewer. */
  frame: number | null
}

function stopScrolling(current: Drag | null) {
  if (current?.frame != null) window.cancelAnimationFrame(current.frame)
}

/** The page of the viewer under a point of the screen, if any. */
function pageAt(box: HTMLElement, x: number, y: number) {
  const scroller = box.closest("[data-pdf-scroll]")
  if (!scroller) return null
  const view = scroller.getBoundingClientRect()
  if (y < view.top || y > view.bottom || x < view.left || x > view.right) return null
  for (const element of scroller.querySelectorAll<HTMLElement>("[data-page]")) {
    const r = element.getBoundingClientRect()
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)
      return { element, page: Number(element.dataset.page) }
  }
  return null
}

function arrowDelta(key: string, step: number): [number, number] | null {
  switch (key) {
    case "ArrowLeft":
      return [-step, 0]
    case "ArrowRight":
      return [step, 0]
    case "ArrowUp":
      return [0, -step]
    case "ArrowDown":
      return [0, step]
    default:
      return null
  }
}
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/**
 * Colors come from the light palette in both themes: the box sits on a white sheet of paper.
 *
 * A signature's place on a page, drawn over the PDF in percentages so it follows the zoom. Editable boxes drag from
 * anywhere, resize from the corner handle, and move with the arrow keys (Shift for larger steps, Alt to resize).
 */
export function SignatureBox({
  placement,
  label,
  role,
  number,
  kind = "signature",
  state,
  editable,
  highlighted,
  onChange,
  onRemove,
  leaving,
  afterDialog,
  onLeft,
  onHover,
  onActivate,
  problem,
  boxId,
}: SignatureBoxProps) {
  const unlessPrivate = useUnlessPrivate()
  const who = unlessPrivate(label, "the signer")
  const ref = useRef<HTMLDivElement>(null)
  const detail = kind === "mark" ? (role ? `Mark · ${role}` : "Mark") : role
  const what = kind === "mark" ? "Mark" : "Signature"
  const drag = useRef<Drag | null>(null)
  /** While dragged off its page: where the box is drawn, from its place, and whether it is over no page at all. */
  const [floating, setFloating] = useState<{ dx: number; dy: number; lost: boolean } | null>(null)
  const latest = useRef({ placement, onChange })
  useLayoutEffect(() => {
    latest.current = { placement, onChange }
  })
  // A drag still running when the box goes (another page took it) stops scrolling the viewer.
  useEffect(() => () => stopScrolling(drag.current), [])

  function start(event: PointerEvent<HTMLElement>, mode: "move" | "resize") {
    if (!editable || event.button !== 0 || !ref.current) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    const box = ref.current.getBoundingClientRect()
    drag.current = {
      mode,
      startX: event.clientX,
      startY: event.clientY,
      origin: placement,
      grabX: event.clientX - box.left,
      grabY: event.clientY - box.top,
      width: box.width,
      height: box.height,
      x: event.clientX,
      y: event.clientY,
      target: null,
      frame: null,
    }
    ref.current.focus({ preventScroll: true })
    if (mode === "move") scrollWhileNearEdges()
  }

  /**
   * The box follows the pointer: on its own page it moves there; over another page it is drawn there and moves to it
   * when dropped, re-measured for that page and kept inside it; between pages or off them it is drawn in red, and a
   * drop there leaves it where it last was on a page.
   */
  function follow() {
    const current = drag.current
    const element = ref.current
    const own = element?.parentElement?.getBoundingClientRect()
    const { placement: at, onChange: change } = latest.current
    if (!current || !element || !own || !change) return
    if (current.mode === "resize") {
      const o = current.origin
      const dx = (current.x - current.startX) / own.width
      const dy = (current.y - current.startY) / own.height
      change({ ...o, width: clamp(o.width + dx, MIN, 1 - o.x), height: clamp(o.height + dy, MIN, 1 - o.y) })
      return
    }
    const left = current.x - current.grabX
    const top = current.y - current.grabY
    const under = pageAt(element, current.x, current.y)
    if (!under) {
      current.target = null
      setFloating({ dx: left - (own.left + at.x * own.width), dy: top - (own.top + at.y * own.height), lost: true })
      return
    }
    const r = under.element.getBoundingClientRect()
    const next = dropOnPage(
      under.page,
      (left - r.left) / r.width,
      (top - r.top) / r.height,
      current.width / r.width,
      current.height / r.height
    )
    if (under.page === at.page) {
      current.target = null
      setFloating(null)
      change(next)
      return
    }
    current.target = next
    setFloating({
      dx: r.left + next.x * r.width - (own.left + at.x * own.width),
      dy: r.top + next.y * r.height - (own.top + at.y * own.height),
      lost: false,
    })
  }

  /** Near the top or bottom edge of the viewer, a dragged box scrolls it, so it can reach any page. */
  function scrollWhileNearEdges() {
    const tick = () => {
      const current = drag.current
      const scroller = ref.current?.closest<HTMLElement>("[data-pdf-scroll]")
      if (!current || !scroller) return
      const view = scroller.getBoundingClientRect()
      const edge = 48
      const speed =
        current.y < view.top + edge
          ? -Math.ceil((view.top + edge - current.y) / 4)
          : current.y > view.bottom - edge
            ? Math.ceil((current.y - (view.bottom - edge)) / 4)
            : 0
      if (speed !== 0) {
        const before = scroller.scrollTop
        scroller.scrollTop += speed
        if (scroller.scrollTop !== before) follow()
      }
      current.frame = window.requestAnimationFrame(tick)
    }
    if (drag.current) drag.current.frame = window.requestAnimationFrame(tick)
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = drag.current
    if (!current) return
    current.x = event.clientX
    current.y = event.clientY
    follow()
  }

  function end() {
    const current = drag.current
    drag.current = null
    stopScrolling(current)
    setFloating(null)
    if (!current?.target) return
    const { onChange: change } = latest.current
    // The box moves to the other page's layer: the focus follows it there.
    const id = boxId
    change?.(current.target)
    if (id)
      window.requestAnimationFrame(() =>
        document.querySelector<HTMLElement>(`[data-box="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
      )
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!editable || !onChange) return
    const stepSize = event.shiftKey ? 0.05 : 0.005
    const delta = arrowDelta(event.key, stepSize)
    if (!delta) {
      if ((event.key === "Delete" || event.key === "Backspace") && onRemove) {
        event.preventDefault()
        onRemove()
      }
      return
    }
    event.preventDefault()
    const p = placement
    if (event.altKey)
      onChange({
        ...p,
        width: clamp(p.width + delta[0], MIN, 1 - p.x),
        height: clamp(p.height + delta[1], MIN, 1 - p.y),
      })
    else onChange({ ...p, x: clamp(p.x + delta[0], 0, 1 - p.width), y: clamp(p.y + delta[1], 0, 1 - p.height) })
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: a draggable region, not a group of form controls
    <div
      ref={ref}
      role="group"
      aria-hidden={leaving ? true : undefined}
      inert={leaving !== undefined}
      onAnimationEnd={leaving === "fading" ? onLeft : undefined}
      tabIndex={editable ? 0 : -1}
      data-box={boxId}
      aria-invalid={problem ? true : undefined}
      aria-label={[
        `${what} of ${who}, page ${placement.page + 1}.`,
        problem,
        editable && "Drag it to any page. Arrow keys move it, Alt with arrow keys resizes it.",
      ]
        .filter(Boolean)
        .join(" ")}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => start(event, "move")}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={() => {
        // A cancelled drag (the browser took the pointer) moves nothing to another page.
        if (drag.current) drag.current.target = null
        end()
      }}
      onPointerEnter={onHover && (() => onHover(true))}
      onPointerLeave={onHover && (() => onHover(false))}
      onClick={editable ? undefined : onActivate}
      data-focus-ring="none"
      className={cn(
        "group/box absolute flex flex-col justify-center overflow-hidden rounded-(--pn-r-2) border-2 px-2 text-left select-none",
        "outline-none focus-visible:ring-3 focus-visible:ring-(--pn-focus)/40",
        // An empty spot turning into its signer's box changes colour; the dashed border snaps.
        "transition-[box-shadow,border-color,background-color,color] duration-[120ms,150ms,150ms,150ms] ease-(--pn-ease-out)",
        state === "active" &&
          "border-(--pn-brand-600) bg-[color-mix(in_oklab,var(--pn-brand-100)_85%,transparent)] text-(--pn-brand-700)",
        // The same colour on the white sheet, but opaque: the stamp drawn under a leaving box shows only as it fades.
        state === "active" && leaving && "bg-[color-mix(in_oklab,var(--pn-brand-100)_85%,white)]",
        state === "pending" &&
          "border-dashed border-(--pn-n-500) bg-[color-mix(in_oklab,white_70%,transparent)] text-(--pn-n-600)",
        state === "signed" && "border-(--pn-success-solid) bg-transparent text-(--pn-success-solid)",
        kind === "mark" && state === "active" && "border-dashed",
        highlighted && "ring-4 ring-(--pn-accent)/35",
        // Off any page, or somewhere the backend would refuse: red, with the reason in place of the role.
        (floating?.lost || problem) &&
          "border-solid border-(--pn-danger-solid) bg-[color-mix(in_oklab,white_80%,transparent)] text-(--pn-danger-solid)",
        floating && "z-20 shadow-lg",
        // Only a box that moves takes the finger; on the others it scrolls the page.
        editable && "cursor-move touch-none",
        !editable && onActivate && "cursor-pointer hover:border-(--pn-brand-600)",
        leaving && "pointer-events-none",
        leaving === "fading" &&
          (afterDialog
            ? "animate-[pn-fade-out_200ms_var(--pn-ease-move)_150ms_forwards]"
            : "animate-[pn-fade-out_200ms_var(--pn-ease-move)_forwards]")
      )}
      style={{
        left: `${placement.x * 100}%`,
        top: `${placement.y * 100}%`,
        width: `${placement.width * 100}%`,
        height: `${placement.height * 100}%`,
        transform: floating ? `translate(${floating.dx}px, ${floating.dy}px)` : undefined,
      }}
    >
      {state !== "signed" && (
        <>
          <span className="flex min-w-0 items-center gap-1.5 text-[clamp(9px,1.6cqw,13px)] leading-tight font-semibold">
            {number !== undefined && (
              <span className="inline-grid size-[1.4em] shrink-0 place-items-center rounded-full bg-current text-[0.85em] tabular-nums">
                <span className="text-white">{number}</span>
              </span>
            )}
            <span className="truncate">
              <Sensitive>{label}</Sensitive>
            </span>
          </span>
          {floating?.lost ? (
            <span className="truncate text-[clamp(8px,1.4cqw,12px)] leading-tight font-medium">Drop it on a page</span>
          ) : problem ? (
            <span className="truncate text-[clamp(8px,1.4cqw,12px)] leading-tight font-medium">{problem}</span>
          ) : (
            detail && <span className="truncate text-[clamp(8px,1.4cqw,12px)] leading-tight opacity-80">{detail}</span>
          )}
        </>
      )}
      {state === "signed" && (
        <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-(--pn-success-solid) text-white">
          <Check aria-hidden className="size-3.5" />
        </span>
      )}
      {editable && onRemove && (
        <button
          type="button"
          aria-label={`Remove this ${what.toLowerCase()} of ${who}`}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onRemove}
          className="absolute top-0.5 right-0.5 grid size-6 place-items-center rounded-full text-(--pn-fg-muted) opacity-0 transition-opacity duration-120 group-hover/box:opacity-100 group-focus-within/box:opacity-100 hover:bg-(--pn-hover) hover:text-(--pn-accent)"
        >
          <X aria-hidden className="size-3.5" />
        </button>
      )}
      {editable && (
        <span
          aria-hidden
          onPointerDown={(event) => start(event, "resize")}
          onPointerMove={move}
          onPointerUp={end}
          className="absolute right-0 bottom-0 size-4 cursor-nwse-resize"
        >
          <span className="absolute right-0.5 bottom-0.5 size-2 rounded-[2px] border-r-2 border-b-2 border-current" />
        </span>
      )}
    </div>
  )
}
