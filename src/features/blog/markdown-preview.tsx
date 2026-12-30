import { ImageIcon } from "lucide-react"
import { memo, type ReactNode, useMemo } from "react"
import Markdown, { type Components, type Options } from "react-markdown"
import remarkGfm from "remark-gfm"

import { InlineAlert, inlineLink } from "@/components/primitives"
import { cn } from "@/lib/utils"

import { problemText } from "./blog-format"
import { imageId, isTooComplex, linkTarget } from "./markdown-rules"

export type PreviewImage = { id: number; alt: string; caption: string | null }

const LABELS = {
  it: { notes: "Note", back: "Torna al testo" },
  en: { notes: "Notes", back: "Back to the text" },
}

const REMARK_PLUGINS: Options["remarkPlugins"] = [remarkGfm]

/** An image the page has no file for. */
export function PlaceholderImage({ alt, caption }: PreviewImage) {
  return (
    <span className="flex flex-col items-center gap-1 rounded-(--pn-r-4) border border-dashed border-(--pn-line-strong) bg-(--pn-muted) p-6 text-center text-[13px] text-(--pn-fg-muted)">
      <ImageIcon aria-hidden strokeWidth={1.75} className="size-5" />
      <span className="wrap-anywhere">{alt || "Immagine senza testo alternativo"}</span>
      {caption && <span className="text-xs wrap-anywhere">{caption}</span>}
    </span>
  )
}

const defaultImage = (image: PreviewImage) => <PlaceholderImage {...image} />

/**
 * A post's body as the website shows it, following the backend's `docs/blog.md`: GFM, its links and images only, and
 * HTML as the text it is. `image` draws an uploaded image; it must be valid inside a paragraph, and the same function
 * between renders.
 */
export const MarkdownPreview = memo(function MarkdownPreview({
  source,
  lang,
  image = defaultImage,
}: {
  source: string
  lang: "it" | "en"
  image?: (image: PreviewImage) => ReactNode
}) {
  const components = useMemo((): Components => ({ ...TEXT_COMPONENTS, img: imageComponent(image) }), [image])
  if (isTooComplex(source)) return <InlineAlert tone="warning">{problemText("TOO_COMPLEX")}</InlineAlert>
  return (
    <div lang={lang} className="text-[15px] leading-7 wrap-anywhere text-(--pn-fg) [&>:first-child]:mt-0">
      <Markdown
        remarkPlugins={REMARK_PLUGINS}
        // Each preview its own ids: both languages may have a first note.
        remarkRehypeOptions={{
          clobberPrefix: `preview-${lang}-`,
          footnoteLabel: LABELS[lang].notes,
          footnoteBackLabel: LABELS[lang].back,
          footnoteLabelProperties: {},
        }}
        urlTransform={(url, key, node) => {
          if (key === "src") return imageId(url) === null ? null : url
          const isNote =
            node.properties.dataFootnoteRef !== undefined || node.properties.dataFootnoteBackref !== undefined
          return isNote ? url : linkTarget(url)
        }}
        components={components}
      >
        {source}
      </Markdown>
    </div>
  )
})

function imageComponent(image: (image: PreviewImage) => ReactNode): Components["img"] {
  return function PostImage({ src, alt, title }) {
    const id = imageId(String(src))
    if (id !== null) return image({ id, alt: alt ?? "", caption: title ?? null })
    return <span className="text-(--pn-danger-fg)">[{problemText("IMAGE_ADDRESS")}]</span>
  }
}

const heading = "mt-7 mb-2 font-semibold tracking-[-0.01em] text-balance"
const list = "my-3 flex flex-col gap-1 pl-6"

const TEXT_COMPONENTS: Components = {
  // Level 1 is the title's: the backend refuses it here.
  h1: ({ children }) => <h2 className={cn(heading, "text-[22px]/8")}>{children}</h2>,
  h2: ({ id, children }) => (
    <h2 id={id} className={cn(heading, "text-[22px]/8")}>
      {children}
    </h2>
  ),
  h3: ({ children }) => <h3 className={cn(heading, "text-[18px]/7")}>{children}</h3>,
  h4: ({ children }) => <h4 className={cn(heading, "text-[16px]/7")}>{children}</h4>,
  h5: ({ children }) => <h5 className={cn(heading, "text-[15px]/7")}>{children}</h5>,
  h6: ({ children }) => <h6 className={cn(heading, "text-[15px]/7 text-(--pn-fg-muted)")}>{children}</h6>,
  p: ({ children }) => <p className="my-3">{children}</p>,
  a({ href, children, node: _node, ...props }) {
    if (!href) return <span className="text-(--pn-danger-fg) line-through">{children}</span>
    if (!href.startsWith("#"))
      return (
        <a href={href} target="_blank" rel="noreferrer" className={inlineLink}>
          {children}
        </a>
      )
    // A note and its way back: scrolled to here, since following it would be a navigation of the dashboard.
    return (
      <a
        {...props}
        href={href}
        className={inlineLink}
        onClick={(event) => {
          event.preventDefault()
          // A note's id is escaped like its address.
          const target = document.getElementById(href.slice(1))
          target?.scrollIntoView({ block: "center" })
          target?.focus({ preventScroll: true })
        }}
      >
        {children}
      </a>
    )
  },
  ul: ({ className, children }) => (
    <ul className={cn(list, className?.includes("contains-task-list") ? "list-none pl-1" : "list-disc")}>{children}</ul>
  ),
  ol: ({ start, children }) => (
    <ol start={start} className={cn(list, "list-decimal")}>
      {children}
    </ol>
  ),
  li: ({ id, children }) => (
    <li id={id} tabIndex={id ? -1 : undefined} className="[&>p]:my-1">
      {children}
    </li>
  ),
  input: ({ checked }) => (
    <input type="checkbox" checked={checked === true} disabled readOnly className="mr-2 size-3.5 align-[-2px]" />
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-4 border-l-3 border-(--pn-line-strong) pl-4 text-(--pn-fg-muted)">{children}</blockquote>
  ),
  pre: ({ children }) => (
    <pre className="my-4 overflow-x-auto rounded-(--pn-r-3) bg-(--pn-muted) p-3.5 text-[13px]/6 wrap-normal [&>code]:bg-transparent [&>code]:p-0 [&>code]:text-inherit">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="rounded-(--pn-r-1) bg-(--pn-muted) px-1 py-0.5 font-mono text-[0.88em]">{children}</code>
  ),
  table: ({ children }) => (
    <div className="my-4 overflow-x-auto">
      <table className="w-full border-collapse text-[14px]/6">{children}</table>
    </div>
  ),
  th: ({ style, children }) => (
    <th style={style} className="border-b border-(--pn-line-strong) px-2.5 py-1.5 text-left font-semibold">
      {children}
    </th>
  ),
  td: ({ style, children }) => (
    <td style={style} className="border-b border-(--pn-line) px-2.5 py-1.5 align-top">
      {children}
    </td>
  ),
  hr: () => <hr className="my-6 border-(--pn-line)" />,
}
