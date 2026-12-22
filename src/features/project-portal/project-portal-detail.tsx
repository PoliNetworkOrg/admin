import { useRouteContext } from "@tanstack/react-router"
import { ExternalLink, Globe, Link2, UserPlus } from "lucide-react"
import { useState } from "react"
import type { z } from "zod"

import {
  buttonMotion,
  KeyValueList,
  RecordHeader,
  SectionCard,
  SectionEmpty,
  StatusBadge,
} from "@/components/primitives"
import { PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { projectWebsiteUrl } from "../projects/projects.validation"
import { ClaimDialog } from "./project-claim-dialog"
import { ManagedOwnersCard, OwnersCard } from "./project-owners-card"
import {
  formatDate,
  muted,
  ProjectMark,
  RequestStatusBadge,
  resourceKindLabel,
  verificationItems,
  WithdrawRequestButton,
} from "./project-portal-ui"
import type {
  MyProjectRequest,
  ProjectDetail,
  ProjectSupportContacts,
  reviewOwnerSchema,
} from "./project-portal.contract"

const linkClass =
  "inline-flex max-w-full items-center gap-1 text-(--pn-accent) hover:text-(--pn-accent-hover) hover:underline"

/**
 * `/dashboard/projects/$projectId`: a project as the website publishes it, read-only. Its owners see the others and can
 * leave; anyone else can ask to manage it. The IT Lead manages the owners from here.
 */
export function ProjectPortalDetail({
  project,
  request,
  contacts,
  owners,
}: {
  project: ProjectDetail
  /** The viewer's claim waiting for the IT Lead, if any. */
  request: MyProjectRequest | null
  contacts: ProjectSupportContacts
  /** The IT Lead's list, with addresses: undefined for everyone else, null when it could not be read. */
  owners: z.infer<typeof reviewOwnerSchema>[] | null | undefined
}) {
  const { user } = useRouteContext({ from: "/dashboard" })
  const canReview = useCan("projects:review")
  const [claiming, setClaiming] = useState(false)
  const canClaim = !project.mine && !project.openClaim
  return (
    <>
      <PageBar
        width="record"
        back={{ label: "Progetti", link: { to: "/dashboard/projects" } }}
        context={project.title}
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={project.title}
            avatar={<ProjectMark title={project.title} logo={project.logo} className="size-14 rounded-(--pn-r-4)" />}
            badge={
              project.mine ? (
                <StatusBadge tone="success">Lo gestisci</StatusBadge>
              ) : project.openClaim ? (
                <StatusBadge tone="brand">Richiesta in attesa</StatusBadge>
              ) : undefined
            }
            meta={
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <a href={projectWebsiteUrl(project.slug)} target="_blank" rel="noreferrer" className={linkClass}>
                  <Globe aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">polinetwork.org/progetti/{project.slug}</span>
                  <ExternalLink aria-hidden className="size-3 shrink-0" />
                </a>
                {project.link && (
                  <a href={project.link} target="_blank" rel="noreferrer" className={linkClass}>
                    <span className="truncate">{project.link.replace(/^https?:\/\//, "")}</span>
                    <ExternalLink aria-hidden className="size-3 shrink-0" />
                  </a>
                )}
                {!project.mine && !project.owners && (
                  <span>{project.hasOwners ? "Ha già degli owner" : "Nessuno lo gestisce ancora"}</span>
                )}
              </div>
            }
            actions={
              canClaim ? (
                <Button className={buttonMotion} onClick={() => setClaiming(true)}>
                  <UserPlus data-icon="inline-start" aria-hidden />
                  Gestisci questo progetto
                </Button>
              ) : undefined
            }
          />

          {request && (
            <SectionCard
              title="La tua richiesta"
              action={<RequestStatusBadge status={request.status} />}
              footer={
                request.status === "submitted" ? (
                  <div className="flex justify-end">
                    <WithdrawRequestButton request={request} projectTitle={project.title} />
                  </div>
                ) : undefined
              }
            >
              <div className="space-y-4">
                <KeyValueList
                  items={[
                    { key: "Inviata", value: formatDate(request.submittedAt ?? request.createdAt) },
                    ...verificationItems(
                      request.verification,
                      project.title,
                      request.status === "submitted" ? (user.email ?? "") : null
                    ),
                  ]}
                />
                <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">{request.message}</p>
                {/* Only while it waits: a request decided since the page read the project shows its status alone. */}
                {request.status === "submitted" && (
                  <p className={muted}>
                    {request.verification?.method === "message"
                      ? "L’IT Lead verifica la richiesta quando riceve il tuo messaggio: se non l’hai ancora mandato, usa il link qui sopra."
                      : "L’IT Lead sta verificando la richiesta. Potrai gestire il progetto appena sarà approvata."}
                  </p>
                )}
              </div>
            </SectionCard>
          )}

          <SectionCard title="Descrizione">
            <div className="space-y-4">
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-(--pn-fg-muted)">Italiano</p>
                <p className="text-sm whitespace-pre-wrap">{project.descriptionIt || "—"}</p>
              </div>
              <div className="space-y-1.5">
                <p className="text-[13px] font-medium text-(--pn-fg-muted)">Inglese</p>
                <p className="text-sm whitespace-pre-wrap" lang="en">
                  {project.descriptionEn || "—"}
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard title="Link e download" count={project.resources.length} padding="flush">
            {project.resources.length ? (
              <ul aria-label={`Link di ${project.title}`}>
                {project.resources.map((resource) => (
                  <li
                    key={resource.id}
                    className="flex min-h-14 items-center gap-3 border-b border-(--pn-line) px-4 py-2 last:border-b-0"
                  >
                    <Link2 aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        {resourceKindLabel[resource.kind]}
                        {resource.labelIt && ` · ${resource.labelIt}`}
                      </p>
                      <a href={resource.url} target="_blank" rel="noreferrer" className={`${linkClass} text-xs`}>
                        <span className="truncate">{resource.url}</span>
                      </a>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <SectionEmpty
                title="Nessun link"
                hint={project.link ? "Il sito mostra il link principale del progetto." : undefined}
              />
            )}
          </SectionCard>

          {canReview && owners !== undefined ? (
            <ManagedOwnersCard project={project} owners={owners} viewerSub={user.sub} mine={project.mine} />
          ) : (
            project.mine &&
            project.owners && <OwnersCard project={project} owners={project.owners} viewerSub={user.sub} />
          )}
        </div>
      </PageContent>
      {claiming && (
        <ClaimDialog
          project={project}
          accountEmail={user.email ?? ""}
          contacts={contacts}
          onClose={() => setClaiming(false)}
        />
      )}
    </>
  )
}
