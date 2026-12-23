import { getRouteApi, Link, useRouteContext, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ClipboardList, ExternalLink, Globe, House, Link2, Pencil, Send, UserPlus, UsersRound } from "lucide-react"
import { useState } from "react"
import type { z } from "zod"

import {
  buttonMotion,
  ConfirmDialog,
  InlineAlert,
  KeyValueList,
  RecordHeader,
  SectionCard,
  SectionEmpty,
  Sensitive,
  StatusBadge,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, useCan } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { type PortalTab, PortalTabs } from "../association-portal/portal-ui"
import { projectWebsiteUrl } from "../projects/projects.validation"
import { ClaimDialog } from "./project-claim-dialog"
import { ProjectComparison } from "./project-comparison"
import { contentOf, editorValues, publishedContent } from "./project-content"
import { openChangeState, type ProjectTab } from "./project-home"
import { type LoadedProjectHome, ProjectHomeTab } from "./project-home-ui"
import { ManagedOwnersCard, OwnersCard } from "./project-owners-card"
import { isStaleError } from "./project-portal-errors"
import {
  formatDate,
  muted,
  ProjectMark,
  RequestStatusBadge,
  resourceKindLabel,
  StaleNotice,
  verificationItems,
  WithdrawRequestButton,
} from "./project-portal-ui"
import type {
  MyProjectRequest,
  ProjectDetail,
  ProjectInvite,
  ProjectRequestDetail,
  ProjectSupportContacts,
  reviewOwnerSchema,
} from "./project-portal.contract"
import { submitProjectRequest } from "./project-portal.functions"

const detailRoute = getRouteApi("/dashboard/projects/$projectId/")
const linkClass =
  "inline-flex max-w-full items-center gap-1 text-(--pn-accent) hover:text-(--pn-accent-hover) hover:underline"

/**
 * `/dashboard/projects/$projectId`: a project as the website publishes it, read-only. Its owners and the IT Lead open
 * it on its Home, with the tabs Scheda, Owner and, for owners, Richieste (its open proposal); anyone else reads the
 * Scheda and can ask to manage it. The IT Lead manages the owners from here.
 */
export function ProjectPortalDetail({
  project,
  request,
  change,
  contacts,
  owners,
  home,
  invites,
}: {
  project: ProjectDetail
  /** The viewer's claim waiting for the IT Lead, if any. */
  request: MyProjectRequest | null
  /** For owners: the project's open proposal, null when there is none or it could not be read. */
  change: ProjectRequestDetail | null
  contacts: ProjectSupportContacts
  /** The IT Lead's list, with addresses: undefined for everyone else, null when it could not be read. */
  owners: z.infer<typeof reviewOwnerSchema>[] | null | undefined
  /** For owners: their Home, whose items about this project its Home lists. Null for everyone else. */
  home: LoadedProjectHome | null
  /** For owners and the IT Lead: the open invitations. Undefined for everyone else, null when they could not be read. */
  invites: ProjectInvite[] | null | undefined
}) {
  const { user } = useRouteContext({ from: "/dashboard" })
  const canReview = useCan("projects:review")
  const { tab: selected } = detailRoute.useSearch()
  const [claiming, setClaiming] = useState(false)
  const canClaim = !project.mine && !project.openClaim
  const managed = canReview && owners !== undefined
  // Owners and the IT Lead read the project by tabs, opening on its Home; anyone else only its Scheda.
  const tabs: PortalTab<ProjectTab>[] = [
    { id: "home", label: "Home", icon: House },
    { id: "profile", label: "Scheda", icon: Globe },
    { id: "owners", label: "Owner", icon: UsersRound },
    ...(project.mine ? [{ id: "requests" as const, label: "Richieste", icon: ClipboardList }] : []),
  ]
  const tabbed = project.mine || managed
  const tab: ProjectTab = !tabbed ? "profile" : (tabs.find((candidate) => candidate.id === selected)?.id ?? "home")
  const changeState = openChangeState(project, home, change)
  const ownersCard = managed ? (
    <ManagedOwnersCard
      project={project}
      owners={owners}
      invites={invites ?? null}
      viewerSub={user.sub}
      mine={project.mine}
    />
  ) : (
    project.mine &&
    project.owners && (
      <OwnersCard project={project} owners={project.owners} invites={invites ?? null} viewerSub={user.sub} />
    )
  )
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
              ) : project.mine && !project.openChange ? (
                <Link
                  className={cn(buttonVariants(), buttonMotion)}
                  to="/dashboard/projects/$projectId/edit"
                  params={{ projectId: String(project.id) }}
                >
                  <Pencil data-icon="inline-start" aria-hidden />
                  Modifica
                </Link>
              ) : undefined
            }
          />

          {tabbed && (
            <PortalTabs
              label="Sezioni del progetto"
              current={tab}
              tabs={tabs}
              renderLink={(id, props) => (
                <Link
                  to="/dashboard/projects/$projectId"
                  params={{ projectId: String(project.id) }}
                  search={{ tab: id }}
                  {...props}
                />
              )}
            />
          )}

          {tab === "home" && (
            <ProjectHomeTab project={project} home={project.mine ? home : null} changeState={changeState} />
          )}

          {tab === "requests" &&
            (project.openChange ? (
              <ProposalCard project={project} change={change} />
            ) : (
              <SectionCard title="Proposta di modifica">
                <SectionEmpty
                  title="Nessuna proposta in corso"
                  hint="Con «Modifica» prepari una nuova versione della scheda: il sito cambia solo quando l’IT Lead la approva."
                />
              </SectionCard>
            ))}

          {(tab === "home" || tab === "profile") && request && (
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
                <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                  <Sensitive>{request.message}</Sensitive>
                </p>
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

          {tab === "profile" && (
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
          )}

          {tab === "profile" && (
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
          )}

          {tab === "owners" && ownersCard}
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

/**
 * The project's open proposal, which its owners share: what it changes against the website, the IT Lead's reason when
 * it came back rejected, and «Modifica», «Invia per la revisione», «Ritira».
 */
function ProposalCard({ project, change }: { project: ProjectDetail; change: ProjectRequestDetail | null }) {
  const router = useRouter()
  const submit = useServerFn(submitProjectRequest)
  const [sending, setSending] = useState(false)
  const [stale, setStale] = useState(false)
  /** What the editor would ask to fix before sending, as sentences. */
  const [incomplete, setIncomplete] = useState<string[]>([])
  const reload = () => router.invalidate({ sync: true })
  if (!change?.content)
    return (
      <SectionCard title="Proposta di modifica">
        <InlineAlert tone="warning">Non è stato possibile leggere la proposta. Ricarica la pagina.</InlineAlert>
      </SectionCard>
    )
  const draft = change.status === "draft"
  const { content } = change
  /** The same checks as the editor's own «Invia per la revisione»: a draft may be saved without a description. */
  function send() {
    const { errors } = contentOf(editorValues(content), { creation: false, complete: true })
    setIncomplete(Object.values(errors ?? {}))
    if (!errors) setSending(true)
  }
  return (
    <SectionCard
      title="Proposta di modifica"
      action={<RequestStatusBadge status={change.status} />}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <WithdrawRequestButton request={change} projectTitle={project.title} variant={draft ? "ghost" : "outline"} />
          {draft && (
            <>
              <Link
                className={cn(buttonVariants({ variant: "outline" }), buttonMotion)}
                to="/dashboard/projects/$projectId/edit"
                params={{ projectId: String(project.id) }}
              >
                <Pencil data-icon="inline-start" aria-hidden />
                Modifica
              </Link>
              <Button className={buttonMotion} onClick={send}>
                <Send data-icon="inline-start" aria-hidden />
                Invia per la revisione
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {stale && (
          <StaleNotice
            onReload={async () => {
              await reload()
              setStale(false)
            }}
          />
        )}
        {draft && change.decisionReason && (
          <InlineAlert tone="warning">
            <p className="font-medium">L’IT Lead ha rifiutato la proposta</p>
            <p className="whitespace-pre-wrap">{change.decisionReason}</p>
            <p>Correggila e inviala di nuovo, oppure scartala.</p>
          </InlineAlert>
        )}
        <p className={muted}>
          {draft
            ? `Bozza salvata il ${formatDate(change.updatedAt)}: gli owner la vedono e la modificano insieme. Il sito cambia solo quando l’IT Lead la approva.`
            : `Inviata il ${formatDate(change.submittedAt ?? change.updatedAt)}: l’IT Lead la sta valutando. Fino ad allora il sito mostra la versione pubblicata; ritirala per modificarla.`}
        </p>
        {draft && incomplete.length > 0 && (
          <InlineAlert tone="danger">
            <p className="font-medium">Completa la proposta con «Modifica» prima di inviarla</p>
            {incomplete.map((problem) => (
              <p key={problem}>{problem}</p>
            ))}
          </InlineAlert>
        )}
        <ProjectComparison before={publishedContent(project)} after={change.content} heading="Cosa cambia" />
      </div>
      <ConfirmDialog
        open={sending}
        onOpenChange={setSending}
        tone="primary"
        title="Inviare la proposta?"
        description="L’IT Lead confronta le modifiche con la versione online e decide. Finché non decide puoi ritirarla."
        confirmLabel="Invia per la revisione"
        cancelLabel="Annulla"
        onConfirm={async () => {
          try {
            await submit({ data: { id: change.id, revision: change.revision } })
          } catch (error) {
            if (!isStaleError(error)) throw error
            console.error(error)
            setStale(true)
            return
          }
          try {
            await reload()
            appToast.success("Proposta inviata all’IT Lead.")
          } catch (error) {
            console.error(error)
            appToast.warning("Proposta inviata. Non è stato possibile aggiornare la pagina: ricaricala.")
          }
        }}
      />
    </SectionCard>
  )
}
