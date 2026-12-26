import { Minus, Plus, ScanLine } from "lucide-react"
import type { PDFDocumentProxy, PDFPageProxy, RenderTask, TextLayer } from "pdfjs-dist"
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { z } from "zod"

import { IconButton, InlineAlert, usePrivacy, useUnlessPrivate } from "@/components/primitives"
import { cn } from "@/lib/utils"

import type { TextAnchor } from "./places"
import { useFillHeight } from "./use-fill-height"

export type PageSize = { width: number; height: number }

/** A page and a fraction of its height; with `ifHidden`, only brought into view when `y ± height / 2` isn't. */
export type PdfFocus = { page: number; y: number; height?: number; ifHidden?: boolean }

/**
 * What the viewer shows: the page in its middle, and the band of that page on screen (fractions of its height).
 * `browsed`: the user has scrolled the pages themselves (wheel, touch, keys, scrollbar) since the document came.
 */
export type PdfView = { page: number; top: number; bottom: number; browsed: boolean }

/** Read from outside, e.g. to put a new box on the page the user is looking at. */
export type PdfViewerHandle = { view: () => PdfView | null }

type PdfViewerProps = {
  /**
   * The PDF bytes; while null the pages show as blank sheets of the right size. New bytes replace each page once it's
   * drawn again, without blank sheets in between.
   */
  data: Uint8Array | null
  /**
   * Displayed page sizes in points (crop box after rotation), so the layout is right before rendering. Without them
   * they are read from the document once it has loaded.
   */
  pages?: PageSize[]
  /** A bounded viewer inside a dialog instead of filling the dashboard; overrides `fill`. */
  compact?: boolean
  /** Content over each page, positioned with percentages of the page (`absolute inset-0` layer). */
  overlay?: (page: number) => ReactNode
  /** A click on a page, at fractions of its width and height from the top-left corner. */
  onPageClick?: (page: number, x: number, y: number) => void
  /** Pointer style over pages, e.g. "crosshair" while placing a signature. */
  cursor?: "default" | "crosshair"
  /** A point to bring to the middle of the viewer whenever a new one is passed. */
  focus?: PdfFocus | null
  /**
   * Replaces "Page n of total" in the toolbar while set, e.g. what the next click on a page does; announced politely.
   * Below 448px of toolbar the zoom controls hide meanwhile.
   */
  status?: string | null
  /** A control after the status, e.g. Cancel while placing a box. */
  statusAction?: ReactNode
  /** Controls after "Page n of total", e.g. Move box or Change PDF; hidden while `status` is set. */
  toolbarStart?: ReactNode
  /** A page of the current `data` has been drawn (0-based). */
  onPainted?: (page: number) => void
  /**
   * Fills the page's scroll container down to its bottom padding (default). Off, the viewer takes the full height of
   * its parent, which sizes it.
   */
  fill?: boolean
  /** The viewer's own words (page counter, zoom, errors) in Italian, for the Italian Regolamenti pages. */
  locale?: "en" | "it"
  /** A published public document: its pages stay readable in privacy mode. */
  publicDocument?: boolean
  /** Extra classes on the frame, e.g. `min-h-0` in a dialog that must fit short windows. */
  className?: string
  handleRef?: Ref<PdfViewerHandle>
}

const COPY = {
  en: {
    page: (n: number) => `Page ${n}`,
    pageOf: (n: number, total: number) => `Page ${n} of ${total}`,
    loading: "Loading PDF…",
    failed: "Couldn't display the PDF.",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    fit: "Fit width",
    pages: "PDF pages",
    goTo: (n: number) => `Go to page ${n}`,
    link: "Link",
  },
  it: {
    page: (n: number) => `Pagina ${n}`,
    pageOf: (n: number, total: number) => `Pagina ${n} di ${total}`,
    loading: "Caricamento del PDF…",
    failed: "Non è stato possibile mostrare il PDF.",
    zoomOut: "Riduci",
    zoomIn: "Ingrandisci",
    fit: "Adatta alla larghezza",
    pages: "Pagine del PDF",
    goTo: (n: number) => `Vai alla pagina ${n}`,
    link: "Collegamento",
  },
} as const

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2] as const
const PAGE_GAP = 16

type Pdfjs = typeof import("pdfjs-dist")
type LoadingTask = ReturnType<Pdfjs["getDocument"]>
/** A loaded document and the bytes it came from. */
type Doc = { pdf: PDFDocumentProxy; pdfjs: Pdfjs; data: Uint8Array; pages: PageSize[] }

let pdfjsPromise: Promise<Pdfjs> | null = null

/** pdf.js loads on demand, in the browser only. */
function loadPdfjs() {
  pdfjsPromise ??= import("pdfjs-dist").then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
    return pdfjs
  })
  return pdfjsPromise
}

/**
 * The dashboard's own PDF viewer (pdf.js), so every browser shows documents the same way and signatures can be placed
 * on them. Pages render lazily as they near the viewport, at the device pixel ratio; signature appearances are drawn.
 * Their text can be selected and copied, and their links followed: one inside the document (a table of contents)
 * scrolls the viewer to its destination, a web link opens in a new tab. While a crosshair places a box, a click on a
 * page goes to `onPageClick` instead.
 */
export function PdfViewer({
  data,
  pages: providedPages,
  compact = false,
  overlay,
  onPageClick,
  cursor = "default",
  focus,
  status,
  statusAction,
  toolbarStart,
  onPainted,
  fill = true,
  locale = "en",
  publicDocument = false,
  className,
  handleRef,
}: PdfViewerProps) {
  const copy = COPY[locale]
  const scrollRef = useRef<HTMLDivElement>(null)
  const fillHeight = useFillHeight<HTMLDivElement>()
  const [containerWidth, setContainerWidth] = useState(0)
  const [zoom, setZoom] = useState<number | "fit">("fit")
  const [doc, setDoc] = useState<Doc | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [currentPage, setCurrentPage] = useState(0)

  // Without page sizes (a receipt preview), they come from the document once it has loaded.
  const inferPages = !providedPages?.length
  const pages = providedPages?.length ? providedPages : (doc?.pages ?? [])

  // A new version replaces the shown one page by page (see PdfPage), so the previous document stays until then.
  const loaded = useRef<LoadingTask | null>(null)
  /** Shown until the pages have moved to the next document. */
  const retired = useRef<LoadingTask | null>(null)
  useEffect(() => {
    if (!data) return
    let cancelled = false
    let task: LoadingTask | null = null
    setError(null)
    loadPdfjs()
      .then(async (pdfjs) => {
        // Cleaned up while pdf.js was loading: a task created now would never be destroyed.
        if (cancelled) return
        // pdf.js takes ownership of the buffer: give it a copy.
        task = pdfjs.getDocument({ data: data.slice() })
        const pdf = await task.promise
        const sizes: PageSize[] = []
        if (inferPages) {
          for (let number = 1; number <= pdf.numPages; number++) {
            if (cancelled) return
            const page = await pdf.getPage(number)
            const { width, height } = page.getViewport({ scale: 1 })
            sizes.push({ width, height })
          }
        }
        if (cancelled) return
        retired.current = loaded.current
        loaded.current = task
        setDoc({ pdf, pdfjs, data, pages: sizes })
      })
      .catch((cause) => {
        console.error(cause)
        if (!cancelled) setError(copy.failed)
      })
    return () => {
      cancelled = true
      // Still loading, or loaded for data that has already changed again: it will never be shown.
      if (task !== loaded.current) void task?.destroy()
    }
  }, [data, inferPages])

  // The pages have moved to the new document (their effects ran before this one): the old one can go.
  useEffect(() => {
    void retired.current?.destroy()
    retired.current = null
  }, [doc])
  useEffect(
    () => () => {
      void retired.current?.destroy()
      void loaded.current?.destroy()
    },
    []
  )

  // A page of the previous document may still finish drawing while the next one loads: only the current data counts.
  const latest = useRef({ data, onPainted })
  useLayoutEffect(() => {
    latest.current = { data, onPainted }
  })
  const painted = useCallback((page: number, drawn: Doc) => {
    if (drawn.data === latest.current.data) latest.current.onPainted?.(page)
  }, [])

  useEffect(() => {
    const element = scrollRef.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setContainerWidth(entry.contentRect.width))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const maxWidth = Math.max(...pages.map((p) => p.width), 1)
  // Fit: the widest page fills the column, up to 1.5× its size in points.
  const fitScale = containerWidth > 0 ? Math.min((containerWidth - 32) / maxWidth, 1.5) : 0
  const scale = zoom === "fit" ? fitScale : zoom

  /** The point in the middle of the viewer, which stays there when the scale changes. */
  const reading = useRef<{ page: number; y: number } | null>(null)
  const previousScale = useRef(0)
  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!container) return
    if (previousScale.current > 0 && reading.current) centerOn(container, reading.current.page, reading.current.y)
    previousScale.current = scale
    reading.current = middleOf(container)
  }, [scale])

  // After the scale's effect, so a focus that changes with the scale wins; zooming alone doesn't bring it back. Both
  // are layout effects, so the first frame with the pages already shows the right spot.
  const laidOut = scale > 0
  useLayoutEffect(() => {
    const container = scrollRef.current
    if (!focus || !laidOut || !container) return
    if (focus.ifHidden && inView(container, focus.page, focus.y, focus.height ?? 0)) return
    centerOn(container, focus.page, focus.y)
  }, [focus, laidOut])

  /** The user scrolled the pages themselves since the document came; programmatic scrolls don't count. */
  const browsed = useRef(false)
  useEffect(() => {
    browsed.current = false
  }, [data])
  useImperativeHandle(
    handleRef,
    () => ({
      view: () => {
        const container = scrollRef.current
        return container ? { ...shownBand(container), browsed: browsed.current } : null
      },
    }),
    []
  )
  const markBrowsed = () => {
    browsed.current = true
  }

  /** Follows a link inside the document: its destination goes to the top of the viewer. */
  const navigate = useCallback((page: number, y: number) => {
    const container = scrollRef.current
    if (container) scrollToTop(container, page, y)
  }, [])

  function step(direction: 1 | -1) {
    const current = zoom === "fit" ? fitScale : zoom
    const next =
      direction > 0 ? ZOOMS.find((z) => z > current + 0.01) : [...ZOOMS].reverse().find((z) => z < current - 0.01)
    if (next) setZoom(next)
  }

  return (
    <div
      ref={fill && !compact ? fillHeight.ref : undefined}
      style={fill && !compact ? fillHeight.style : undefined}
      className={cn(
        "flex flex-col overflow-hidden rounded-(--pn-r-5) border border-(--pn-line)",
        compact ? "h-80" : fill ? "h-[calc(100dvh-210px)] min-h-[480px]" : "h-full min-h-[480px]",
        className
      )}
    >
      <div className="@container flex h-11 shrink-0 items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-surface) px-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span
            className={cn(
              "min-w-0 truncate px-2 text-[13px] tabular-nums",
              status ? "text-(--pn-fg)" : "text-(--pn-fg-muted)"
            )}
            aria-live="polite"
          >
            {status ||
              (pages.length ? copy.pageOf(Math.min(currentPage + 1, pages.length), pages.length) : copy.loading)}
          </span>
          {statusAction && <div className="shrink-0">{statusAction}</div>}
          {!status && toolbarStart && <div className="flex shrink-0 items-center">{toolbarStart}</div>}
        </div>
        <div className={cn("flex shrink-0 items-center gap-0.5", status && "@max-md:hidden")}>
          <IconButton label={copy.zoomOut} icon={Minus} onClick={() => step(-1)} disabled={scale <= ZOOMS[0] + 0.01} />
          <span className="w-12 text-center text-[13px] text-(--pn-fg-muted) tabular-nums">
            {scale > 0 ? `${Math.round(scale * 100)}%` : ""}
          </span>
          <IconButton
            label={copy.zoomIn}
            icon={Plus}
            onClick={() => step(1)}
            disabled={scale >= ZOOMS.at(-1)! - 0.01}
          />
          <IconButton
            label={copy.fit}
            icon={ScanLine}
            onClick={() => setZoom("fit")}
            tone={zoom === "fit" ? "info" : undefined}
          />
        </div>
      </div>
      <div
        ref={scrollRef}
        // A tab stop, so the keyboard scrolls the pages (arrows, Page Up/Down, Space) once it is focused.
        tabIndex={0}
        role="region"
        aria-label={copy.pages}
        className="min-h-0 flex-1 overflow-auto bg-(--pn-sunken) focus-visible:outline-offset-[-2px]"
        data-pdf-scroll
        onScroll={(event) => {
          const point = middleOf(event.currentTarget)
          reading.current = point
          // The page in the middle of the viewer, whatever its zoom: a page taller than the viewer counts too.
          if (point) setCurrentPage(point.page)
        }}
        onWheel={markBrowsed}
        onTouchMove={markBrowsed}
        onKeyDown={markBrowsed}
        onPointerDown={(event) => {
          // The scrollbar: a press on the region itself, not on a page.
          if (event.target === event.currentTarget) markBrowsed()
        }}
      >
        {error ? (
          <div className="p-4">
            <InlineAlert>{error}</InlineAlert>
          </div>
        ) : (
          <div className="flex w-max min-w-full flex-col items-center p-4" style={{ gap: PAGE_GAP }}>
            {scale > 0 &&
              pages.map((size, index) => (
                <PdfPage
                  // biome-ignore lint/suspicious/noArrayIndexKey: pages are positional
                  key={index}
                  index={index}
                  size={size}
                  scale={scale}
                  doc={doc}
                  root={scrollRef}
                  cursor={cursor}
                  onPainted={painted}
                  onClick={onPageClick}
                  onNavigate={navigate}
                  label={copy.page(index + 1)}
                  goToLabel={copy.goTo}
                  linkLabel={copy.link}
                  publicDocument={publicDocument}
                >
                  {overlay?.(index)}
                </PdfPage>
              ))}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Scrolls the viewer, not the page around it as scrollIntoView would, so a point of a page (a fraction of its height)
 * is in the middle. Never smoothly: like navigation, it doesn't animate.
 */
function centerOn(container: HTMLElement, page: number, y: number) {
  const element = container.querySelector<HTMLElement>(`[data-page="${page}"]`)
  if (!element) return
  const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
  const top = offset + element.offsetHeight * y - container.clientHeight / 2
  container.scrollTo({ top: Math.max(0, top), behavior: "instant" })
}

/** Scrolls the viewer so a point of a page (a fraction of its height) is just below its top edge. */
function scrollToTop(container: HTMLElement, page: number, y: number) {
  const element = container.querySelector<HTMLElement>(`[data-page="${page}"]`)
  if (!element) return
  const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop
  container.scrollTo({ top: Math.max(0, offset + element.offsetHeight * y - PAGE_GAP), behavior: "instant" })
}

/** Whether the band of a page `y ± height / 2` (fractions of its height) is entirely inside the viewer. */
function inView(container: HTMLElement, page: number, y: number, height: number) {
  const element = container.querySelector<HTMLElement>(`[data-page="${page}"]`)
  if (!element) return false
  const box = element.getBoundingClientRect()
  const view = container.getBoundingClientRect()
  const top = box.top + box.height * (y - height / 2)
  const bottom = box.top + box.height * (y + height / 2)
  return top >= view.top && bottom <= view.top + container.clientHeight
}

/** The page in the middle of the viewer and the band of it on screen, in fractions of its height. */
function shownBand(container: HTMLElement): Omit<PdfView, "browsed"> {
  const point = middleOf(container)
  const element = point && container.querySelector<HTMLElement>(`[data-page="${point.page}"]`)
  if (!point || !element) return { page: 0, top: 0, bottom: 1 }
  const box = element.getBoundingClientRect()
  const view = container.getBoundingClientRect()
  const top = (view.top - box.top) / box.height
  const bottom = (view.top + container.clientHeight - box.top) / box.height
  return { page: point.page, top: Math.max(top, 0), bottom: Math.min(bottom, 1) }
}

/** The point of a page in the middle of the viewer, the inverse of `centerOn`. */
function middleOf(container: HTMLElement) {
  const middle = container.getBoundingClientRect().top + container.clientHeight / 2
  let point: { page: number; y: number } | null = null
  for (const element of container.querySelectorAll<HTMLElement>("[data-page]")) {
    const box = element.getBoundingClientRect()
    point = { page: Number(element.dataset.page), y: (middle - box.top) / box.height }
    if (middle < box.bottom + PAGE_GAP / 2) break
  }
  return point
}

type PdfPageProps = {
  index: number
  size: PageSize
  scale: number
  doc: Doc | null
  root: React.RefObject<HTMLDivElement | null>
  cursor: "default" | "crosshair"
  onPainted: (index: number, doc: Doc) => void
  onClick?: (page: number, x: number, y: number) => void
  /** A link inside the document was followed, to a page and a fraction of its height. */
  onNavigate: (page: number, y: number) => void
  /** The page canvas's accessible name ("Page 2"). */
  label: string
  /** A link's accessible name, from the page it leads to (1-based). */
  goToLabel: (page: number) => string
  /** A web link's tooltip in privacy mode, in place of its address. */
  linkLabel: string
  publicDocument: boolean
  children?: ReactNode
}

/** A link annotation, in fractions of its page: to a point of the document, or to a web address. */
type PageLink = { x: number; y: number; width: number; height: number } & (
  | { to: { page: number; y: number } }
  | { url: string }
)

function PdfPage({
  index,
  size,
  scale,
  doc,
  root,
  cursor,
  onPainted,
  onClick,
  onNavigate,
  label,
  goToLabel,
  linkLabel,
  publicDocument,
  children,
}: PdfPageProps) {
  const unlessPrivate = useUnlessPrivate()
  const { privacy } = usePrivacy()
  const hidden = publicDocument ? undefined : ""
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const textRef = useRef<HTMLDivElement>(null)
  const [links, setLinks] = useState<PageLink[]>([])
  const placing = cursor === "crosshair"
  const [near, setNear] = useState(false)
  const [rendered, setRendered] = useState(false)
  const width = Math.round(size.width * scale)
  const height = Math.round(size.height * scale)

  useEffect(() => {
    const element = wrapperRef.current
    if (!element) return
    const nearObserver = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), {
      root: root.current,
      rootMargin: "800px 0px",
    })
    nearObserver.observe(element)
    return () => nearObserver.disconnect()
  }, [root])

  /** The page size whose drawing the canvas holds: another size would show the old drawing stretched. */
  const drawn = useRef<string | null>(null)
  const sizeKey = `${size.width}x${size.height}`
  useEffect(() => {
    const canvas = canvasRef.current
    const free = () => {
      if (!canvas) return
      // Width × height × 4 bytes at the device pixel ratio.
      canvas.width = 0
      canvas.height = 0
      drawn.current = null
      setRendered(false)
    }
    // Far from the viewport, or nothing to draw yet. The previous run's cleanup has already cancelled its render, so
    // nothing is still drawing here.
    if (!doc || !near) return free()
    if (drawn.current !== null && drawn.current !== sizeKey) free()
    let task: RenderTask | null = null
    let cancelled = false
    // Drawn off screen, then copied in one go: a new version or zoom replaces the page without a blank frame.
    let offscreen: HTMLCanvasElement | null = null
    const release = () => {
      if (!offscreen) return
      offscreen.width = 0
      offscreen.height = 0
      offscreen = null
    }
    const timer = window.setTimeout(() => {
      doc.pdf
        .getPage(index + 1)
        .then((page: PDFPageProxy) => {
          if (cancelled) return
          const ratio = window.devicePixelRatio || 1
          const viewport = page.getViewport({ scale: scale * ratio })
          offscreen = document.createElement("canvas")
          offscreen.width = Math.floor(viewport.width)
          offscreen.height = Math.floor(viewport.height)
          task = page.render({ canvas: offscreen, viewport, annotationMode: doc.pdfjs.AnnotationMode.ENABLE })
          return task.promise.then(() => {
            const target = canvasRef.current
            if (cancelled || !target || !offscreen) return
            target.width = offscreen.width
            target.height = offscreen.height
            target.getContext("2d")?.drawImage(offscreen, 0, 0)
            release()
            drawn.current = sizeKey
            setRendered(true)
            onPainted(index, doc)
          })
        })
        .catch((error) => {
          if (!(error instanceof Error && error.name === "RenderingCancelledException")) console.error(error)
        })
        .finally(release)
    }, 60)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      task?.cancel()
    }
  }, [doc, near, index, scale, sizeKey, onPainted])

  // The text, transparent over the drawing, so it can be selected, and the page's links. Kept while the page stays near.
  useEffect(() => {
    const container = textRef.current
    if (!doc || !near || !container) return
    let cancelled = false
    let layer: TextLayer | null = null
    doc.pdf
      .getPage(index + 1)
      .then(async (page) => {
        if (cancelled) return
        const viewport = page.getViewport({ scale })
        container.replaceChildren()
        // The layer sizes its runs of text from this.
        container.style.setProperty("--total-scale-factor", String(scale))
        layer = new doc.pdfjs.TextLayer({
          // Normalized, so ligatures and the like copy as the letters they stand for.
          textContentSource: page.streamTextContent({ includeMarkedContent: true }),
          container,
          viewport,
        })
        const [, resolved] = await Promise.all([layer.render(), pageLinks(doc, page)])
        if (cancelled) return
        // Below the last line, so a drag past it selects to the end of the page rather than to its start.
        const end = document.createElement("div")
        end.className = "endOfContent"
        container.append(end)
        setLinks(resolved)
      })
      .catch((error) => {
        if (!(error instanceof Error && error.name === "AbortException")) console.error(error)
      })
    return () => {
      cancelled = true
      layer?.cancel()
      container.replaceChildren()
      setLinks([])
    }
  }, [doc, near, index, scale])

  // While a drag selects text, links let the pointer through and the end of the page covers the gaps between lines.
  useEffect(() => {
    const container = textRef.current
    if (!container) return
    const start = () => container.classList.add("selecting")
    const stop = () => container.classList.remove("selecting")
    container.addEventListener("pointerdown", start)
    document.addEventListener("pointerup", stop)
    return () => {
      container.removeEventListener("pointerdown", start)
      document.removeEventListener("pointerup", stop)
    }
  }, [])

  function handleClick(event: React.MouseEvent<HTMLDivElement>) {
    if (!onClick || event.target !== event.currentTarget) return
    const rect = event.currentTarget.getBoundingClientRect()
    onClick(index, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }

  return (
    <div
      ref={wrapperRef}
      data-page={index}
      className="relative shrink-0 bg-white shadow-[0_0_0_1px_var(--pn-line)]"
      style={{ width, height }}
    >
      <canvas
        ref={canvasRef}
        aria-label={label}
        role="img"
        data-private={hidden}
        className={cn(
          "absolute inset-0 size-full transition-opacity duration-150",
          rendered ? "opacity-100" : "opacity-0"
        )}
      />
      <div ref={textRef} data-private={hidden} className="pn-text-layer" />
      <div className="pn-link-layer pointer-events-none absolute inset-0">
        {links.map((link, at) => {
          const box = {
            left: `${link.x * 100}%`,
            top: `${link.y * 100}%`,
            width: `${link.width * 100}%`,
            height: `${link.height * 100}%`,
          }
          return "url" in link ? (
            <a
              // biome-ignore lint/suspicious/noArrayIndexKey: links are positional
              key={at}
              href={privacy && !publicDocument ? undefined : link.url}
              target="_blank"
              rel="noopener noreferrer"
              title={publicDocument ? link.url : unlessPrivate(link.url, linkLabel)}
              className="pointer-events-auto absolute rounded-[2px] hover:bg-(--pn-brand-500)/12"
              style={box}
            />
          ) : (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: links are positional
              key={at}
              type="button"
              aria-label={goToLabel(link.to.page + 1)}
              className="pointer-events-auto absolute cursor-pointer rounded-[2px] hover:bg-(--pn-brand-500)/12"
              style={box}
              onClick={() => onNavigate(link.to.page, link.to.y)}
            />
          )
        })}
      </div>
      {/* Placing, a click anywhere on the page is a spot; otherwise only the boxes on it take the pointer. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: placing with a pointer; boxes are keyboard-movable */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above */}
      <div
        className={cn(
          "@container absolute inset-0",
          placing ? "cursor-crosshair" : "pointer-events-none *:pointer-events-auto"
        )}
        onClick={handleClick}
      >
        {children}
      </div>
    </div>
  )
}

/** A link annotation as pdf.js reports it; pdf.js only passes on a `url` with a safe scheme (http, https, mailto…). */
const linkAnnotation = z.object({
  subtype: z.literal("Link"),
  rect: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  url: z.string().optional(),
  dest: z.unknown().optional(),
})

/** A destination: a page (a reference, or its 0-based index) and how to show it, e.g. XYZ left top zoom. */
const explicitDestination = z
  .tuple([
    z.union([
      z
        .number()
        .int()
        .transform((index) => ({ index })),
      z.object({ num: z.number(), gen: z.number() }).transform((ref) => ({ ref })),
    ]),
    z.object({ name: z.string() }),
  ])
  .rest(z.number().nullable())
/** A named destination, looked up in the document, or an explicit one. */
const linkDestination = z.union([
  z.string().transform((name) => ({ name })),
  explicitDestination.transform((explicit) => ({ explicit })),
])

/** The links of a page: those to a point of the document, resolved to it, and those to a web address. */
async function pageLinks(doc: Doc, page: PDFPageProxy): Promise<PageLink[]> {
  const viewport = page.getViewport({ scale: 1 })
  const links: PageLink[] = []
  for (const annotation of await page.getAnnotations({ intent: "display" })) {
    const parsed = linkAnnotation.safeParse(annotation)
    if (!parsed.success) continue
    const { rect, url, dest } = parsed.data
    const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1])
    const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3])
    const box = {
      x: Math.min(x1, x2) / viewport.width,
      y: Math.min(y1, y2) / viewport.height,
      width: Math.abs(x2 - x1) / viewport.width,
      height: Math.abs(y2 - y1) / viewport.height,
    }
    if (url) {
      links.push({ ...box, url })
      continue
    }
    const target = linkDestination.safeParse(dest)
    if (!target.success) continue
    const to = await destination(doc.pdf, target.data).catch((error) => {
      console.error(error)
      return null
    })
    if (to) links.push({ ...box, to })
  }
  return links
}

/** Where a link inside the document leads: a page (0-based) and the fraction of its height its top is at. */
async function destination(
  pdf: PDFDocumentProxy,
  target: z.infer<typeof linkDestination>
): Promise<{ page: number; y: number } | null> {
  const resolved = explicitDestination.safeParse(
    "name" in target ? await pdf.getDestination(target.name) : target.explicit
  )
  if (!resolved.success) return null
  const [ref, mode, ...args] = resolved.data
  const index = "index" in ref ? ref.index : await pdf.getPageIndex(ref.ref)
  if (index < 0 || index >= pdf.numPages) return null
  // XYZ left top zoom, FitH/FitBH top, FitR left bottom right top; the other kinds show the whole page.
  const top =
    new Map([
      ["XYZ", args[1]],
      ["FitH", args[0]],
      ["FitBH", args[0]],
      ["FitR", args[3]],
    ]).get(mode.name) ?? null
  if (top === null) return { page: index, y: 0 }
  const viewport = (await pdf.getPage(index + 1)).getViewport({ scale: 1 })
  const [, y] = viewport.convertToViewportPoint(0, top)
  return { page: index, y: Math.min(Math.max(y / viewport.height, 0), 1) }
}

/** Converts a size in points to fractions of a page, for default signature boxes. */
export function sizeOnPage(page: PageSize, widthPt: number, heightPt: number) {
  return { width: Math.min(widthPt / page.width, 0.9), height: Math.min(heightPt / page.height, 0.5) }
}

export function usePdfBytes(base64: string | null) {
  return useMemo(() => {
    if (!base64) return null
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  }, [base64])
}

/**
 * The text runs of a PDF with their places, to put signature boxes next to labels such as "Il Segretario", and the
 * signatures already on it, which boxes keep off. Long documents are read on their first 40 and last 10 pages, where
 * signature labels are. Text that doesn't run left to right on screen, such as a note printed up the margin, only
 * counts as something to keep off.
 */
export async function extractTextAnchors(data: Uint8Array): Promise<TextAnchor[]> {
  const pdfjs = await loadPdfjs()
  const task = pdfjs.getDocument({ data: data.slice() })
  try {
    const pdf = await task.promise
    const anchors: TextAnchor[] = []
    const pages = [...Array(pdf.numPages).keys()].filter((i) => i < 40 || i >= pdf.numPages - 10)
    for (const index of pages) {
      const page = await pdf.getPage(index + 1)
      const viewport = page.getViewport({ scale: 1 })
      /** The rectangle around points of the page's user space, in fractions of the displayed page. */
      const around = (points: [number, number][]) => {
        const xs: number[] = []
        const ys: number[] = []
        for (const [x, y] of points) {
          const [screenX, screenY] = viewport.convertToViewportPoint(x, y)
          xs.push(screenX)
          ys.push(screenY)
        }
        const left = Math.min(...xs)
        const top = Math.min(...ys)
        return {
          page: index,
          x: left / viewport.width,
          y: top / viewport.height,
          width: (Math.max(...xs) - left) / viewport.width,
          height: (Math.max(...ys) - top) / viewport.height,
        }
      }
      const content = await page.getTextContent()
      for (const item of content.items) {
        if (!("str" in item) || item.str.trim() === "") continue
        // The run goes `width` along its baseline and `height` up from it, whichever way the page and text turn.
        const [a, b, c, d, e, f]: number[] = item.transform
        const along = Math.hypot(a, b) || 1
        const up = Math.hypot(c, d) || 1
        const at = (length: number, rise: number): [number, number] => [
          e + (a / along) * length + (c / up) * rise,
          f + (b / along) * length + (d / up) * rise,
        ]
        const [startX, startY] = viewport.convertToViewportPoint(e, f)
        const [stepX, stepY] = viewport.convertToViewportPoint(...at(1, 0))
        const leftToRight = stepX - startX > 0 && Math.abs(stepY - startY) < 0.05 * (stepX - startX)
        const rect = around([at(0, 0), at(item.width, 0), at(0, item.height), at(item.width, item.height)])
        anchors.push(leftToRight ? { ...rect, text: item.str } : { ...rect, text: "", kind: "sideways" })
      }
      for (const annotation of await page.getAnnotations()) {
        if (annotation.fieldType !== "Sig" || !Array.isArray(annotation.rect)) continue
        const [x1, y1, x2, y2]: number[] = annotation.rect
        // An invisible signature has no rectangle on the page.
        if (Math.abs(x2 - x1) < 1 || Math.abs(y2 - y1) < 1) continue
        anchors.push({
          ...around([
            [x1, y1],
            [x2, y2],
          ]),
          text: "",
          kind: "signature",
        })
      }
    }
    return anchors
  } finally {
    void task.destroy()
  }
}
