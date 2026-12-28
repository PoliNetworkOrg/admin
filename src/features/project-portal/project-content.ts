import { PROJECT_DESCRIPTION_MAX_LENGTH, PROJECT_TITLE_MAX_LENGTH } from "../projects/projects.constants.ts"
import { projectResourceFields, projectSlug } from "../projects/projects.validation.ts"
import type { ProjectDetail, PROJECT_RESOURCE_KINDS, ProjectRequestStatus } from "./project-portal.types.ts"
import {
  type ProjectContent,
  projectContentSchema,
  saveChangeSchema,
  saveCreationSchema,
} from "./project-portal.validation.ts"

type ResourceKind = (typeof PROJECT_RESOURCE_KINDS)[number]
/** A project's content as the backend stores it: the website's, or what a request proposes. */
export type StoredContent = {
  title: string
  slug?: string
  descriptionIt: string
  descriptionEn: string
  link: string | null
  logo: string | null
  resources: { kind: ResourceKind; url: string; labelIt: string | null; labelEn: string | null }[]
}
export type StoredResource = StoredContent["resources"][number]

/** A link in the editor: `id` only tells rows apart while they are sorted. */
export type EditorResource = StoredResource & { id: number }
/** What the editor holds: text as typed, `slug` empty for one generated from the title. */
export type EditorValues = {
  title: string
  slug: string
  descriptionIt: string
  descriptionEn: string
  link: string
  logo: string | null
  resources: EditorResource[]
}
export type EditorField = "title" | "slug" | "descriptionIt" | "descriptionEn" | "link"
export type EditorErrors = Partial<Record<EditorField, string>>

/**
 * The limits for what the editor saves. The backend takes a longer title and descriptions, but Web › Projects refuses
 * them: once approved, the IT Lead could no longer edit the project there.
 */
export const PROPOSAL_LIMITS = {
  title: PROJECT_TITLE_MAX_LENGTH,
  description: PROJECT_DESCRIPTION_MAX_LENGTH,
  link: 2048,
  resources: 30,
  message: 1000,
} as const

const limitedTexts = {
  title: projectContentSchema.shape.title.max(PROPOSAL_LIMITS.title),
  descriptionIt: projectContentSchema.shape.descriptionIt.max(PROPOSAL_LIMITS.description),
  descriptionEn: projectContentSchema.shape.descriptionEn.max(PROPOSAL_LIMITS.description),
}
/** The saves as this dashboard takes them, from the editor and the MCP alike: the contract's, within those limits. */
export const proposalCreationSchema = saveCreationSchema.extend({ content: projectContentSchema.extend(limitedTexts) })
export const proposalChangeSchema = saveChangeSchema.extend({
  content: saveChangeSchema.shape.content.extend(limitedTexts),
})

const tooLong = (value: string, max: number) =>
  value.trim().length > max
    ? `Usa al massimo ${max} caratteri: ora sono ${value.trim().length}. Accorcia il testo per salvare.`
    : undefined

/** The texts longer than the editor saves, as a project published or a draft saved before these limits may hold. */
export function lengthErrors(values: Pick<EditorValues, "title" | "descriptionIt" | "descriptionEn">): EditorErrors {
  const errors: EditorErrors = {}
  const title = tooLong(values.title, PROPOSAL_LIMITS.title)
  const descriptionIt = tooLong(values.descriptionIt, PROPOSAL_LIMITS.description)
  const descriptionEn = tooLong(values.descriptionEn, PROPOSAL_LIMITS.description)
  if (title) errors.title = title
  if (descriptionIt) errors.descriptionIt = descriptionIt
  if (descriptionEn) errors.descriptionEn = descriptionEn
  return errors
}

let nextId = 0
export const resourceRow = (resource: StoredResource): EditorResource => ({ ...resource, id: ++nextId })

export function editorValues(content: StoredContent): EditorValues {
  return {
    title: content.title,
    slug: content.slug ?? "",
    descriptionIt: content.descriptionIt,
    descriptionEn: content.descriptionEn,
    link: content.link ?? "",
    logo: content.logo,
    resources: content.resources.map(resourceRow),
  }
}

export const EMPTY_CONTENT: StoredContent = {
  title: "",
  descriptionIt: "",
  descriptionEn: "",
  link: null,
  logo: null,
  resources: [],
}

/** What the website shows of a project now, as a proposal would say it. */
export function publishedContent(
  project: Pick<ProjectDetail, "title" | "descriptionIt" | "descriptionEn" | "link" | "logo" | "resources">
): StoredContent {
  return {
    title: project.title,
    descriptionIt: project.descriptionIt,
    descriptionEn: project.descriptionEn,
    link: project.link,
    logo: project.logo,
    resources: project.resources.map(({ kind, url, labelIt, labelEn }) => ({ kind, url, labelIt, labelEn })),
  }
}

function linkError(link: string) {
  if (!link) return null
  if (link.length > PROPOSAL_LIMITS.link) return `Usa al massimo ${PROPOSAL_LIMITS.link} caratteri.`
  // The contract's own rule: it refuses some addresses `new URL` reads, such as "https:example.org".
  return projectContentSchema.shape.link.safeParse(link).success
    ? null
    : "Inserisci un link HTTP o HTTPS valido, per esempio https://example.org."
}

/** The first problem with a suggested slug, in Italian, or null; empty is fine (generated from the title). */
export function slugError(slug: string) {
  if (!slug.trim()) return null
  const result = projectSlug.safeParse(slug)
  if (result.success) return null
  if (slug.trim().length > 100) return "Usa al massimo 100 caratteri."
  return /[a-z]/.test(slug)
    ? "Usa lettere minuscole, numeri e trattini singoli, per esempio orari-polimi."
    : "Usa almeno una lettera: un indirizzo di sole cifre è un vecchio numero di progetto."
}

/**
 * The content to save, or the fields to fix. A draft needs only a valid title, slug and link; `complete` (sending it to
 * the IT Lead) also both descriptions, as Web › Projects asks of every project.
 */
export function contentOf(
  values: EditorValues,
  { creation, complete }: { creation: boolean; complete: boolean }
): { content: ProjectContent; errors: null } | { content: null; errors: EditorErrors } {
  const errors = lengthErrors(values)
  const title = values.title.trim()
  if (!title) errors.title = "Scrivi il titolo del progetto."
  const slug = values.slug.trim()
  if (creation) {
    const problem = slugError(slug)
    if (problem) errors.slug = problem
  }
  const descriptionIt = values.descriptionIt.trim()
  const descriptionEn = values.descriptionEn.trim()
  if (complete && !descriptionIt) errors.descriptionIt = "Scrivi la descrizione in italiano."
  if (complete && !descriptionEn) errors.descriptionEn = "Scrivi la descrizione in inglese."
  const link = values.link.trim()
  const linkProblem = linkError(link)
  if (linkProblem) errors.link = linkProblem
  if (Object.keys(errors).length) return { content: null, errors }
  const content: ProjectContent = {
    title,
    descriptionIt,
    descriptionEn,
    link: link || null,
    logo: values.logo,
    resources: values.resources.map(({ kind, url, labelIt, labelEn }) => ({ kind, url, labelIt, labelEn })),
  }
  if (creation && slug) content.slug = slug
  return { content, errors: null }
}

export type ResourceErrors = Partial<Record<"kind" | "url" | "labelIt" | "labelEn", string>>
const RESOURCE_ERRORS = {
  kind: "Scegli il tipo di link.",
  url: "Inserisci un link HTTP o HTTPS valido.",
  labelIt: "Usa al massimo 60 caratteri.",
  labelEn: "Usa al massimo 60 caratteri.",
} as const

/** A link as typed, checked with Web › Projects' rules (the address written out in full), with Italian errors. */
export function resourceOf(input: { kind: ResourceKind | null; url: string; labelIt: string; labelEn: string }) {
  const parsed = projectResourceFields.safeParse(input)
  if (parsed.success)
    return {
      resource: {
        kind: parsed.data.kind,
        url: parsed.data.url,
        labelIt: parsed.data.labelIt ?? null,
        labelEn: parsed.data.labelEn ?? null,
      } satisfies StoredResource,
      errors: null,
    }
  const errors: ResourceErrors = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0]
    if (field === "kind" || field === "url" || field === "labelIt" || field === "labelEn")
      errors[field] = RESOURCE_ERRORS[field]
  }
  return { resource: null, errors }
}

const FIELD_LABELS = {
  title: "Titolo",
  descriptionIt: "Descrizione in italiano",
  descriptionEn: "Descrizione in inglese",
  link: "Link principale",
  logo: "Logo",
} as const
export type ContentField = keyof typeof FIELD_LABELS
export const CONTENT_FIELDS: readonly ContentField[] = ["title", "descriptionIt", "descriptionEn", "link", "logo"]
export const contentFieldLabel = (field: ContentField | "resources") =>
  field === "resources" ? "Link e download" : FIELD_LABELS[field]

const sameResource = (a: StoredResource, b: StoredResource) =>
  a.kind === b.kind && a.url === b.url && a.labelIt === b.labelIt && a.labelEn === b.labelEn

/** The same address of the same kind, whatever its labels: a changed link rather than one removed and one added. */
const sameTarget = (a: StoredResource, b: StoredResource) => a.kind === b.kind && a.url === b.url

/** Whether a proposal, its texts trimmed as they are saved, shows what the website already does. */
export function proposesNothing(content: StoredContent, published: StoredContent) {
  const trimmed = {
    ...published,
    title: published.title.trim(),
    descriptionIt: published.descriptionIt.trim(),
    descriptionEn: published.descriptionEn.trim(),
    link: published.link?.trim() || null,
  }
  const { fields, resources } = changedFields(trimmed, content)
  return !fields.length && !resources
}

/**
 * What a change in the IT Lead's queue is compared as. The logo it proposed is deleted when it is withdrawn or closed:
 * the one it is compared with stands in, or it would read as a removal nobody proposed.
 */
export const comparedContent = (
  status: ProjectRequestStatus,
  content: StoredContent,
  before: StoredContent
): StoredContent => (status === "withdrawn" || status === "closed" ? { ...content, logo: before.logo } : content)

/** The fields that differ, in a fixed order, and whether the links differ. */
export function changedFields(before: StoredContent, after: StoredContent) {
  const fields = CONTENT_FIELDS.filter((field) => before[field] !== after[field])
  const resources =
    before.resources.length !== after.resources.length ||
    before.resources.some((resource, index) => !sameResource(resource, after.resources[index]))
  return { fields, resources }
}

/**
 * How the links differ: added and removed ones, those whose labels changed, and whether the ones both keep moved. Each
 * occurrence matches once, since a project may list the same address twice.
 */
export function compareResources(before: StoredResource[], after: StoredResource[]) {
  const remaining = after.map((resource, index) => ({ resource, index }))
  const kept: { before: StoredResource; after: StoredResource; index: number }[] = []
  const removed: StoredResource[] = []
  for (const resource of before) {
    const exact = remaining.findIndex((candidate) => sameResource(resource, candidate.resource))
    const index = exact === -1 ? remaining.findIndex((candidate) => sameTarget(resource, candidate.resource)) : exact
    if (index === -1) removed.push(resource)
    else {
      const [match] = remaining.splice(index, 1)
      kept.push({ before: resource, after: match.resource, index: match.index })
    }
  }
  const added = remaining.map((candidate) => candidate.resource)
  const changed = kept.filter((pair) => !sameResource(pair.before, pair.after))
  // By the pairs matched above, labels included: two links to the same address may swap places.
  const reordered = kept.some((pair, position) => position > 0 && pair.index < kept[position - 1].index)
  return { added, removed, changed, reordered }
}
