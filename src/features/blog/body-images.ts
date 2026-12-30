import { isTooComplex } from "./markdown-rules"

/**
 * The images in a body's Markdown, `![alternative text](image:123 "caption")`, found in the source so the editor can
 * change them in place. The backend's parser has the last word on what can be published.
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

const IMAGE =
  /(?<!\\)!\[((?:\\.|\[(?:\\.|[^[\]\\])*\]|[^[\]\\])*)\]\(\s*<?image:([1-9]\d{0,9})>?(?:\s+("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\((?:\\.|[^()\\])*\)))?\s*\)/dgs
const INLINE_CODE = /(?<![\\`])(`+)(?!`)(?:(?!\n[ \t]*\n)[\s\S])*?(?<!`)\1(?!`)/g

/** The same text with its code blanked, so every position stays the same. */
function withoutCode(source: string) {
  let fence = ""
  const lines = source.split("\n").map((text) => {
    const mark = /^[ \t>]*(?:[-+*][ \t]+|\d{1,9}[.)][ \t]+)?(`{3,}|~{3,})(.*)$/.exec(text)
    const wasInside = fence !== ""
    if (mark?.[1]) {
      if (!wasInside) fence = mark[1]
      else if (mark[1].startsWith(fence) && !mark[2]?.trim()) fence = ""
    }
    return wasInside || fence ? " ".repeat(text.length) : text
  })
  return lines.join("\n").replace(INLINE_CODE, (code) => code.replace(/[^\n]/g, " "))
}

const unescaped = (text: string) => text.replace(/\\([!-/:-@[-`{-~])/g, "$1").replace(/\s+/g, " ")

export function bodyImages(source: string): BodyImage[] {
  if (!source.includes("](") || isTooComplex(source)) return []
  return [...withoutCode(source).matchAll(IMAGE)].map((match) => {
    // From the source: a pair of backticks in its texts is blank here, but it isn't code around the image.
    const textAt = (group: number) => source.slice(...(match.indices?.[group] ?? [0, 0]))
    return {
      from: match.index,
      to: match.index + match[0].length,
      line: source.slice(0, match.index).split("\n").length,
      id: Number(match[2]),
      alt: unescaped(textAt(1)).trim(),
      caption: unescaped(textAt(3).slice(1, -1)).trim(),
    }
  })
}

const oneLine = (text: string) => text.trim().replace(/\s+/g, " ")

/** An image's Markdown, with what is typed as alternative text and caption read back as typed. */
export function imageMarkdown({ id, alt, caption }: Pick<BodyImage, "id" | "alt" | "caption">) {
  const text = oneLine(alt).replace(/[\\[\]*_~`<|]|&(?=#?\w+;)/g, "\\$&")
  const title = oneLine(caption).replace(/["\\`|]|&(?=#?\w+;)/g, "\\$&")
  return `![${text}](image:${id}${title && ` "${title}"`})`
}
