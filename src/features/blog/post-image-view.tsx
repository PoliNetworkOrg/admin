import { useUnlessPrivate } from "@/components/primitives"

import type { PreviewImage } from "./markdown-preview"
import type { PostImage } from "./types"

/** An uploaded image in the preview, as wide as the text at most and never larger than it is, with its caption. */
export function PostImageView({ file, alt, caption }: { file: PostImage } & Omit<PreviewImage, "id">) {
  const unlessPrivate = useUnlessPrivate()
  return (
    <span className="my-5 flex flex-col items-center gap-2">
      <img
        src={file.copies.at(-1)?.url}
        srcSet={file.copies.map(({ url, width }) => `${url} ${width}w`).join(", ")}
        sizes="(min-width: 1000px) 600px, 100vw"
        width={file.width}
        height={file.height}
        alt={alt && unlessPrivate(alt, "Immagine")}
        loading="lazy"
        // A tall one stays within a screen, as on the website.
        style={{ maxWidth: `min(100%, ${((40 * file.width) / file.height).toFixed(2)}rem)` }}
        className="h-auto rounded-(--pn-r-4) bg-(--pn-muted)"
      />
      {caption && <span className="text-center text-[13px]/5 text-(--pn-fg-muted)">{caption}</span>}
      {!alt && <span className="text-center text-xs text-(--pn-warning-fg)">Manca il testo alternativo</span>}
    </span>
  )
}
