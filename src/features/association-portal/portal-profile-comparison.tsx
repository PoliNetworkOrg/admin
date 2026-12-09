import { diffWordsWithSpace } from "diff"
import type { ReactNode } from "react"

import { StatusBadge } from "@/components/primitives"

import { compareProfiles } from "./portal-profile-changes"
import { platformLabel, ProfilePreview } from "./portal-ui"
import type { Profile } from "./portal.contract"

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

function TextChange({ field, before, after }: ReturnType<typeof compareProfiles>["fields"][number]) {
  const language = field === "descriptionEn" ? "en" : field === "descriptionIt" ? "it" : undefined
  const parts = language && before && after ? diffWordsWithSpace(before, after, { maxEditLength: 300 }) : undefined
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

export function ProfileComparison({ published, proposed }: { published: Profile; proposed: Profile }) {
  const { fields, links } = compareProfiles(published, proposed)
  return (
    <div className="space-y-3">
      <header className="space-y-1">
        <h3 className="font-semibold">Modifiche proposte</h3>
        <p className="text-sm text-(--pn-fg-muted)">
          {fields.length || links
            ? "Differenze rispetto alla scheda attualmente pubblicata sul sito."
            : "La proposta coincide con la scheda attualmente pubblicata sul sito."}
        </p>
      </header>
      {fields.map((change) => (
        <div key={change.field} className="overflow-hidden rounded-lg border border-(--pn-line)">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
            <h4 className="text-sm font-semibold">{change.label}</h4>
            {change.before ? (
              change.after ? (
                <StatusBadge tone="brand">Modifica</StatusBadge>
              ) : (
                <StatusBadge tone="danger">Rimozione</StatusBadge>
              )
            ) : (
              <StatusBadge tone="success">Aggiunta</StatusBadge>
            )}
          </div>
          <TextChange {...change} />
        </div>
      ))}
      {links && (
        <div className="overflow-hidden rounded-lg border border-(--pn-line)">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--pn-line) bg-(--pn-muted) px-4 py-2.5">
            <h4 className="text-sm font-semibold">Sito e social</h4>
            {links.reordered ? (
              <StatusBadge tone="brand">Ordine modificato</StatusBadge>
            ) : (
              <div className="flex flex-wrap gap-2">
                {!!links.before.length && <StatusBadge tone="danger">{links.before.length} da rimuovere</StatusBadge>}
                {!!links.after.length && <StatusBadge tone="success">{links.after.length} da aggiungere</StatusBadge>}
              </div>
            )}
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
