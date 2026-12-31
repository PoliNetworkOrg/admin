import { ImageIcon } from "lucide-react"
import { useRef, useState } from "react"

import {
  buttonMotion,
  FilePickerButton,
  FormField,
  fieldControl,
  fieldHintId,
  InlineAlert,
  SectionCard,
  Spinner,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { COVER_ALTS } from "./blog-format"
import { POST_LIMITS } from "./blog.validation"
import { ALT_HINT, PickImageDialog } from "./image-dialogs"
import { UPLOAD_BAR } from "./image-extension"
import { POST_IMAGE_TYPES } from "./post-image"
import { type PostImages, type Upload, type UploadState, uploadText } from "./post-images"
import { LANGUAGES, type PostDraft, type PostImage } from "./types"
import { usePostImagesSnapshot } from "./use-post-images"

const ALT_LABELS = { it: "Testo alternativo in italiano", en: "Testo alternativo in inglese" }

/** The post's cover, one for both languages, with how the website's list and a link's preview crop it. */
export function CoverCard({
  id,
  cover,
  images,
  altOf,
  onChange,
  readOnly,
}: {
  /** The page's: each language's alternative text is `<id>-<language>-cover`. */
  id: string
  cover: PostDraft["cover"]
  images: PostImages
  altOf: (id: number) => string | undefined
  onChange: (cover: PostDraft["cover"]) => void
  readOnly: boolean
}) {
  const { images: all } = usePostImagesSnapshot(images)
  const upload = useRef<Upload | null>(null)
  const [state, setState] = useState<UploadState | null>(null)
  const [picking, setPicking] = useState(false)
  const image = cover && all.find((other) => other.id === cover.imageId)
  const running = state?.status === "queued" || state?.status === "sending" ? state : null
  const isUploading = running !== null

  /** Another image says something else: its alternative texts start again. */
  const use = ({ id: imageId }: PostImage) => {
    if (imageId !== cover?.imageId) onChange({ imageId, altIt: "", altEn: "" })
  }

  function send([file]: File[]) {
    if (!file) return
    upload.current?.cancel()
    upload.current = images.upload(file, (next) => {
      setState(next.status === "done" ? null : next)
      if (next.status === "done") use(next.image)
    })
    upload.current.start()
  }

  function dismiss() {
    upload.current?.cancel()
    setState(null)
  }

  return (
    <SectionCard title="Copertina">
      <div className="flex flex-col gap-4">
        {image ? (
          <div className="grid gap-4 shell:grid-cols-2">
            <Crop label="Nell’elenco del blog" src={image.copies[0]?.url} className="aspect-video" />
            <Crop label="Nell’anteprima di un link" src={image.linkPreviewUrl} className="aspect-[1200/630]" />
          </div>
        ) : (
          <p className="flex items-center gap-2.5 text-[14px] text-(--pn-fg-muted)">
            <ImageIcon aria-hidden strokeWidth={1.75} className="size-5 shrink-0" />
            {readOnly
              ? "Questo post non ha una copertina."
              : "Un’immagine per tutte e due le lingue, in cima al post, nell’elenco del blog e nelle anteprime dei link. PNG o JPEG fino a 10 MB."}
          </p>
        )}
        {running && <CoverProgress state={running} onCancel={dismiss} />}
        {state?.status === "failed" && (
          <InlineAlert
            action={
              <>
                {state.canRetry && (
                  <Button variant="outline" size="sm" className={buttonMotion} onClick={() => upload.current?.start()}>
                    Riprova
                  </Button>
                )}
                <Button variant="outline" size="sm" className={buttonMotion} onClick={dismiss}>
                  Chiudi
                </Button>
              </>
            }
          >
            <strong className="font-semibold">La copertina non è stata caricata.</strong> {state.text}
          </InlineAlert>
        )}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-2">
            <FilePickerButton
              accept={POST_IMAGE_TYPES.join(",")}
              label={cover ? "Sostituisci" : "Carica la copertina"}
              pending={isUploading}
              onFiles={send}
            />
            {all.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                className={buttonMotion}
                disabled={isUploading}
                onClick={() => setPicking(true)}
              >
                Usa un’immagine di questo post
              </Button>
            )}
            {cover && (
              <Button
                variant="ghost"
                size="sm"
                className={buttonMotion}
                onClick={() => {
                  // Or the image replacing it would come back as the cover.
                  dismiss()
                  onChange(null)
                }}
              >
                Rimuovi
              </Button>
            )}
          </div>
        )}
        {cover && (
          <div className="grid gap-4 shell:grid-cols-2">
            {LANGUAGES.map((lang) => {
              const field = `${id}-${lang}-cover`
              const alt = cover[COVER_ALTS[lang]]
              return (
                <FormField
                  key={lang}
                  label={ALT_LABELS[lang]}
                  htmlFor={field}
                  counter={{ length: alt.length, max: POST_LIMITS.coverAlt }}
                  hint={lang === "it" && !readOnly ? ALT_HINT : undefined}
                >
                  <Input
                    id={field}
                    lang={lang}
                    value={alt}
                    maxLength={POST_LIMITS.coverAlt}
                    readOnly={readOnly}
                    autoComplete="off"
                    aria-describedby={fieldHintId(field)}
                    className={cn(fieldControl, "read-only:bg-transparent")}
                    onChange={(event) => onChange({ ...cover, [COVER_ALTS[lang]]: event.target.value })}
                  />
                </FormField>
              )
            })}
          </div>
        )}
      </div>
      {picking && (
        <PickImageDialog
          images={all}
          title="Scegli la copertina"
          altOf={altOf}
          onPick={(chosen) => {
            use(chosen)
            setPicking(false)
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </SectionCard>
  )
}

function Crop({ label, src, className }: { label: string; src: string | undefined; className: string }) {
  return (
    <figure className="flex min-w-0 flex-col gap-1.5">
      <img
        src={src}
        alt=""
        data-private=""
        className={cn("w-full rounded-(--pn-r-3) border border-(--pn-line) bg-(--pn-muted) object-cover", className)}
      />
      <figcaption className="text-xs text-(--pn-fg-muted)">{label}</figcaption>
    </figure>
  )
}

function CoverProgress({ state, onCancel }: { state: Parameters<typeof uploadText>[0]; onCancel: () => void }) {
  return (
    <div className="flex items-center gap-3 text-[13px] text-(--pn-fg-muted)">
      <Spinner />
      <span className="min-w-36 tabular-nums">{uploadText(state)}</span>
      <progress
        aria-label="Caricamento della copertina"
        max={1}
        value={state.status === "sending" && state.progress < 1 ? state.progress : undefined}
        className={cn("min-w-0 flex-1", UPLOAD_BAR)}
      />
      <Button variant="outline" size="sm" className={buttonMotion} onClick={onCancel}>
        Annulla
      </Button>
    </div>
  )
}
