import type { EditorView } from "@codemirror/view"
import { Images, ImageUp } from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"

import { useUnlessPrivate } from "@/components/primitives"

import type { BodyImage } from "./body-images"
import { DescribeImageDialog, PickImageDialog } from "./image-dialogs"
import { imageEditing } from "./image-extension"
import { describeImage, imageAt, type ImagePlace, insertImage, uploadImages } from "./image-field"
import { PlaceholderImage, type PreviewImage } from "./markdown-preview"
import { MARKDOWN_ACTIONS } from "./markdown-toolbar"
import { POST_IMAGE_TYPES } from "./post-image"
import { PostImageView } from "./post-image-view"
import type { PostImages } from "./post-images"
import type { Language } from "./types"
import { usePostImagesSnapshot } from "./use-post-images"

/**
 * Images in one language's text: what the editor and the preview need for them, and the dialogs they open. `textsOf`
 * finds what an image is called in a language.
 */
export function useTextImages({
  images,
  lang,
  textsOf,
  readOnly,
}: {
  images: PostImages
  lang: Language
  textsOf: (id: number, lang: Language) => Pick<BodyImage, "alt" | "caption"> | undefined
  readOnly: boolean
}) {
  const { images: all } = usePostImagesSnapshot(images)
  const unlessPrivate = useUnlessPrivate()
  const [describing, setDescribing] = useState<{ view: EditorView; place: ImagePlace } | null>(null)
  const [picking, setPicking] = useState<EditorView | null>(null)
  const input = useRef<HTMLInputElement>(null)
  /** The editor the chosen files go to. */
  const target = useRef<EditorView | null>(null)
  const other = lang === "it" ? "en" : "it"

  const extensions = useMemo(
    () =>
      imageEditing({
        images,
        onDescribe: readOnly ? null : (view, place) => setDescribing({ view, place }),
        unlessPrivate,
      }),
    [images, readOnly, unlessPrivate]
  )
  const actions = useMemo(
    () => [
      ...MARKDOWN_ACTIONS,
      [
        {
          id: "upload-image",
          label: "Carica immagini",
          icon: ImageUp,
          run(view: EditorView) {
            target.current = view
            input.current?.click()
            return true
          },
        },
        {
          id: "reuse-image",
          label: "Usa un’immagine di questo post",
          icon: Images,
          run(view: EditorView) {
            setPicking(view)
            return true
          },
        },
      ],
    ],
    []
  )
  const image = useCallback(
    (shown: PreviewImage) => {
      const file = all.find(({ id }) => id === shown.id)
      return file ? <PostImageView file={file} {...shown} /> : <PlaceholderImage {...shown} />
    },
    [all]
  )

  const shown = describing && imageAt(describing.view.state.sliceDoc(), describing.place)
  const file = shown && images.find(shown.id)
  const dialogs = (
    <>
      <input
        ref={input}
        type="file"
        accept={POST_IMAGE_TYPES.join(",")}
        multiple
        aria-label="Immagini da caricare"
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])]
          // Cleared so choosing the same file again still fires a change.
          event.target.value = ""
          const view = target.current
          if (!view) return
          uploadImages(view, files, {
            images,
            position: view.state.selection.main.head,
            onInserted: (place) => view.hasFocus && setDescribing({ view, place }),
          })
          view.focus()
        }}
      />
      {describing && shown && file && (
        <DescribeImageDialog
          image={file}
          texts={shown}
          other={textsOf(file.id, other)}
          lang={lang}
          onSave={(texts) => describeImage(describing.view, describing.place, texts)}
          onClose={() => setDescribing(null)}
          finalFocus={() => describing.view.contentDOM}
        />
      )}
      {picking && (
        <PickImageDialog
          images={all}
          title="Usa un’immagine di questo post"
          altOf={(id) => (textsOf(id, lang) ?? textsOf(id, other))?.alt}
          onPick={(chosen) => {
            setPicking(null)
            setDescribing({ view: picking, place: insertImage(picking, chosen.id) })
          }}
          onClose={() => setPicking(null)}
          finalFocus={() => picking.contentDOM}
        />
      )}
    </>
  )
  return { editor: { extensions, actions: readOnly ? undefined : actions }, preview: image, dialogs }
}
