import { useId, useState } from "react"

import { FormDialog, FormField, fieldControl, fieldHintId, Sensitive, useUnlessPrivate } from "@/components/primitives"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { cn } from "@/lib/utils"

import { POST_LIMITS } from "./blog.validation"
import type { BodyImage } from "./body-images"
import type { Language, PostImage } from "./types"

export const ALT_HINT = "Che cosa si vede, per chi non vede l’immagine. Serve per pubblicare, in tutte e due le lingue."

/** The image itself, whole: what is being described. */
function Shown({ image }: { image: PostImage }) {
  return (
    <img
      src={image.copies[0]?.url}
      width={image.width}
      height={image.height}
      alt=""
      data-private=""
      className="max-h-56 w-full rounded-(--pn-r-3) bg-(--pn-muted) object-contain"
    />
  )
}

/** An image's alternative text and caption in one language, for the place where the text shows it. */
export function DescribeImageDialog({
  image,
  texts,
  other,
  lang,
  onSave,
  onClose,
  finalFocus,
}: {
  image: PostImage
  texts: Pick<BodyImage, "alt" | "caption">
  /** The same image's texts in the other language, to translate. */
  other: Pick<BodyImage, "alt" | "caption"> | undefined
  lang: Language
  onSave: (texts: Pick<BodyImage, "alt" | "caption">) => void
  onClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const id = useId()
  const [alt, setAlt] = useState(texts.alt)
  const [caption, setCaption] = useState(texts.caption)
  const from = lang === "it" ? "In inglese" : "In italiano"
  const translation = (text: string | undefined) =>
    text ? (
      <>
        {from}: <Sensitive>{text}</Sensitive>
      </>
    ) : null

  return (
    <FormDialog
      open
      onOpenChange={onClose}
      locale="it"
      noun="immagine"
      title={lang === "it" ? "Descrivi l’immagine in italiano" : "Descrivi l’immagine in inglese"}
      description="Puoi farlo anche più tardi, prima di pubblicare."
      dirty={alt !== texts.alt || caption !== texts.caption}
      submitLabel="Salva"
      onSubmit={() => {
        onSave({ alt, caption })
        onClose()
      }}
      finalFocus={finalFocus}
    >
      <Shown image={image} />
      <FormField
        label="Testo alternativo"
        htmlFor={`${id}-alt`}
        counter={{ length: alt.length, max: POST_LIMITS.coverAlt }}
        hint={translation(other?.alt) ?? ALT_HINT}
      >
        <Textarea
          id={`${id}-alt`}
          lang={lang}
          rows={2}
          value={alt}
          maxLength={POST_LIMITS.coverAlt}
          aria-describedby={fieldHintId(`${id}-alt`)}
          className={cn(fieldControl, "min-h-10")}
          onChange={(event) => setAlt(event.target.value.replace(/\s*\n\s*/g, " "))}
        />
      </FormField>
      <FormField
        label="Didascalia (facoltativa)"
        htmlFor={`${id}-caption`}
        hint={translation(other?.caption) ?? "Si legge sotto l’immagine: chi l’ha fatta, dove, quando."}
      >
        <Input
          id={`${id}-caption`}
          lang={lang}
          value={caption}
          autoComplete="off"
          aria-describedby={fieldHintId(`${id}-caption`)}
          className={fieldControl}
          onChange={(event) => setCaption(event.target.value)}
        />
      </FormField>
    </FormDialog>
  )
}

/** The post's images, to use one again without uploading it. */
export function PickImageDialog({
  images,
  title,
  altOf,
  onPick,
  onClose,
  finalFocus,
}: {
  images: readonly PostImage[]
  title: string
  /** What the post already calls an image, to tell them apart without seeing them. */
  altOf: (id: number) => string | undefined
  onPick: (image: PostImage) => void
  onClose: () => void
  finalFocus?: () => HTMLElement | null
}) {
  const unlessPrivate = useUnlessPrivate()
  return (
    <FormDialog
      open
      onOpenChange={onClose}
      locale="it"
      noun="immagine"
      title={title}
      dirty={false}
      onSubmit={onClose}
      finalFocus={finalFocus}
    >
      {images.length === 0 ? (
        <p className="text-[14px] text-(--pn-fg-muted)">
          Questo post non ha ancora immagini. Quando ne carichi una, da qui la usi anche nell’altra lingua o come
          copertina.
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 shell:grid-cols-3">
          {images.map((image, index) => {
            const alt = altOf(image.id)
            return (
              <li key={image.id}>
                <button
                  type="button"
                  data-private=""
                  aria-label={`Usa l’immagine ${index + 1}${alt ? unlessPrivate(`: ${alt}`, "") : ""}`}
                  onClick={() => onPick(image)}
                  className="flex w-full flex-col gap-1.5 rounded-(--pn-r-3) border border-(--pn-line) p-1.5 text-left outline-none hover:border-(--pn-hover-line) hover:bg-(--pn-hover) focus-visible:ring-2 focus-visible:ring-(--pn-focus)"
                >
                  <img
                    src={image.copies[0]?.url}
                    alt=""
                    loading="lazy"
                    className="aspect-[4/3] w-full rounded-(--pn-r-2) bg-(--pn-muted) object-contain"
                  />
                  <span className="w-full truncate px-0.5 text-xs text-(--pn-fg-muted)">
                    {alt || "Senza testo alternativo"}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </FormDialog>
  )
}
