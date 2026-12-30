import { isolateHistory } from "@codemirror/commands"
import { syntaxTree } from "@codemirror/language"
import { type ChangeSet, type EditorState, StateEffect, StateField } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"

import { type BodyImage, bodyImages, imageMarkdown } from "./body-images"
import type { PostImages, Upload, UploadState } from "./post-images"

/**
 * The uploads whose images aren't in the text yet. They live next to the document, not in it: the draft never has a
 * piece of one, and undoing doesn't remove it.
 */
export type PendingImage = {
  key: number
  /** Where the image will be, following the text around it. */
  pos: number
  name: string
  state: Exclude<UploadState, { status: "done" }>
  upload: Upload
}

const added = StateEffect.define<PendingImage[]>()
const changed = StateEffect.define<Pick<PendingImage, "key" | "state">>()
const removed = StateEffect.define<number>()

/** What is typed where an image will be goes after it, and so do the images behind the one just put in the text. */
function follow(images: readonly PendingImage[], changes: ChangeSet, inserted: number) {
  return images.map((image, index) => ({
    ...image,
    pos: changes.mapPos(image.pos, inserted !== -1 && index > inserted ? 1 : -1),
  }))
}

export const pendingImages = StateField.define<readonly PendingImage[]>({
  create: () => [],
  update(images, { changes, docChanged, effects }) {
    const gone = effects.flatMap((effect) => (effect.is(removed) ? [effect.value] : []))
    const inserted = images.findIndex(({ key }) => gone.includes(key))
    let next = docChanged ? follow(images, changes, inserted) : images
    for (const effect of effects) {
      if (effect.is(added)) next = [...next, ...effect.value]
      else if (effect.is(removed)) next = next.filter(({ key }) => key !== effect.value)
      else if (effect.is(changed))
        next = next.map((image) => (image.key === effect.value.key ? { ...image, ...effect.value } : image))
    }
    return next
  },
})

/** Blocks an image can't be inside of. */
const WHOLE_BLOCKS = ["Table", "FencedCode", "CodeBlock"]

/** The line an image dropped or pasted at `position` goes after: that line, or the last of the block it is in. */
function lineBefore(state: EditorState, position: number) {
  // From the line's end: at the start of a block, `position` isn't inside it yet.
  let end = state.doc.lineAt(position).to
  for (let node = syntaxTree(state).resolveInner(end, -1); node.parent; node = node.parent)
    if (WHOLE_BLOCKS.includes(node.name)) end = Math.max(end, node.to)
  return state.doc.lineAt(end)
}

/** Only what these need of an editor, so a test can do without a page. */
type Target = Pick<EditorView, "state" | "dispatch">

let lastKey = 0

/**
 * Uploads the files and puts each image in the text when it is ready, in the order they were given. The cursor moves
 * to an empty line after them. `onInserted` hears of a lone image the text hasn't changed around in the meantime.
 */
export function uploadImages(
  view: Target,
  files: readonly File[],
  { images, position, onInserted }: { images: PostImages; position: number; onInserted: (place: ImagePlace) => void }
) {
  if (files.length === 0) return
  const line = lineBefore(view.state, position)
  const isEmpty = !line.text.trim()
  const pos = isEmpty ? line.from : line.to + 2
  const pending = files.map((file): PendingImage => {
    const key = ++lastKey
    return {
      key,
      pos,
      name: file.name,
      state: { status: "queued" },
      upload: images.upload(file, (state) => {
        if (state.status !== "done") return view.dispatch({ effects: changed.of({ key, state }) })
        const isUntouched = files.length === 1 && view.state.doc.eq(before)
        const place = insertImage(view, state.image.id, key)
        if (isUntouched) onInserted(place)
      }),
    }
  })
  view.dispatch({
    changes: isEmpty ? undefined : { from: line.to, insert: "\n\n" },
    selection: { anchor: pos },
    effects: added.of(pending),
    scrollIntoView: true,
    userEvent: "input",
  })
  const before = view.state.doc
  for (const { upload } of pending) upload.start()
}

export function cancelUpload(view: Target, { key, upload }: PendingImage) {
  upload.cancel()
  view.dispatch({ effects: removed.of(key) })
}

/**
 * Puts an image on a line of its own, with a blank one around it, in the place of the upload it comes from or at the
 * cursor.
 */
export function insertImage(view: Target, id: number, key?: number): ImagePlace {
  const { state } = view
  const pending = state.field(pendingImages).find((image) => image.key === key)
  const pos = pending?.pos ?? lineBefore(state, state.selection.main.head).to
  const line = state.doc.lineAt(pos)
  const before = state.sliceDoc(line.from, pos).trim()
  const after = state.sliceDoc(pos, line.to).trim()
  const isBlank = (number: number) => number < 1 || number > state.doc.lines || !state.doc.line(number).text.trim()
  const { head } = state.selection.main
  const from = before ? pos : line.from

  let prefix = ""
  if (before) prefix = "\n\n"
  else if (!isBlank(line.number - 1)) prefix = "\n"
  let suffix = ""
  if (after || (head >= from && head <= pos)) suffix = "\n\n"
  else if (!isBlank(line.number + 1)) suffix = "\n"

  const changes = state.changes({
    from,
    to: pos,
    insert: prefix + imageMarkdown({ id, alt: "", caption: "" }) + suffix,
  })
  view.dispatch({
    changes,
    // Whoever is writing right there goes on after the image.
    selection: state.selection.map(changes, 1),
    effects: pending ? removed.of(pending.key) : [],
    annotations: isolateHistory.of("full"),
    userEvent: "input",
  })
  const same = bodyImages(view.state.sliceDoc()).filter((image) => image.id === id)
  return { id, nth: same.findIndex((image) => image.from === from + prefix.length) }
}

/** An image of the text to come back to after the text around it may have changed: the nth with its id. */
export type ImagePlace = { id: number; nth: number }

export function imageAt(source: string, { id, nth }: ImagePlace) {
  return bodyImages(source).filter((image) => image.id === id)[nth]
}

/** Writes an image's alternative text and caption where it is in the text. */
export function describeImage(view: Target, place: ImagePlace, texts: Pick<BodyImage, "alt" | "caption">) {
  const image = imageAt(view.state.sliceDoc(), place)
  if (!image) return
  const insert = imageMarkdown({ id: image.id, ...texts })
  view.dispatch({
    changes: { from: image.from, to: image.to, insert },
    annotations: isolateHistory.of("full"),
    userEvent: "input",
  })
}
