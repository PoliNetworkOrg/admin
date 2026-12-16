import { projectResourceFields, projectSlug } from "../projects/projects.validation.ts"
import type { ProjectContent, ProjectDetail, PROJECT_RESOURCE_KINDS } from "./project-portal.contract.ts"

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

/** The backend's limits for what a proposal holds. */
export const PROPOSAL_LIMITS = { title: 200, description: 20000, link: 2048, resources: 30, message: 1000 } as const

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
  try {
    const url = new URL(link)
    return url.protocol === "http:" || url.protocol === "https:" ? null : "Inserisci un link HTTP o HTTPS."
  } catch (error) {
    console.error(error)
    return "Inserisci un link HTTP o HTTPS valido, per esempio https://example.org."
  }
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
  const errors: EditorErrors = {}
  const title = values.title.trim()
  if (!title) errors.title = "Scrivi il titolo del progetto."
  else if (title.length > PROPOSAL_LIMITS.title) errors.title = `Usa al massimo ${PROPOSAL_LIMITS.title} caratteri.`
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

/** The fields that differ, in a fixed order, and whether the links differ. */
export function changedFields(before: StoredContent, after: StoredContent) {
  const fields = CONTENT_FIELDS.filter((field) => before[field] !== after[field])
  const resources =
    before.resources.length !== after.resources.length ||
    before.resources.some((resource, index) => !sameResource(resource, after.resources[index]))
  return { fields, resources }
}

function longestCommon<T>(a: T[], b: T[], same: (x: T, y: T) => boolean) {
  let previous = Array.from({ length: b.length + 1 }, () => 0)
  for (const item of a) {
    const row = [0]
    b.forEach((other, j) => row.push(same(item, other) ? previous[j] + 1 : Math.max(previous[j + 1], row[j])))
    previous = row
  }
  return previous[b.length]
}

/**
 * How the links differ: added and removed ones, those whose labels changed, and whether the ones both keep moved. Each
 * occurrence matches once, since a project may list the same address twice.
 */
export function compareResources(before: StoredResource[], after: StoredResource[]) {
  const remaining = [...after]
  const kept: { before: StoredResource; after: StoredResource }[] = []
  const removed: StoredResource[] = []
  for (const resource of before) {
    const exact = remaining.findIndex((candidate) => sameResource(resource, candidate))
    const index = exact === -1 ? remaining.findIndex((candidate) => sameTarget(resource, candidate)) : exact
    if (index === -1) removed.push(resource)
    else kept.push({ before: resource, after: remaining.splice(index, 1)[0] })
  }
  const added = remaining
  const changed = kept.filter((pair) => !sameResource(pair.before, pair.after))
  const keptBefore = before.filter((resource) => !removed.includes(resource))
  const keptAfter = after.filter((resource) => !added.includes(resource))
  const reordered = longestCommon(keptBefore, keptAfter, sameTarget) < keptBefore.length
  return { added, removed, changed, reordered }
}
