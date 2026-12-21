import { ExternalLink } from "lucide-react"
import type { ReactNode } from "react"

import { InlineAlert } from "@/components/primitives"

import { FieldChange } from "../association-portal/portal-profile-comparison"
import { PortalBadge } from "../association-portal/portal-ui"
import { projectWebsiteUrl } from "../projects/projects.validation"
import {
  changedFields,
  compareResources,
  type ContentField,
  contentFieldLabel,
  type StoredContent,
  type StoredResource,
} from "./project-content"
import { ProjectMark, resourceKindLabel } from "./project-portal-ui"

const label = "text-[13px] font-medium text-(--pn-fg-muted)"
const sides = "grid divide-y divide-(--pn-line) md:grid-cols-2 md:divide-x md:divide-y-0"
const linkClass = "inline-flex max-w-full items-center gap-1 text-(--pn-accent) hover:underline"

function Side({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2 px-4 py-3">
      <p className="text-xs font-medium text-(--pn-fg-muted)">{heading}</p>
      {children}
    </div>
  )
}

function Frame({ title, badges, children }: { title: string; badges: ReactNode; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border border-(--pn-line)">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
        <h4 className="text-sm font-semibold">{title}</h4>
        <div className="flex flex-wrap gap-2">{badges}</div>
      </div>
      {children}
    </div>
  )
}

/** "Windows · ARM64": the kind, and the labels that tell apart two links of the same kind. */
function resourceTitle(resource: StoredResource) {
  const labels = [resource.labelIt, resource.labelEn && resource.labelEn !== resource.labelIt ? resource.labelEn : null]
  return [resourceKindLabel[resource.kind], ...labels.filter(Boolean)].join(" · ")
}

/** A project's links as the website lists them, in order. */
export function ResourceList({ resources, ordered = false }: { resources: StoredResource[]; ordered?: boolean }) {
  if (!resources.length) return <span className="text-sm text-(--pn-fg-muted)">Nessuno</span>
  const List = ordered ? "ol" : "ul"
  return (
    <List className={ordered ? "list-decimal space-y-2 pl-4 text-sm" : "space-y-2 text-sm"}>
      {resources.map((resource, index) => (
        <li key={index} className="min-w-0">
          <p className="font-medium wrap-anywhere">{resourceTitle(resource)}</p>
          <a
            href={resource.url}
            target="_blank"
            rel="noreferrer"
            className="wrap-anywhere text-(--pn-accent) underline"
          >
            {resource.url}
          </a>
        </li>
      ))}
    </List>
  )
}

/** Everything a proposal puts on the website: for a new project, which has nothing online to compare with. */
export function ProjectPreview({ content }: { content: StoredContent }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <ProjectMark title={content.title} logo={content.logo} className="size-14 rounded-(--pn-r-4)" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold break-words">{content.title}</p>
          {content.slug && <p className="text-sm break-all text-(--pn-fg-muted)">{projectWebsiteUrl(content.slug)}</p>}
          {content.link && (
            <a href={content.link} target="_blank" rel="noreferrer" className={`${linkClass} text-sm`}>
              <span className="truncate">{content.link.replace(/^https?:\/\//, "")}</span>
              <ExternalLink aria-hidden className="size-3 shrink-0" />
            </a>
          )}
        </div>
      </div>
      <div className="space-y-1.5">
        <p className={label}>Descrizione in italiano</p>
        <p className="text-sm whitespace-pre-wrap">{content.descriptionIt || "—"}</p>
      </div>
      <div className="space-y-1.5">
        <p className={label}>Descrizione in inglese</p>
        <p className="text-sm whitespace-pre-wrap" lang="en">
          {content.descriptionEn || "—"}
        </p>
      </div>
      <div className="space-y-1.5">
        <p className={label}>Link e download</p>
        <ResourceList resources={content.resources} ordered />
      </div>
    </div>
  )
}

function LogoChange({ before, after, title }: { before: string | null; after: string | null; title: string }) {
  const mark = (logo: string | null) =>
    logo ? (
      <ProjectMark title={title} logo={logo} className="size-14 rounded-(--pn-r-4)" />
    ) : (
      <span className="text-sm text-(--pn-fg-muted)">Assente</span>
    )
  return (
    <Frame
      title="Logo"
      badges={
        before ? (
          after ? (
            <PortalBadge tone="brand">Modifica</PortalBadge>
          ) : (
            <PortalBadge tone="danger">Rimozione</PortalBadge>
          )
        ) : (
          <PortalBadge tone="success">Aggiunta</PortalBadge>
        )
      }
    >
      <div className={sides}>
        <Side heading="Online">{mark(before)}</Side>
        <Side heading="Proposta">{mark(after)}</Side>
      </div>
    </Frame>
  )
}

function ResourcesChange({ before, after }: { before: StoredResource[]; after: StoredResource[] }) {
  const { added, removed, changed, reordered } = compareResources(before, after)
  return (
    <Frame
      title="Link e download"
      badges={
        <>
          {reordered && <PortalBadge tone="brand">Ordine modificato</PortalBadge>}
          {!!changed.length && (
            <PortalBadge tone="brand">
              {changed.length} {changed.length === 1 ? "modificato" : "modificati"}
            </PortalBadge>
          )}
          {!!removed.length && <PortalBadge tone="danger">{removed.length} da rimuovere</PortalBadge>}
          {!!added.length && <PortalBadge tone="success">{added.length} da aggiungere</PortalBadge>}
        </>
      }
    >
      {reordered ? (
        <div className={sides}>
          <Side heading="Ordine online">
            <ResourceList resources={before} ordered />
          </Side>
          <Side heading="Ordine proposto">
            <ResourceList resources={after} ordered />
          </Side>
        </div>
      ) : (
        <div className="divide-y divide-(--pn-line)">
          {(!!removed.length || !!added.length) && (
            <div className={sides}>
              <Side heading="Link da rimuovere">
                <ResourceList resources={removed} />
              </Side>
              <Side heading="Link da aggiungere">
                <ResourceList resources={added} />
              </Side>
            </div>
          )}
          {!!changed.length && (
            <div className={sides}>
              <Side heading="Etichette online">
                <ResourceList resources={changed.map((pair) => pair.before)} />
              </Side>
              <Side heading="Etichette proposte">
                <ResourceList resources={changed.map((pair) => pair.after)} />
              </Side>
            </div>
          )}
        </div>
      )}
    </Frame>
  )
}

/**
 * What a proposal changes, field by field: the text with the changed words marked, the logo, and the links (added,
 * removed, relabelled, moved). `before` is what the proposal was written against: the website's content for an owner,
 * the `base` it was sent against for the IT Lead, who also passes `current` (what the website shows now) to learn of
 * direct edits made in Web › Projects since.
 */
export function ProjectComparison({
  before,
  after,
  current,
  sentBase = false,
  heading = "Modifiche proposte",
}: {
  before: StoredContent
  after: StoredContent
  /** What the site shows now, when it may differ from `before`: the changes made since are pointed out. */
  current?: StoredContent | null
  /** `before` is the version online when the proposal was sent, not the one online now. */
  sentBase?: boolean
  heading?: string
}) {
  const { fields, resources } = changedFields(before, after)
  const moved = current ? changedFields(before, current) : { fields: [], resources: false }
  const movedFields: (ContentField | "resources")[] = [
    ...moved.fields,
    ...(moved.resources ? ["resources" as const] : []),
  ]
  const proposedFields: (ContentField | "resources")[] = [...fields, ...(resources ? ["resources" as const] : [])]
  const overwritten = movedFields.filter((field) => proposedFields.includes(field))
  const names = (list: (ContentField | "resources")[]) =>
    list.map((field) => contentFieldLabel(field).toLocaleLowerCase("it")).join(", ")
  return (
    <div className="space-y-3">
      <header className="space-y-1">
        <h3 className="font-semibold">{heading}</h3>
        <p className="text-sm text-(--pn-fg-muted)">
          {proposedFields.length
            ? sentBase
              ? "Differenze rispetto alla versione online quando la proposta è stata inviata."
              : "Differenze rispetto a quello che il sito mostra ora."
            : "La proposta coincide con la versione online."}
        </p>
      </header>
      {movedFields.length > 0 && (
        <InlineAlert tone="warning">
          <p className="font-medium">Il progetto è cambiato dopo l’invio</p>
          <p>
            Web › Projects ha modificato {names(movedFields)}. Approvando si applicano solo i campi che la proposta
            cambia
            {overwritten.length
              ? `: ${names(overwritten)} ${overwritten.length === 1 ? "verrebbe sostituito" : "verrebbero sostituiti"} con la versione proposta.`
              : ", e le modifiche fatte da Web › Projects restano."}
          </p>
        </InlineAlert>
      )}
      {fields.map((field) =>
        field === "logo" ? (
          <LogoChange key={field} before={before.logo} after={after.logo} title={after.title} />
        ) : (
          <FieldChange
            key={field}
            label={contentFieldLabel(field)}
            before={before[field] || null}
            after={after[field] || null}
            words={field === "descriptionIt" || field === "descriptionEn"}
            language={field === "descriptionEn" ? "en" : field === "descriptionIt" ? "it" : undefined}
          />
        )
      )}
      {resources && <ResourcesChange before={before.resources} after={after.resources} />}
      <details className="rounded-lg border border-(--pn-line) px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Confronta le versioni complete</summary>
        <div className="mt-4 grid gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">
              {current === undefined ? "Online" : "Online all’invio"}
            </h4>
            <ProjectPreview content={before} />
          </div>
          <div className="min-w-0">
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">Proposta</h4>
            <ProjectPreview content={after} />
          </div>
        </div>
      </details>
    </div>
  )
}
