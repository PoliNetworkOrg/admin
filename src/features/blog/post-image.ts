import { z } from "zod"

import { postIdInput } from "./blog.validation"

/** What the backend takes as an image of a post: PNG or JPEG only, never SVG. */
export const POST_IMAGE_TYPES = ["image/png", "image/jpeg"] as const
export const MAX_POST_IMAGE_BYTES = 10 * 1024 * 1024

const SIZE_ERROR = "Supera i 10 MB: riduci l’immagine e caricala di nuovo."

/** The checks a browser can make before uploading; null when the file may go. */
export function postImageProblem(file: { type: string; size: number }) {
  if (!POST_IMAGE_TYPES.some((type) => type === file.type)) return "Si possono caricare solo immagini PNG e JPEG."
  if (file.size === 0) return "Il file è vuoto."
  return file.size > MAX_POST_IMAGE_BYTES ? SIZE_ERROR : null
}

/** The upload as the backend's `images.upload` takes it: the post's `id` and the `file`. */
export const postImageForm = z.instanceof(FormData).transform((form, context) => {
  const file = form.get("file")
  const isValid = postIdInput.safeParse({ id: form.get("id") }).success && file instanceof File
  const problem = isValid ? postImageProblem(file) : "Richiesta di caricamento non valida."
  if (problem === null) return form
  context.addIssue({ code: "custom", message: problem })
  return z.NEVER
})
