import { z } from "zod"

import { errorHasCode } from "../../lib/errors.ts"
import { ACKNOWLEDGEMENT_ICONS } from "./acknowledgements.contract.ts"

export const ACKNOWLEDGEMENT_NAME_MAX_LENGTH = 80
export const ACKNOWLEDGEMENT_URL_MAX_LENGTH = 500
export const ACKNOWLEDGEMENT_PERSON_MAX_LENGTH = 120
export const ACKNOWLEDGEMENT_TAG_MAX_LENGTH = 80

const id = z.number().int().positive()
const order = z
  .array(id)
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate ids")
const name = z
  .string()
  .trim()
  .min(1, "Inserisci un nome.")
  .max(ACKNOWLEDGEMENT_NAME_MAX_LENGTH, `Usa al massimo ${ACKNOWLEDGEMENT_NAME_MAX_LENGTH} caratteri.`)
/** The name in English; empty shows the Italian one. */
const nameEn = z
  .string()
  .trim()
  .max(ACKNOWLEDGEMENT_NAME_MAX_LENGTH, `Usa al massimo ${ACKNOWLEDGEMENT_NAME_MAX_LENGTH} caratteri.`)
/** A page of the site (`/progetti/...`) or an http(s) address, as the backend accepts it. Empty removes the link. */
export function isAcknowledgementUrl(value: string) {
  if (value === "") return true
  if (/^\/(?!\/)/.test(value)) return true
  return URL.canParse(value) && /^https?:$/.test(new URL(value).protocol)
}
const url = z
  .string()
  .trim()
  .max(ACKNOWLEDGEMENT_URL_MAX_LENGTH, `Usa al massimo ${ACKNOWLEDGEMENT_URL_MAX_LENGTH} caratteri.`)
  .refine(isAcknowledgementUrl, "Inserisci un indirizzo che inizia con https:// o una pagina del sito, come /progetti.")
const icon = z.enum(ACKNOWLEDGEMENT_ICONS, "Scegli un'icona.")
const personName = z
  .string()
  .trim()
  .min(1, "Inserisci un nome o scegli una persona.")
  .max(ACKNOWLEDGEMENT_PERSON_MAX_LENGTH, `Usa al massimo ${ACKNOWLEDGEMENT_PERSON_MAX_LENGTH} caratteri.`)
/** An empty tag is stored as none. */
const tag = z
  .string()
  .trim()
  .max(ACKNOWLEDGEMENT_TAG_MAX_LENGTH, `Usa al massimo ${ACKNOWLEDGEMENT_TAG_MAX_LENGTH} caratteri.`)
const personId = z.string().trim().min(1).max(64)

/** `name` is Italian; `nameEn`, left out, stays as it is. */
export const acknowledgementProjectInput = z.object({ name, nameEn: nameEn.optional(), url }).strict()
export const updateAcknowledgementProjectInput = acknowledgementProjectInput.partial().extend({ id })
export const reorderAcknowledgementProjectsInput = z.object({ ids: order }).strict()

export const acknowledgementSectionInput = z.object({ projectId: id, name, nameEn: nameEn.optional(), icon }).strict()
export const updateAcknowledgementSectionInput = acknowledgementSectionInput
  .omit({ projectId: true })
  .partial()
  .extend({ id })
export const reorderAcknowledgementSectionsInput = z.object({ projectId: id, ids: order }).strict()

/** Use only the active identity fields. The other source may still have a draft value in the form. */
export function acknowledgementCreditIdentity(source: "people" | "manual", personId: string | null, name: string) {
  return source === "people" ? { personId, name: undefined } : { personId: null, name }
}

/** Linked credits need only the ID. The backend takes the full name from People. */
const creditFields = z
  .object({
    projectId: id,
    sectionId: id.nullable(),
    personId: personId.nullable(),
    name: personName.optional(),
    tag: tag.optional(),
    tagEn: tag.optional(),
  })
  .strict()
const manualNameRequired = { path: ["name"], message: "Inserisci un nome o scegli una persona." }
export const acknowledgementCreditInput = creditFields.refine(
  ({ personId, name }) => personId !== null || name !== undefined,
  manualNameRequired
)
export const updateAcknowledgementCreditInput = creditFields
  .partial()
  .extend({ id })
  .refine(({ personId, name }) => personId !== null || name !== undefined, manualNameRequired)
export const reorderAcknowledgementCreditsInput = z
  .object({ projectId: id, sectionId: id.nullable(), ids: order })
  .strict()

export const acknowledgementIdInput = z.object({ id }).strict()

/** Keep a form opened before another edit from sending stale values for untouched fields. */
export function changedAcknowledgementFields<Fields extends Record<string, string>>(initial: Fields, values: Fields) {
  const changed: Partial<Fields> = {}
  for (const field in values) {
    if (values[field] !== initial[field]) changed[field] = values[field]
  }
  return changed
}

/** The first message of each invalid field, for the dialogs. */
export function fieldErrors<Field extends string>(error: z.ZodError, fields: readonly Field[]) {
  const errors: Partial<Record<Field, string>> = {}
  for (const issue of error.issues) {
    const field = fields.find((candidate) => candidate === issue.path[0])
    if (field && !errors[field]) errors[field] = issue.message
  }
  return errors
}

/** A clear message for every error the acknowledgements procedures and their server functions report. */
export function acknowledgementsErrorMessage(cause: unknown, fallback: string) {
  if (errorHasCode(cause, "UNAUTHORIZED") || errorHasCode(cause, "FORBIDDEN")) {
    return "Non hai i permessi per modificare i ringraziamenti del sito."
  }
  if (errorHasCode(cause, "PROJECT_NOT_FOUND")) return "Il progetto non esiste più. Ricarica la pagina."
  if (errorHasCode(cause, "SECTION_NOT_FOUND")) return "La sezione non esiste più. Ricarica la pagina."
  if (errorHasCode(cause, "PERSON_NOT_FOUND")) return "La persona scelta non è più in People. Scegline un'altra."
  if (errorHasCode(cause, "NAME_REQUIRED")) return "Inserisci un nome o scegli una persona."
  if (errorHasCode(cause, "NOT_FOUND")) return "Non esiste più. Ricarica la pagina."
  if (errorHasCode(cause, "INVALID_ORDER")) {
    return "L'elenco è cambiato mentre lo riordinavi. Ricarica la pagina e riprova."
  }
  return fallback
}
