import { diffWordsWithSpace } from "diff"
import type { ReactNode } from "react"

import { courseName } from "./portal-courses"
import { compareProfiles } from "./portal-profile-changes"
import { platformLabel, PortalBadge, ProfilePreview } from "./portal-ui"
import type { CourseCatalogue, Profile } from "./portal.contract"

const absent = <span className="text-sm text-(--pn-fg-muted)">Assente</span>

function Side({ heading, children }: { heading: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1 px-4 py-3">
      <p className="text-xs font-medium text-(--pn-fg-muted)">{heading}</p>
      {children}
    </div>
  )
}

const sides = "grid divide-y divide-(--pn-line) md:grid-cols-2 md:divide-x md:divide-y-0"

function Mark({ before = false, children }: { before?: boolean; children: ReactNode }) {
  return before ? (
    <del className="rounded-sm bg-(--pn-danger-bg) text-(--pn-danger-fg)">{children}</del>
  ) : (
    <ins className="rounded-sm bg-(--pn-success-bg) text-(--pn-success-fg) no-underline">{children}</ins>
  )
}

type Change = {
  label: string
  before: string | null
  after: string | null
  /** Mark the changed words rather than the whole value. */
  words?: boolean
  language?: "it" | "en"
}

function TextChange({ before, after, words, language }: Change) {
  const parts = words && before && after ? diffWordsWithSpace(before, after, { maxEditLength: 300 }) : undefined
  return (
    <div className={sides}>
      <Side heading="Online">
        {before ? (
          <p lang={language} className="text-sm wrap-anywhere whitespace-pre-wrap">
            {parts ? (
              parts
                .filter((part) => !part.added)
                .map((part, index) =>
                  part.removed ? (
                    <Mark before key={index}>
                      {part.value}
                    </Mark>
                  ) : (
                    <span key={index}>{part.value}</span>
                  )
                )
            ) : (
              <Mark before>{before}</Mark>
            )}
          </p>
        ) : (
          absent
        )}
      </Side>
      <Side heading="Proposta">
        {after ? (
          <p lang={language} className="text-sm wrap-anywhere whitespace-pre-wrap">
            {parts ? (
              parts
                .filter((part) => !part.removed)
                .map((part, index) =>
                  part.added ? <Mark key={index}>{part.value}</Mark> : <span key={index}>{part.value}</span>
                )
            ) : (
              <Mark>{after}</Mark>
            )}
          </p>
        ) : (
          absent
        )}
      </Side>
    </div>
  )
}

function ChangedLinks({ links, ordered }: { links: Profile["links"]; ordered: boolean }) {
  if (!links.length) return <span className="text-sm text-(--pn-fg-muted)">Nessuno</span>
  const List = ordered ? "ol" : "ul"
  return (
    <List className={ordered ? "list-decimal space-y-2 pl-4 text-sm" : "space-y-2 text-sm"}>
      {links.map((link, index) => {
        const platform = platformLabel[link.platform]
        return (
          <li key={index}>
            <p className="font-medium wrap-anywhere">
              {link.label}
              {link.label.toLocaleLowerCase("it") !== platform.toLocaleLowerCase("it") && ` · ${platform}`}
            </p>
            <a href={link.url} target="_blank" rel="noreferrer" className="wrap-anywhere text-(--pn-accent) underline">
              {link.url}
            </a>
          </li>
        )
      })}
    </List>
  )
}

function NameList({ names }: { names: string[] }) {
  if (!names.length) return <span className="text-sm text-(--pn-fg-muted)">Nessuno</span>
  return (
    <ul className="space-y-1 text-sm">
      {names.map((name) => (
        <li key={name} className="wrap-anywhere">
          {name}
        </li>
      ))}
    </ul>
  )
}

/** A set that changed (courses, campuses): what the proposal drops next to what it adds. */
function SetChange({ label, added, removed }: { label: string; added: string[]; removed: string[] }) {
  return (
    <div className="overflow-hidden rounded-lg border border-(--pn-line)">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex flex-wrap gap-2">
          {!!removed.length && <PortalBadge tone="danger">{removed.length} da rimuovere</PortalBadge>}
          {!!added.length && <PortalBadge tone="success">{added.length} da aggiungere</PortalBadge>}
        </div>
      </div>
      <div className={sides}>
        <Side heading="Da rimuovere">
          <NameList names={removed} />
        </Side>
        <Side heading="Da aggiungere">
          <NameList names={added} />
        </Side>
      </div>
    </div>
  )
}

/** One changed field: its name and whether it is added, changed or removed, then what is online next to the proposal. */
export function FieldChange(change: Change) {
  return (
    <div className="overflow-hidden rounded-lg border border-(--pn-line)">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
        <h4 className="text-sm font-semibold">{change.label}</h4>
        {change.before ? (
          change.after ? (
            <PortalBadge tone="brand">Modifica</PortalBadge>
          ) : (
            <PortalBadge tone="danger">Rimozione</PortalBadge>
          )
        ) : (
          <PortalBadge tone="success">Aggiunta</PortalBadge>
        )}
      </div>
      <TextChange {...change} />
    </div>
  )
}

export function ProfileComparison({
  published,
  proposed,
  catalogue,
}: {
  published: Profile
  proposed: Profile
  /** Names the courses; null when it could not be read, and they show as codes. */
  catalogue: CourseCatalogue | null
}) {
  const { fields, links, courses } = compareProfiles(published, proposed)
  const names = (codes: number[]) => codes.map((code) => courseName(catalogue, code))
  return (
    <div className="space-y-3">
      <header className="space-y-1">
        <h3 className="font-semibold">Modifiche proposte</h3>
        <p className="text-sm text-(--pn-fg-muted)">
          {fields.length || links || courses
            ? "Differenze rispetto alla scheda attualmente pubblicata sul sito."
            : "La proposta coincide con la scheda attualmente pubblicata sul sito."}
        </p>
      </header>
      {fields.map(({ field, label, before, after }) => {
        const language = field === "descriptionEn" ? "en" : field === "descriptionIt" ? "it" : undefined
        return (
          <FieldChange key={field} label={label} before={before} after={after} words={!!language} language={language} />
        )
      })}
      {links && (
        <div className="overflow-hidden rounded-lg border border-(--pn-line)">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
            <h4 className="text-sm font-semibold">Sito e social</h4>
            <div className="flex flex-wrap gap-2">
              {links.reordered && <PortalBadge tone="brand">Ordine modificato</PortalBadge>}
              {!!links.removed && <PortalBadge tone="danger">{links.removed} da rimuovere</PortalBadge>}
              {!!links.added && <PortalBadge tone="success">{links.added} da aggiungere</PortalBadge>}
            </div>
          </div>
          <div className={sides}>
            <Side heading={links.reordered ? "Ordine online" : "Link da rimuovere"}>
              <ChangedLinks links={links.before} ordered={links.reordered} />
            </Side>
            <Side heading={links.reordered ? "Ordine proposto" : "Link da aggiungere"}>
              <ChangedLinks links={links.after} ordered={links.reordered} />
            </Side>
          </div>
        </div>
      )}
      {courses?.crossProgramme && (
        <FieldChange
          label="Trasversale a tutti i corsi"
          before={courses.crossProgramme.before ? "Sì" : "No"}
          after={courses.crossProgramme.after ? "Sì" : "No"}
        />
      )}
      {courses?.courses && (
        <SetChange
          label="Corsi di studio"
          added={names(courses.courses.added)}
          removed={names(courses.courses.removed)}
        />
      )}
      {courses?.campuses && (
        <SetChange label="Sedi" added={courses.campuses.added} removed={courses.campuses.removed} />
      )}
      <details className="rounded-lg border border-(--pn-line) px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Confronta le schede complete</summary>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">Scheda pubblicata</h4>
            <ProfilePreview profile={published} catalogue={catalogue} />
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">Scheda proposta</h4>
            <ProfilePreview profile={proposed} catalogue={catalogue} />
          </div>
        </div>
      </details>
    </div>
  )
}
