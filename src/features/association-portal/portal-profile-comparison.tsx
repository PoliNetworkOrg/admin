import { diffWordsWithSpace } from "diff"
import type { ReactNode } from "react"

import { Sensitive } from "@/components/primitives"

import { useCourseCatalogue } from "./portal-course-fields"
import { courseName, courseOptionLabel } from "./portal-courses"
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

const CROSS_PROGRAMME_ENTRY: SetEntry = { key: "cross-programme", name: "Trasversale a tutti i corsi" }

const campusEntry = (campus: string): SetEntry => ({ key: campus, name: campus })

/** A course by its code, with what tells it apart from another of the same name ("Triennale · Milano Leonardo"). */
function courseEntry(catalogue: CourseCatalogue | null, code: number): SetEntry {
  const course = catalogue?.courses.find((candidate) => candidate.code === code)
  return { key: `course-${code}`, name: course ? courseOptionLabel(course) : courseName(catalogue, code) }
}

/** Names added and removed, side by side, under the set's name: for courses and campuses, which have no order. */
type SetEntry = { key: string; name: string }

function SetChange({ label, added, removed }: { label: string; added: SetEntry[]; removed: SetEntry[] }) {
  const list = (entries: SetEntry[], before = false) =>
    entries.length ? (
      <ul className="space-y-1 text-sm">
        {entries.map(({ key, name }) => (
          <li key={key} className="wrap-anywhere">
            <Mark before={before}>{name}</Mark>
          </li>
        ))}
      </ul>
    ) : (
      <span className="text-sm text-(--pn-fg-muted)">Nessuno</span>
    )
  return (
    <div className="overflow-hidden rounded-lg border border-(--pn-line)">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
        <h4 className="text-sm font-semibold">{label}</h4>
        <div className="flex flex-wrap gap-2">
          {!!removed.length && (
            <PortalBadge tone="danger">
              <Sensitive>{removed.length}</Sensitive> da rimuovere
            </PortalBadge>
          )}
          {!!added.length && (
            <PortalBadge tone="success">
              <Sensitive>{added.length}</Sensitive> da aggiungere
            </PortalBadge>
          )}
        </div>
      </div>
      <div className={sides}>
        <Side heading="Rimossi">{list(removed, true)}</Side>
        <Side heading="Aggiunti">{list(added)}</Side>
      </div>
    </div>
  )
}

export function ProfileComparison({ published, proposed }: { published: Profile; proposed: Profile }) {
  const catalogue = useCourseCatalogue()
  const { fields, links, courses, crossProgramme, campuses } = compareProfiles(published, proposed)
  // "Trasversale" reads as one more entry among the courses: added or removed with them.
  const courseChange = (courses || crossProgramme) && {
    added: [
      ...(crossProgramme?.after ? [CROSS_PROGRAMME_ENTRY] : []),
      ...(courses?.added ?? []).map((code) => courseEntry(catalogue, code)),
    ],
    removed: [
      ...(crossProgramme?.before ? [CROSS_PROGRAMME_ENTRY] : []),
      ...(courses?.removed ?? []).map((code) => courseEntry(catalogue, code)),
    ],
  }
  const changed = fields.length || links || courseChange || campuses
  return (
    <div className="space-y-3">
      <header className="space-y-1">
        <h3 className="font-semibold">Modifiche proposte</h3>
        <p className="text-sm text-(--pn-fg-muted)">
          {changed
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
      {courseChange && <SetChange label="Corsi di studio" {...courseChange} />}
      {campuses && (
        <SetChange label="Sedi" added={campuses.added.map(campusEntry)} removed={campuses.removed.map(campusEntry)} />
      )}
      <details className="rounded-lg border border-(--pn-line) px-4 py-3">
        <summary className="cursor-pointer text-sm font-medium">Confronta le schede complete</summary>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">Scheda pubblicata</h4>
            <ProfilePreview profile={published} />
          </div>
          <div>
            <h4 className="mb-3 text-sm font-medium text-(--pn-fg-muted)">Scheda proposta</h4>
            <ProfilePreview profile={proposed} />
          </div>
        </div>
      </details>
    </div>
  )
}
