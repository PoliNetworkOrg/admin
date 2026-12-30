import type { Nodes } from "mdast"
import { fromMarkdown } from "mdast-util-from-markdown"
import { gfmFromMarkdown } from "mdast-util-gfm"
import { gfm } from "micromark-extension-gfm"

import { imageId, isTooComplex } from "./markdown-rules"

/**
 * The images in a body's Markdown, `![alternative text](image:123 "caption")`, found in the source so the editor can
 * change them in place.
 */
export type BodyImage = {
  /** Where its Markdown starts and ends in the text. */
  from: number
  to: number
  /** From 1. */
  line: number
  id: number
  alt: string
  caption: string
}

/**
 * A few texts' images: the editor, the tab and the page ask for the same text on every key, in both languages, and
 * reading a long one takes milliseconds.
 */
const RECENT = 4
const recent = new Map<string, BodyImage[]>()

export function bodyImages(source: string): readonly BodyImage[] {
  const images = recent.get(source) ?? readImages(source)
  // Last again, so that the text not being typed in stays.
  recent.delete(source)
  recent.set(source, images)
  for (const oldest of recent.keys()) {
    if (recent.size <= RECENT) break
    recent.delete(oldest)
  }
  return images
}

/** Read as the backend and the preview do (CommonMark and GFM), so they all agree on which ones there are. */
function readImages(source: string) {
  if (!source.includes("![") || isTooComplex(source)) return []
  const images: BodyImage[] = []
  // The parser leaves out a byte order mark, pasted from a file, and counts from after it.
  const skipped = source.startsWith("\uFEFF") ? 1 : 0
  // A stack rather than recursion, as in the backend.
  const nodes: Nodes[] = [fromMarkdown(source, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] })]
  for (let node = nodes.pop(); node; node = nodes.pop()) {
    const { start, end } = node.position ?? {}
    if (node.type === "image" && start?.offset !== undefined && end?.offset !== undefined) {
      const id = imageId(node.url)
      if (id !== null)
        images.push({
          from: start.offset + skipped,
          to: end.offset + skipped,
          line: start.line,
          id,
          alt: oneLine(node.alt ?? ""),
          caption: oneLine(node.title ?? ""),
        })
    }
    // Reversed, so that they are read in the order of the text.
    if ("children" in node) nodes.push(...node.children.toReversed())
  }
  return images
}

const oneLine = (text: string) => text.trim().replace(/\s+/g, " ")

/** An image's Markdown, with what is typed as alternative text and caption read back as typed. */
export function imageMarkdown({ id, alt, caption }: Pick<BodyImage, "id" | "alt" | "caption">) {
  const text = oneLine(alt).replace(/[\\[\]*_~`<|]|&(?=#?\w+;)/g, "\\$&")
  const title = oneLine(caption).replace(/["\\`|]|&(?=#?\w+;)/g, "\\$&")
  return `![${text}](image:${id}${title && ` "${title}"`})`
}
