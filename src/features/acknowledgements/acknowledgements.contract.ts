import { z } from "zod"

/**
 * A copy of the backend's `web.acknowledgements` shapes (PoliNetworkOrg/backend, `src/routers/web/acknowledgements.ts`):
 * the website's Ringraziamenti page, made of projects, their sections and the people credited in them. The published
 * SDK predates them, so `acknowledgements.api.server.ts` parses every response with these schemas. Keep the two copies
 * in step.
 */

/** The backend's icons for a section; `acknowledgement-icon.tsx` draws each one. */
export const ACKNOWLEDGEMENT_ICONS = [
  "settings",
  "palette",
  "code",
  "smile",
  "users",
  "megaphone",
  "server",
  "shield",
  "book",
  "camera",
  "heart",
  "star",
] as const
export const acknowledgementIconSchema = z.enum(ACKNOWLEDGEMENT_ICONS)
export type AcknowledgementIconName = z.infer<typeof acknowledgementIconSchema>

/**
 * A credited person. `name` is what the website shows: the People record's current name when `personId` links one,
 * else `typedName`, the name typed in (or saved from the record when it was linked).
 */
export const creditSchema = z.object({
  id: z.number(),
  name: z.string(),
  tag: z.string().nullable(),
  tagEn: z.string().nullable(),
  personId: z.string().nullable(),
  typedName: z.string(),
})
export type Credit = z.infer<typeof creditSchema>

export const sectionSchema = z.object({
  id: z.number(),
  name: z.string(),
  /** Empty until translated. */
  nameEn: z.string(),
  icon: acknowledgementIconSchema,
  credits: z.array(creditSchema),
})
export type Section = z.infer<typeof sectionSchema>

/** `credits` are the people listed directly under the project, outside its sections. */
export const projectSchema = z.object({
  id: z.number(),
  name: z.string(),
  nameEn: z.string(),
  /** A page of the site (`/progetti/...`) or an http(s) address; `null` leaves the name plain text. */
  url: z.string().nullable(),
  sections: z.array(sectionSchema),
  credits: z.array(creditSchema),
})
export type Project = z.infer<typeof projectSchema>

/** `web.acknowledgements.manage`: every project in display order. */
export const pageSchema = z.object({ projects: z.array(projectSchema) })
export type AcknowledgementsPageData = z.infer<typeof pageSchema>

const savedProjectSchema = z.object({
  id: z.number(),
  name: z.string(),
  nameEn: z.string(),
  url: z.string().nullable(),
  position: z.number(),
})
const savedSectionSchema = z.object({
  id: z.number(),
  projectId: z.number(),
  name: z.string(),
  nameEn: z.string(),
  icon: acknowledgementIconSchema,
  position: z.number(),
})
const savedCreditSchema = z.object({
  id: z.number(),
  projectId: z.number(),
  sectionId: z.number().nullable(),
  personId: z.string().nullable(),
  name: z.string(),
  tag: z.string().nullable(),
  tagEn: z.string().nullable(),
  position: z.number(),
})

/** The errors the procedures answer with instead of throwing. */
export const ACKNOWLEDGEMENT_ERRORS = [
  "NOT_FOUND",
  "PROJECT_NOT_FOUND",
  "SECTION_NOT_FOUND",
  "PERSON_NOT_FOUND",
  "NAME_REQUIRED",
  "INVALID_ORDER",
] as const
const errorSchema = z.object({ error: z.enum(ACKNOWLEDGEMENT_ERRORS) })
const doneSchema = z.object({ error: z.union([z.null(), z.enum(ACKNOWLEDGEMENT_ERRORS)]) })

export const savedProjectResultSchema = z.union([savedProjectSchema, errorSchema])
export const savedSectionResultSchema = z.union([savedSectionSchema, errorSchema])
export const savedCreditResultSchema = z.union([savedCreditSchema, errorSchema])
export const doneResultSchema = doneSchema

export type SavedProject = z.infer<typeof savedProjectSchema>
export type SavedSection = z.infer<typeof savedSectionSchema>
export type SavedCredit = z.infer<typeof savedCreditSchema>
export type AcknowledgementError = (typeof ACKNOWLEDGEMENT_ERRORS)[number]
