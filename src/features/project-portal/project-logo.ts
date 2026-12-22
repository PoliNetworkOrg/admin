import { z } from "zod"

import { MAX_PROJECT_LOGO_BYTES } from "./project-portal.contract.ts"

/** What an owner may upload as a logo: PNG or JPEG only, never SVG (PoliNetworkOrg/backend#140). */
export const PROJECT_LOGO_TYPES = ["image/png", "image/jpeg"] as const
export const PROJECT_LOGO_SIZE_ERROR = "Il logo non può superare 1 MiB."
export const PROJECT_LOGO_TYPE_ERROR = "Il logo deve essere un PNG o un JPEG."
export const PROJECT_LOGO_PIXELS_ERROR = "Il logo non può superare 4 megapixel: riducine le dimensioni."
/** The most pixels the backend decodes. */
const MAX_PROJECT_LOGO_PIXELS = 4_194_304

/** The checks a browser can make before uploading; `null` when the file may go. */
export function projectLogoProblem(file: { type: string; size: number }) {
  if (!PROJECT_LOGO_TYPES.some((type) => type === file.type)) return PROJECT_LOGO_TYPE_ERROR
  if (file.size === 0) return "Il file del logo è vuoto."
  if (file.size > MAX_PROJECT_LOGO_BYTES) return PROJECT_LOGO_SIZE_ERROR
  return null
}

export const tooManyLogoPixels = (image: { width: number; height: number }) =>
  image.width * image.height > MAX_PROJECT_LOGO_PIXELS

/** Every check a browser can make, the image's dimensions too. One it cannot decode is the backend's to refuse. */
export async function projectLogoFileProblem(file: File) {
  const problem = projectLogoProblem(file)
  if (problem) return problem
  try {
    const image = await createImageBitmap(file)
    const tooLarge = tooManyLogoPixels(image)
    image.close()
    return tooLarge ? PROJECT_LOGO_PIXELS_ERROR : null
  } catch (error) {
    console.error(error)
    return null
  }
}

/** The upload's string fields besides the file, as the MCP takes them. */
export const logoUploadFields = z.object({ requestId: z.uuid(), revision: z.number().int().nonnegative().optional() })

/** The same fields as the form carries them, all text; the backend reads them alike. */
export const logoFormFields = z.object({
  requestId: z.uuid(),
  revision: z
    .string()
    .regex(/^\d{1,9}$/)
    .transform(Number)
    .optional(),
})

/** The upload: the draft's request id, its revision as the page read it, and a PNG or JPEG of at most 1 MiB, as the backend's `uploadLogo` takes it. */
export const projectLogoFormSchema = z.instanceof(FormData).transform((form, ctx) => {
  const fields = logoFormFields.safeParse({
    requestId: form.get("requestId"),
    revision: form.get("revision") ?? undefined,
  })
  const file = form.get("file")
  if (!fields.success || !(file instanceof File)) {
    ctx.addIssue({ code: "custom", message: "Richiesta di caricamento non valida" })
    return z.NEVER
  }
  const problem = projectLogoProblem(file)
  if (problem) {
    ctx.addIssue({ code: "custom", message: problem })
    return z.NEVER
  }
  return form
})

/** The image kind its first bytes say, whatever type the browser declared. */
export function logoKind(bytes: Uint8Array) {
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte)) return "png"
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg"
  return null
}

/** The declared type must agree with the file's signature, as the backend checks. */
export async function projectLogoBytesMatch(file: File) {
  const kind = logoKind(new Uint8Array(await file.slice(0, 8).arrayBuffer()))
  return kind !== null && file.type === (kind === "png" ? "image/png" : "image/jpeg")
}
