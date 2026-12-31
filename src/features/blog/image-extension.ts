import { type EditorState, type Extension, StateField } from "@codemirror/state"
import { Decoration, type DecorationSet, dropCursor, EditorView, WidgetType } from "@codemirror/view"

import { type BodyImage, bodyImages } from "./body-images"
import { cancelUpload, type ImagePlace, type PendingImage, pendingImages, uploadImages } from "./image-field"
import { type PostImages, uploadText } from "./post-images"
import type { PostImage } from "./types"

const CARD =
  "flex min-w-0 items-center gap-3 rounded-(--pn-r-3) border border-(--pn-line) bg-(--pn-muted) p-2 font-sans text-[13px]/5 text-(--pn-fg)"
/** A `progress` in the dashboard's colors: Chromium and Safari, then Firefox. */
export const UPLOAD_BAR =
  "h-1 appearance-none overflow-hidden rounded-full border-0 bg-(--pn-line-strong) [&::-moz-progress-bar]:bg-(--pn-accent) [&::-webkit-progress-bar]:bg-(--pn-line-strong) [&::-webkit-progress-value]:bg-(--pn-accent)"
const BUTTON =
  "h-8 shrink-0 cursor-default rounded-(--pn-r-3) border border-(--pn-line-strong) bg-(--pn-surface) px-2.5 text-[13px] font-medium outline-none hover:bg-(--pn-hover) focus-visible:ring-2 focus-visible:ring-(--pn-focus) pointer-coarse:h-10"

function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className: string, ...children: (Node | string)[]) {
  const node = document.createElement(tag)
  node.className = className
  node.append(...children)
  return node
}

function button(label: string, onClick: () => void) {
  const node = element("button", BUTTON, label)
  node.type = "button"
  node.addEventListener("click", onClick)
  return node
}

/** A block between two lines. The space around it is padding: CodeMirror doesn't count margins. */
const block = (...children: Node[]) => element("div", "px-4 py-1.5", element("div", CARD, ...children))

/** Lets a file be dropped on it as on the text, and keeps every other event for its buttons. */
abstract class ImageWidget extends WidgetType {
  override ignoreEvent(event: Event) {
    return !/^(?:drag|drop)/.test(event.type)
  }
}

class PendingWidget extends ImageWidget {
  constructor(
    readonly image: PendingImage,
    readonly label: string
  ) {
    super()
  }

  override eq(other: PendingWidget) {
    const { image, label } = other
    return image.key === this.image.key && image.state === this.image.state && label === this.label
  }

  override toDOM(view: EditorView) {
    const { name, state, upload } = this.image
    const failed = state.status === "failed"
    const title = element("span", "block truncate font-medium", name)
    const status = element(
      "span",
      failed ? "block text-(--pn-danger-fg)" : "block text-(--pn-fg-muted) tabular-nums",
      failed ? state.text : ""
    )
    if (failed) status.setAttribute("role", "alert")
    const texts = element("span", "min-w-0 flex-1", title, status)
    if (!failed) {
      const bar = element("progress", `mt-1.5 block w-full ${UPLOAD_BAR}`)
      bar.max = 1
      texts.append(bar)
    }
    const buttons = element("span", "flex shrink-0 gap-2")
    if (failed && state.canRetry)
      buttons.append(
        button("Riprova", () => {
          upload.start()
          view.focus()
        })
      )
    const cancel = button(failed ? "Rimuovi" : "Annulla", () => {
      cancelUpload(view, this.image)
      view.focus()
    })
    buttons.append(cancel)
    const dom = block(texts, buttons)
    dom.dataset.upload = String(this.image.key)
    this.show(dom)
    return dom
  }

  /** The progress moves in place; a failure, or trying again, draws it anew. */
  override updateDOM(dom: HTMLElement) {
    if (dom.dataset.upload !== String(this.image.key) || this.image.state.status === "failed") return false
    return this.show(dom)
  }

  private show(dom: HTMLElement) {
    const { state } = this.image
    const bar = dom.querySelector("progress")
    const status = bar?.previousElementSibling
    if (!bar || !status || state.status === "failed") return false
    bar.setAttribute("aria-label", this.label)
    status.textContent = uploadText(state)
    // Without a value the bar shows it can't tell how long.
    if (state.status === "sending" && state.progress < 1) bar.value = state.progress
    else bar.removeAttribute("value")
    return true
  }
}

/** Under an image's Markdown: what it is, and whether it still needs its alternative text. */
class ImageCard extends ImageWidget {
  constructor(
    readonly image: BodyImage,
    readonly nth: number,
    readonly file: PostImage,
    /** Of the button that opens its texts. */
    readonly label: string,
    readonly onDescribe: Options["onDescribe"]
  ) {
    super()
  }

  override eq({ image, nth, label }: ImageCard) {
    const { id, alt, caption } = this.image
    const isSame = image.id === id && image.alt === alt && image.caption === caption
    return isSame && nth === this.nth && label === this.label
  }

  override toDOM(view: EditorView) {
    const { id, alt, caption } = this.image
    const thumbnail = element("img", "h-12 w-16 shrink-0 rounded-(--pn-r-2) bg-(--pn-surface) object-cover")
    thumbnail.src = this.file.copies[0]?.url ?? this.file.linkPreviewUrl
    thumbnail.alt = ""
    const texts = element(
      "span",
      "min-w-0 flex-1",
      element(
        "span",
        alt ? "line-clamp-2 wrap-anywhere" : "block text-(--pn-warning-fg)",
        alt || "Manca il testo alternativo"
      )
    )
    if (caption) texts.append(element("span", "block truncate text-xs text-(--pn-fg-muted)", caption))
    const dom = block(thumbnail, texts)
    const { onDescribe } = this
    if (onDescribe) {
      const describe = button(alt ? "Modifica" : "Descrivi", () => onDescribe(view, { id, nth: this.nth }))
      describe.setAttribute("aria-label", this.label)
      dom.firstElementChild?.append(describe)
    }
    return dom
  }
}

function pendingDecorations(state: EditorState, unlessPrivate: Options["unlessPrivate"]): DecorationSet {
  return Decoration.set(
    state.field(pendingImages).map((image) => {
      const line = state.doc.lineAt(image.pos)
      // Over the line it starts, or under the one it ends.
      const isAbove = image.pos === line.from
      const widget = new PendingWidget(image, `Caricamento di ${unlessPrivate(image.name, "un’immagine")}`)
      return Decoration.widget({ widget, block: true, side: isAbove ? -1 : 2 }).range(isAbove ? line.from : line.to)
    }),
    true
  )
}

/**
 * A file that misses the text does nothing, where the browser would open it in place of the page. Returns how to stop.
 */
export function ignoreMissedFiles(page: Window) {
  function onDragOver(event: DragEvent) {
    // The text took it, or it is over a field that takes files by itself.
    if (event.defaultPrevented) return
    if (event.target instanceof HTMLInputElement && event.target.type === "file") return
    const data = event.dataTransfer
    if (!data?.types.includes("Files")) return
    event.preventDefault()
    data.dropEffect = "none"
  }
  page.addEventListener("dragover", onDragOver)
  return () => page.removeEventListener("dragover", onDragOver)
}

/** Files on the clipboard or dragged. A copied piece of a document has its text too, and that is what is wanted. */
function filesOf(data: DataTransfer | null) {
  const files = [...(data?.files ?? [])]
  const text = data?.getData("text/plain").trim() ?? ""
  const names = files.map(({ name }) => name)
  // Copied files may come with their names or paths as text.
  const isNames = text.split(/\r?\n/).every((line) => names.some((name) => line.endsWith(name)))
  return !text || isNames ? files : []
}

type Options = {
  images: PostImages
  /** Opens the dialog for an image's texts; null where the text can't be changed. */
  onDescribe: ((view: EditorView, place: ImagePlace) => void) | null
  /** `useUnlessPrivate`'s: file names and descriptions may name people. */
  unlessPrivate: (text: string, generic: string) => string
}

/** Images in a post's text: pasted and dropped files, the uploads under way and a card under each image. */
export function imageEditing({ images, onDescribe, unlessPrivate }: Options): Extension {
  const cards = StateField.define<DecorationSet>({
    create: (state) => cardsOf(state.sliceDoc()),
    update: (value, { docChanged, state }) => (docChanged ? cardsOf(state.sliceDoc()) : value),
    provide: (field) => EditorView.decorations.from(field),
  })

  function cardsOf(source: string) {
    const seen = new Map<number, number>()
    return Decoration.set(
      bodyImages(source).flatMap((image) => {
        const nth = seen.get(image.id) ?? 0
        seen.set(image.id, nth + 1)
        const file = images.find(image.id)
        if (!file) return []
        const end = source.indexOf("\n", image.to)
        const label = image.alt
          ? `Modifica la descrizione: ${unlessPrivate(image.alt, "immagine")}`
          : "Descrivi l’immagine"
        const widget = new ImageCard(image, nth, file, label, onDescribe)
        return [Decoration.widget({ widget, block: true, side: 1 }).range(end === -1 ? source.length : end)]
      })
    )
  }

  if (!onDescribe) return cards

  const add = (view: EditorView, files: File[], position: number) =>
    uploadImages(view, files, { images, position, onInserted: (place) => view.hasFocus && onDescribe(view, place) })
  return [
    pendingImages,
    EditorView.decorations.compute([pendingImages, "doc"], (state) => pendingDecorations(state, unlessPrivate)),
    cards,
    dropCursor(),
    EditorView.domEventHandlers({
      paste(event, view) {
        const files = filesOf(event.clipboardData)
        if (files.length === 0) return false
        add(view, files, view.state.selection.main.head)
        return true
      },
      dragover: (event) => event.dataTransfer?.types.includes("Files") ?? false,
      drop(event, view) {
        const files = [...(event.dataTransfer?.files ?? [])]
        if (files.length === 0) return false
        add(view, files, view.posAtCoords({ x: event.clientX, y: event.clientY }, false))
        view.focus()
        return true
      },
    }),
  ]
}
