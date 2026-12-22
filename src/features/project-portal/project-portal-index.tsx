import { getRouteApi, Link, useRouteContext } from "@tanstack/react-router"
import { ArrowRight, ClipboardList, FolderOpen, Pencil, Plus, Rocket, Search } from "lucide-react"
import { useCallback, useRef, useState } from "react"

import { buttonMotion, EmptyState, KeyValueList, sensitive, Sensitive } from "@/components/primitives"
import { PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { PortalTabs } from "../association-portal/portal-ui"
import type { ProjectTab } from "./project-home"
import { type LoadedProjectHome, ProjectTodoPanel } from "./project-home-ui"
import {
  formatDate,
  muted,
  panelClass,
  ProjectMark,
  RequestStatusBadge,
  requestTitle,
  verificationItems,
  WithdrawRequestButton,
} from "./project-portal-ui"
import type { ProjectDirectory, ProjectMine } from "./project-portal.contract"

const indexRoute = getRouteApi("/dashboard/projects/")
const outlineLink = cn(buttonVariants({ variant: "outline" }), buttonMotion)
const manageLink = cn(outlineLink, "border-(--pn-hover-line) bg-(--pn-accent-soft) text-(--pn-accent)")
const projectIcon = "size-10 shrink-0 rounded-lg bg-(--pn-accent-soft) p-2.5 text-(--pn-accent)"
const newProjectLink = cn(buttonVariants(), buttonMotion)

/** What a request waiting for the IT Lead is waiting for, in the requester's words. */
function waitingText(request: ProjectMine["requests"][number]) {
  if (request.kind === "change")
    return "L’IT Lead sta valutando la proposta. Fino all’approvazione il sito mostra la versione pubblicata."
  const writes = request.verification?.method === "message"
  if (request.kind === "creation")
    return writes
      ? "L’IT Lead valuta la proposta quando riceve il tuo messaggio: se non l’hai ancora mandato, usa il link qui sopra."
      : "L’IT Lead sta valutando la proposta. Il progetto andrà online appena sarà approvata, e lo gestirai dal portale."
  return writes
    ? "L’IT Lead verifica la richiesta quando riceve il tuo messaggio: se non l’hai ancora mandato, usa il link qui sopra."
    : "L’IT Lead sta verificando la richiesta. Potrai gestire il progetto appena sarà approvata."
}

export type ProjectPortalView = "mine" | "requests" | "all"

/** Where a directory card says the viewer stands with the project. */
function standing(project: ProjectDirectory[number]) {
  if (project.mine) return "Gestisci questo progetto"
  if (project.openClaim) return "Hai chiesto di gestirlo"
  return project.hasOwners ? "Ha già degli owner" : "Nessuno lo gestisce ancora"
}

/**
 * `/dashboard/projects`: «Da fare» across the viewer's projects and requests, then their projects, their requests and
 * every published project. Never the category.
 */
export function ProjectPortalIndex({
  directory,
  mine,
  home,
}: {
  directory: ProjectDirectory
  mine: ProjectMine
  home: LoadedProjectHome
}) {
  const { view: selected } = indexRoute.useSearch()
  const accountEmail = useRouteContext({ from: "/dashboard" }).user.email ?? ""
  const navigate = indexRoute.useNavigate()
  const openRequests = mine.requests.filter((request) => request.status === "submitted" || request.status === "draft")
  const view: ProjectPortalView = selected ?? (mine.projects.length || openRequests.length ? "mine" : "all")
  const [query, setQuery] = useState("")
  const focusSearch = useRef(false)
  const attachSearch = useCallback((input: HTMLInputElement | null) => {
    if (input && focusSearch.current) {
      focusSearch.current = false
      if (window.matchMedia("(pointer: fine)").matches) input.focus()
    }
  }, [])
  const needle = query.trim().toLocaleLowerCase("it")
  const results = directory.filter((project) => project.title.toLocaleLowerCase("it").includes(needle))
  function searchAll() {
    focusSearch.current = true
    setQuery("")
    void navigate({ search: { view: "all" } })
  }
  const projectLink = (id: number, tab?: ProjectTab) => (
    <Link
      className={manageLink}
      to="/dashboard/projects/$projectId"
      params={{ projectId: String(id) }}
      search={{ tab }}
    >
      Apri progetto
      <ArrowRight data-icon="inline-end" aria-hidden />
    </Link>
  )
  return (
    <>
      <PageBar
        title={view === "all" ? "Tutti i progetti" : view === "requests" ? "Le mie richieste" : "I miei progetti"}
        description={
          view === "all"
            ? "I progetti pubblicati sul sito di PoliNetwork. Apri il tuo per chiedere di gestirlo, o proponine uno nuovo."
            : view === "requests"
              ? "Segui le richieste che hai inviato all’IT Lead."
              : "I progetti della community che gestisci dal portale."
        }
        right={
          <Link className={newProjectLink} to="/dashboard/projects/new">
            <Plus data-icon="inline-start" aria-hidden />
            Proponi un nuovo progetto
          </Link>
        }
        left={
          <div className="flex w-full min-w-0 flex-col gap-4">
            <PortalTabs
              label="Viste progetti"
              current={view}
              tabs={[
                { id: "mine", label: "I miei progetti", icon: FolderOpen, count: mine.projects.length },
                { id: "requests", label: "Le mie richieste", icon: ClipboardList, count: openRequests.length },
                { id: "all", label: "Tutti i progetti", icon: Search },
              ]}
              renderLink={(id, props) => (
                <Link to="/dashboard/projects" search={{ view: id }} onClick={() => setQuery("")} {...props} />
              )}
            />
            {view === "all" && (
              <Toolbar
                search={{
                  value: query,
                  onChange: setQuery,
                  inputRef: attachSearch,
                  className: "max-w-none",
                  placeholder: "Cerca per titolo…",
                }}
              />
            )}
          </div>
        }
      />
      <PageContent width="wide">
        <ProjectTodoPanel home={home} className="mb-6" />
        {view === "mine" &&
          (mine.projects.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {mine.projects.map((project) => (
                <article key={project.id} className={panelClass}>
                  <div className="flex items-start gap-3">
                    <ProjectMark title={project.title} logo={project.logo} />
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-semibold break-words">{project.title}</h3>
                      <p className={muted}>Lo gestisci dal {formatDate(project.since)}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                    {projectLink(project.id)}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <section className={panelClass}>
              <div className="flex flex-col items-start gap-4 sm:flex-row">
                <Rocket className={projectIcon} aria-hidden />
                <div className="max-w-xl space-y-3">
                  <div className="space-y-1">
                    <h2 className="text-[17px] font-semibold">Gestisci il tuo progetto</h2>
                    <p className={muted}>
                      {openRequests.length
                        ? "Il progetto comparirà qui quando l’IT Lead avrà approvato la tua richiesta."
                        : "Cercalo tra i progetti pubblicati e chiedi di gestirlo, oppure proponi un progetto che non c’è ancora: l’IT Lead verifica la richiesta."}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button className={buttonMotion} size="lg" onClick={searchAll}>
                      Cerca tra i progetti
                      <ArrowRight data-icon="inline-end" aria-hidden />
                    </Button>
                    <Link className={cn(outlineLink, "h-10")} to="/dashboard/projects/new">
                      <Plus data-icon="inline-start" aria-hidden />
                      Proponi un nuovo progetto
                    </Link>
                  </div>
                </div>
              </div>
            </section>
          ))}
        {view === "requests" &&
          (mine.requests.length ? (
            <div className="space-y-4">
              {mine.requests.map((request) => {
                const title =
                  request.kind === "creation"
                    ? (request.proposedTitle ?? "Nuovo progetto")
                    : (request.projectTitle ?? "Progetto eliminato")
                const draft = request.status === "draft"
                const open = draft || request.status === "submitted"
                return (
                  <article key={request.id} className={panelClass}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-semibold break-words">{requestTitle(request)}</h2>
                      <RequestStatusBadge status={request.status} className="sm:w-32" />
                    </div>
                    <KeyValueList
                      items={[
                        request.submittedAt
                          ? { key: "Inviata", value: formatDate(request.submittedAt) }
                          : { key: "Salvata", value: formatDate(request.updatedAt) },
                        ...(request.decidedAt ? [{ key: "Decisa", value: formatDate(request.decidedAt) }] : []),
                        ...verificationItems(
                          request.verification,
                          title,
                          request.status === "submitted" ? accountEmail : null,
                          request.kind
                        ),
                      ]}
                    />
                    {request.message && (
                      <div className="space-y-1.5">
                        <p className="text-[13px] font-medium text-(--pn-fg-muted)">
                          {request.kind === "claim" ? "Motivazione" : "Messaggio per l’IT Lead"}
                        </p>
                        <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                          <Sensitive>{request.message}</Sensitive>
                        </p>
                      </div>
                    )}
                    {request.decisionReason && (
                      <div className="space-y-1.5">
                        <p className="text-[13px] font-medium text-(--pn-fg-muted)">
                          {request.status === "closed" ? "Perché è stata chiusa" : "Motivo del rifiuto"}
                        </p>
                        <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                          <Sensitive>{request.decisionReason}</Sensitive>
                        </p>
                      </div>
                    )}
                    {request.status === "submitted" && <p className={muted}>{waitingText(request)}</p>}
                    {draft && request.kind === "creation" && (
                      <p className={muted}>Bozza non ancora inviata: l’IT Lead non la vede.</p>
                    )}
                    {(request.projectId !== null || open) && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                        {draft && request.kind === "creation" && (
                          <Link className={manageLink} to="/dashboard/projects/new" search={{ request: request.id }}>
                            <Pencil data-icon="inline-start" aria-hidden />
                            Continua la bozza
                          </Link>
                        )}
                        {/* An open change is read, sent and withdrawn from its project's Richieste, where its owners share it. */}
                        {request.projectId !== null &&
                          projectLink(request.projectId, open && request.kind === "change" ? "requests" : undefined)}
                        {open && request.kind !== "change" && (
                          <WithdrawRequestButton request={request} projectTitle={title} />
                        )}
                      </div>
                    )}
                  </article>
                )
              })}
            </div>
          ) : (
            <EmptyState
              icon={ClipboardList}
              title="Nessuna richiesta"
              text="Le richieste per gestire un progetto e le proposte di nuovi progetti o di modifiche compariranno qui."
              action={
                <Button variant="outline" className={buttonMotion} onClick={searchAll}>
                  Cerca tra i progetti
                </Button>
              }
            />
          ))}
        {view === "all" &&
          (results.length ? (
            <div className="grid gap-4 lg:grid-cols-2">
              {results.map((project) => (
                <article key={project.id} className={panelClass}>
                  <div className="flex items-start gap-3">
                    <ProjectMark title={project.title} logo={project.logo} />
                    <div className="min-w-0 space-y-1">
                      <h3 className="font-semibold break-words">{project.title}</h3>
                      <p className={muted}>{standing(project)}</p>
                    </div>
                  </div>
                  {project.descriptionIt && <p className="line-clamp-2 text-sm">{project.descriptionIt}</p>}
                  <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                    {projectLink(project.id)}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Search}
              title={needle ? "Nessun progetto corrispondente" : "Nessun progetto pubblicato"}
              text={
                needle
                  ? sensitive`Nessun risultato per «${query.trim()}».`
                  : "I progetti pubblicati sul sito di PoliNetwork compariranno qui."
              }
            />
          ))}
      </PageContent>
    </>
  )
}
