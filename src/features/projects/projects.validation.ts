import { z } from "zod"

import { errorHasCode } from "../../lib/errors.ts"
import { SLUG_PATTERN, slugify } from "../../lib/slug.ts"
import {
  PROJECT_LINK_MAX_LENGTH,
  PROJECT_LOGO_MAX_SIZE,
  PROJECT_LOGO_TYPES,
  PROJECT_RESOURCE_KINDS,
  PROJECT_RESOURCE_LABEL_MAX_LENGTH,
  PROJECT_SLUG_MAX_LENGTH,
} from "./projects.constants.ts"
import type { Project, ProjectCategory, ProjectForm } from "./types.ts"

const projectCategorySchema = z.enum(["news", "general", "deprecated"])
const IMAGE_TYPES = new Set<string>(PROJECT_LOGO_TYPES)

/**
 * A project's address on the website, `/progetti/<slug>`: lowercase kebab-case with at least one letter, since an
 * all-digit path is an old numeric project id. Unique across projects (the backend answers `DUPLICATE_SLUG`).
 */
export const projectSlug = z
  .string()
  .trim()
  .min(1, "Enter a slug.")
  .max(PROJECT_SLUG_MAX_LENGTH, `Keep the slug within ${PROJECT_SLUG_MAX_LENGTH} characters.`)
  .regex(SLUG_PATTERN, "Use lowercase letters, numbers and single hyphens, such as polimi-webex-enhancer.")
  .regex(/[a-z]/, "Include at least one letter: an address of only digits is an old project number.")

/** The first problem with a typed slug, or `null` if the backend will take it. */
export function projectSlugError(slug: string) {
  const result = projectSlug.safeParse(slug)
  return result.success ? null : (result.error.issues[0]?.message ?? "Enter a valid slug.")
}

/**
 * The slug the backend generates from a title when none is given: "PoliMi Webex Enhancer" → "polimi-webex-enhancer".
 * One with no letter gets a "project-" prefix ("2048" → "project-2048"), so it never reads as an old numeric id.
 */
export function projectSlugFromTitle(title: string) {
  const slug = slugify(title, PROJECT_SLUG_MAX_LENGTH)
  if (/[a-z]/.test(slug)) return slug
  if (!slug) return "project"
  return `project-${slug}`.slice(0, PROJECT_SLUG_MAX_LENGTH).replace(/-+$/, "")
}

/** What a new project's slug field suggests while it follows the title: nothing until there is a title. */
export function suggestedSlug(title: string) {
  return title.trim() ? projectSlugFromTitle(title) : ""
}

/** The project's page on the public website. */
export function projectWebsiteUrl(slug: string) {
  return `https://polinetwork.org/progetti/${slug}`
}

function requiredText(data: FormData, key: string, maxLength: number) {
  const result = z.string().trim().min(1).max(maxLength).safeParse(data.get(key))
  if (!result.success) throw new Error(`INVALID_${key.toUpperCase()}`)
  return result.data
}

function optionalText(data: FormData, key: string, maxLength: number) {
  const result = z.string().safeParse(data.get(key))
  if (!result.success) return null
  const trimmed = result.data.trim()
  if (trimmed.length > maxLength) throw new Error(`INVALID_${key.toUpperCase()}`)
  return trimmed || null
}

function optionalLink(data: FormData) {
  const link = optionalText(data, "link", 2048)
  if (!link) return null
  try {
    const url = new URL(link)
    if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("INVALID_LINK")
  } catch (error) {
    console.error(error)
    throw new Error("INVALID_LINK")
  }
  return link
}

/** Empty or missing: a new project gets one generated from its title, an existing one keeps its own. */
function optionalSlug(data: FormData) {
  const value = z.string().safeParse(data.get("slug"))
  if (!value.success || value.data.trim() === "") return null
  const result = projectSlug.safeParse(value.data)
  if (!result.success) throw new Error("INVALID_SLUG")
  return result.data
}

/**
 * The multipart body `createProject`/`editProject` validate; the logo is sent only when a new file was chosen. Editing
 * `saved`, the slug is sent only when it was changed: an edit made on an older copy of the project then can't put back
 * a slug someone else has since changed, breaking its new address without the warning.
 */
export function projectFormData(values: ProjectForm, category: ProjectCategory, saved?: Pick<Project, "id" | "slug">) {
  const data = new FormData()
  if (saved) data.set("id", String(saved.id))
  data.set("title", values.title.trim())
  const slug = values.slug.trim()
  // Empty on a new project: the backend generates it from the title.
  if (slug !== saved?.slug) data.set("slug", slug)
  data.set("descriptionIt", values.descriptionIt.trim())
  data.set("descriptionEn", values.descriptionEn.trim())
  data.set("link", values.link.trim())
  data.set("category", category)
  if (values.logoFile) data.set("logoFile", values.logoFile)
  return data
}

export function parseProjectForm(data: FormData) {
  const category = projectCategorySchema.safeParse(data.get("category"))
  if (!category.success) throw new Error("INVALID_CATEGORY")

  const logoValue = data.get("logoFile")
  const logoFile = logoValue instanceof File && logoValue.size > 0 ? logoValue : null
  if (logoFile && (!IMAGE_TYPES.has(logoFile.type) || logoFile.size > PROJECT_LOGO_MAX_SIZE)) {
    throw new Error(logoFile.size > PROJECT_LOGO_MAX_SIZE ? "LOGO_TOO_LARGE" : "INVALID_LOGO_TYPE")
  }

  return {
    title: requiredText(data, "title", 160),
    slug: optionalSlug(data),
    descriptionIt: requiredText(data, "descriptionIt", 5000),
    descriptionEn: requiredText(data, "descriptionEn", 5000),
    link: optionalLink(data),
    logo: optionalText(data, "logo", 4 * 1024 * 1024),
    logoFile,
    category: category.data,
  }
}

export function parseEditProjectForm(data: FormData) {
  const id = Number(data.get("id"))
  if (!Number.isInteger(id) || id <= 0) throw new Error("INVALID_ID")
  return { id, ...parseProjectForm(data) }
}

/** The project form's text fields, as the MCP takes them; the logo is the `logoFile` file. The parsers decide. */
export const projectFormFields = z.object({
  title: z.string().trim().min(1).max(160),
  slug: projectSlug.optional(),
  descriptionIt: z.string().trim().min(1).max(5000),
  descriptionEn: z.string().trim().min(1).max(5000),
  link: z
    .url({ protocol: /^https?$/ })
    .max(2048)
    .optional(),
  category: projectCategorySchema,
})
export const editProjectFormFields = projectFormFields.extend({ id: z.number().int().positive() })

/** The largest id the backend's Postgres `integer` columns hold. */
export const MAX_ID = 2_147_483_647
const positiveId = z.number().int().positive().max(MAX_ID)

export const projectIdInput = z.object({ id: positiveId })
export const reorderProjectsInput = z.object({ projectIds: z.array(z.number().int().positive()).min(1) })

const resourceKind = z.enum(PROJECT_RESOURCE_KINDS, "Choose what the link is.")
const resourceUrl = z
  .string()
  .trim()
  .min(1, "Enter the link.")
  .max(PROJECT_LINK_MAX_LENGTH, `Use at most ${PROJECT_LINK_MAX_LENGTH} characters.`)
  .pipe(z.url({ protocol: /^https?$/, error: "Enter a valid HTTP or HTTPS link." }))
  // Written out in full, as the website links it: "https:host/path" would resolve against the website's own page.
  .transform((url) => new URL(url).href)
  // The backend caps the saved address, which percent-encoding can make several times longer than the one typed.
  .pipe(z.string().max(PROJECT_LINK_MAX_LENGTH, "This link is too long once written out in full."))

/**
 * Tells apart two resources of the same kind ("x64", "ARM64"); empty or `null` means none. Left out, it stays as it
 * is, as the backend does: an MCP edit that only fixes the address keeps the link's labels.
 */
const resourceLabel = z
  .string()
  .trim()
  .max(PROJECT_RESOURCE_LABEL_MAX_LENGTH, `Use at most ${PROJECT_RESOURCE_LABEL_MAX_LENGTH} characters.`)
  .nullish()
  .transform((label) => (label === undefined ? undefined : label || null))

export const projectResourceFields = z
  .object({ kind: resourceKind, url: resourceUrl, labelIt: resourceLabel, labelEn: resourceLabel })
  .strict()
export const projectResourceInput = projectResourceFields.extend({ projectId: positiveId }).strict()
export const editProjectResourceInput = projectResourceFields.extend({ id: positiveId }).strict()
export const projectResourceIdInput = z.object({ id: positiveId }).strict()
/** Every resource of the project once, in order: the backend refuses a partial list. */
export const reorderProjectResourcesInput = z
  .object({
    projectId: positiveId,
    resourceIds: z
      .array(positiveId)
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length, "Duplicate ids"),
  })
  .strict()

/** A clear message for every error the project resource procedures report. */
export function projectResourceErrorMessage(cause: unknown, fallback: string) {
  if (errorHasCode(cause, "UNAUTHORIZED")) return "You don't have permission to edit the website's projects."
  if (errorHasCode(cause, "NOT_FOUND")) return "The link or its project no longer exists. Reload the page."
  // The page has already reloaded the links by the time this shows.
  if (errorHasCode(cause, "INVALID_ORDER")) return "The links changed while you reordered them. Try again."
  return fallback
}

export function projectSaveErrorMessage(cause: unknown) {
  if (errorHasCode(cause, "INVALID_LINK")) return "Enter a valid HTTP or HTTPS project URL."
  if (errorHasCode(cause, "INVALID_TITLE")) return "Enter a project title no longer than 160 characters."
  if (errorHasCode(cause, "DUPLICATE_SLUG")) return "Another project already uses this slug. Choose a different one."
  if (errorHasCode(cause, "INVALID_SLUG")) {
    return "Use lowercase letters, numbers and single hyphens for the slug, with at least one letter."
  }
  if (errorHasCode(cause, "INVALID_DESCRIPTIONIT")) {
    return "Enter an Italian description no longer than 5,000 characters."
  }
  if (errorHasCode(cause, "INVALID_DESCRIPTIONEN")) {
    return "Enter an English description no longer than 5,000 characters."
  }
  if (errorHasCode(cause, "INVALID_CATEGORY")) return "Choose a valid project category."
  if (errorHasCode(cause, "LOGO_TOO_LARGE")) return "The logo must be no larger than 1 MB."
  if (errorHasCode(cause, "INVALID_LOGO_TYPE")) return "Choose an SVG, PNG, or JPEG logo."
  if (errorHasCode(cause, "NOT_FOUND")) return "This project no longer exists. Reload the page."

  return "The project could not be saved. Check your permissions and try again."
}
