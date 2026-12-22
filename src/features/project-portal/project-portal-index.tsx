import { getRouteApi, Link, useRouteContext } from "@tanstack/react-router"
import { ArrowRight, ClipboardList, FolderOpen, Rocket, Search } from "lucide-react"
import { useCallback, useRef, useState } from "react"

import { buttonMotion, EmptyState, KeyValueList } from "@/components/primitives"
import { PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { PortalTabs } from "../association-portal/portal-ui"
import {
  formatDate,
  muted,
  panelClass,
  ProjectMark,
  requestKindLabel,
  RequestStatusBadge,
  verificationItems,
  WithdrawRequestButton,
} from "./project-portal-ui"
import type { ProjectDirectory, ProjectMine } from "./project-portal.contract"

const indexRoute = getRouteApi("/dashboard/projects/")
const outlineLink = cn(buttonVariants({ variant: "outline" }), buttonMotion)
const manageLink = cn(outlineLink, "border-(--pn-hover-line) bg-(--pn-accent-soft) text-(--pn-accent)")
const projectIcon = "size-10 shrink-0 rounded-lg bg-(--pn-accent-soft) p-2.5 text-(--pn-accent)"

export type ProjectPortalView = "mine" | "requests" | "all"

/** Where a directory card says the viewer stands with the project. */
function standing(project: ProjectDirectory[number]) {
  if (project.mine) return "Gestisci questo progetto"
  if (project.openClaim) return "Hai chiesto di gestirlo"
  return project.hasOwners ? "Ha già degli owner" : "Nessuno lo gestisce ancora"
}

/** `/dashboard/projects`: the viewer's projects, their requests and every published project. Never the category. */
export function ProjectPortalIndex({ directory, mine }: { directory: ProjectDirectory; mine: ProjectMine }) {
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
  const projectLink = (id: number, label = "Apri progetto") => (
    <Link className={manageLink} to="/dashboard/projects/$projectId" params={{ projectId: String(id) }}>
      {label}
      <ArrowRight data-icon="inline-end" aria-hidden />
    </Link>
  )
  return (
    <>
      <PageBar
        title={view === "all" ? "Tutti i progetti" : view === "requests" ? "Le mie richieste" : "I miei progetti"}
        description={
          view === "all"
            ? "I progetti pubblicati sul sito di PoliNetwork. Apri il tuo per chiedere di gestirlo."
            : view === "requests"
              ? "Segui le richieste che hai inviato all’IT Lead."
              : "I progetti della community che gestisci dal portale."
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
                        : "Cercalo tra i progetti pubblicati e chiedi di gestirlo: l’IT Lead verifica la richiesta."}
                    </p>
                  </div>
                  <Button className={buttonMotion} size="lg" onClick={searchAll}>
                    Cerca tra i progetti
                    <ArrowRight data-icon="inline-end" aria-hidden />
                  </Button>
                </div>
              </div>
            </section>
          ))}
        {view === "requests" &&
          (mine.requests.length ? (
            <div className="space-y-4">
              {mine.requests.map((request) => {
                const title = request.projectTitle ?? "Progetto eliminato"
                return (
                  <article key={request.id} className={panelClass}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-semibold break-words">
                        {requestKindLabel[request.kind]} · {title}
                      </h2>
                      <RequestStatusBadge status={request.status} className="sm:w-32" />
                    </div>
                    <KeyValueList
                      items={[
                        { key: "Inviata", value: formatDate(request.submittedAt ?? request.createdAt) },
                        ...(request.decidedAt ? [{ key: "Decisa", value: formatDate(request.decidedAt) }] : []),
                        ...verificationItems(
                          request.verification,
                          title,
                          request.status === "submitted" ? accountEmail : null
                        ),
                      ]}
                    />
                    {request.message && (
                      <div className="space-y-1.5">
                        <p className="text-[13px] font-medium text-(--pn-fg-muted)">Motivazione</p>
                        <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">{request.message}</p>
                      </div>
                    )}
                    {request.decisionReason && (
                      <div className="space-y-1.5">
                        <p className="text-[13px] font-medium text-(--pn-fg-muted)">
                          {request.status === "closed" ? "Perché è stata chiusa" : "Motivo del rifiuto"}
                        </p>
                        <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                          {request.decisionReason}
                        </p>
                      </div>
                    )}
                    {request.status === "submitted" && (
                      <p className={muted}>
                        {request.verification?.method === "message"
                          ? "L’IT Lead verifica la richiesta quando riceve il tuo messaggio: se non l’hai ancora mandato, usa il link qui sopra."
                          : "L’IT Lead sta verificando la richiesta. Potrai gestire il progetto appena sarà approvata."}
                      </p>
                    )}
                    {(request.projectId !== null || (request.kind === "claim" && request.status === "submitted")) && (
                      <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                        {request.projectId !== null && projectLink(request.projectId)}
                        {request.kind === "claim" && request.status === "submitted" && (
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
              text="Le richieste per gestire un progetto compariranno qui."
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
                  ? `Nessun risultato per «${query.trim()}».`
                  : "I progetti pubblicati sul sito di PoliNetwork compariranno qui."
              }
            />
          ))}
      </PageContent>
    </>
  )
}
