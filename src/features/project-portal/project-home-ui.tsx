import { Link } from "@tanstack/react-router"
import { ArrowRight, CircleAlert, ClipboardList, Clock, ExternalLink, Globe, Pencil, UsersRound } from "lucide-react"
import type { ReactNode } from "react"

import { InlineAlert, SectionCard, SectionHeading, Sensitive, SensitiveDetails } from "@/components/primitives"
import { buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { PortalBadge } from "../association-portal/portal-ui"
import { projectWebsiteUrl } from "../projects/projects.validation"
import {
  changeStateLabel,
  hasProjectHome,
  type ProjectHomeDestination,
  projectCounters,
  projectHomeEntry,
} from "./project-home"
import { formatDate, ProjectMark } from "./project-portal-ui"
import type {
  ProjectChangeState,
  ProjectDetail,
  ProjectHome,
  ProjectHomeItem,
  ProjectHomeUrgency,
} from "./project-portal.contract"

/** `home` as the loaders hand it over: "error" when it could not be read, so no page says that nothing is pending. */
export type LoadedProjectHome = ProjectHome | "error"

const panel = "min-w-0 overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)"
const row =
  "group flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-(--pn-hover) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--pn-accent) sm:px-5"
const shortcut = cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0 text-(--pn-accent)")
const arrow = <ArrowRight className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
const LOAD_ERROR = "Impossibile caricare le novità dei tuoi progetti. Ricarica la pagina tra poco."

const urgencyIcon = {
  action: <CircleAlert className="size-4 shrink-0 text-(--pn-warning-fg)" aria-hidden />,
  todo: <Pencil className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />,
  info: <Clock className="size-4 shrink-0 text-(--pn-fg-muted)" aria-hidden />,
} satisfies Record<ProjectHomeUrgency, ReactNode>
const changeTone = { draft: "neutral", submitted: "brand", rejected: "warning" } as const

/** A link to where a Home item leads, whichever page that is. */
function HomeLink({ to, className, children }: { to: ProjectHomeDestination; className: string; children: ReactNode }) {
  switch (to.to) {
    case "/dashboard/projects/$projectId":
      return (
        <Link to={to.to} params={to.params} search={to.search} className={className}>
          {children}
        </Link>
      )
    case "/dashboard/projects/new":
      return (
        <Link to={to.to} search={to.search} className={className}>
          {children}
        </Link>
      )
    case "/dashboard/projects":
      return (
        <Link to={to.to} search={to.search} className={className}>
          {children}
        </Link>
      )
  }
}

/** Items of the Home, most urgent first, each a sentence that opens where it is dealt with. */
function ItemRows({ items }: { items: ProjectHomeItem[] }) {
  return items.map((item) => {
    const entry = projectHomeEntry(item)
    return (
      <li key={`${item.kind}-${item.requestId ?? item.projectId ?? item.at}`}>
        <HomeLink to={entry.destination} className={row}>
          {urgencyIcon[item.urgency]}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-pretty wrap-anywhere">{entry.sentence}</span>
            <span className="block text-[13px] text-(--pn-fg-muted)">
              {entry.when} il {formatDate(item.at)}
            </span>
          </span>
          {arrow}
        </HomeLink>
      </li>
    )
  })
}

/** The IT Lead's requests waiting, each opening the queue filtered to its kind; none when nothing waits. */
function CounterRows({ counters }: { counters: NonNullable<ProjectHome["counters"]> }) {
  return projectCounters(counters)
    .filter(({ count }) => count > 0)
    .map(({ kind, count, label }) => (
      <li key={kind}>
        <Link to="/dashboard/projects/requests" search={{ kind, status: "submitted" }} className={row}>
          <ClipboardList className="size-4 shrink-0 text-(--pn-accent)" aria-hidden />
          <span className="min-w-0 flex-1 text-sm font-medium">
            <Sensitive>{count}</Sensitive> {count === 1 ? label[0] : label[1]} da decidere
          </span>
          {arrow}
        </Link>
      </li>
    ))
}
const waiting = (counters: ProjectHome["counters"]) =>
  !!counters && counters.claims + counters.creations + counters.changes > 0

function ChangeBadge({ state }: { state: ProjectChangeState | null }) {
  return state ? (
    <PortalBadge tone={changeTone[state]}>{changeStateLabel[state]}</PortalBadge>
  ) : (
    <PortalBadge tone="success">Online</PortalBadge>
  )
}

const ITEMS_ON_CARD = 3

/**
 * My area's «I tuoi progetti», apart from anything about associations: the items to act on first, the account's
 * projects with where their proposal stands, and for the IT Lead the requests waiting. Nothing for an account without
 * any; a failed load says so instead.
 */
export function MyProjectsCard({ home }: { home: LoadedProjectHome }) {
  if (home === "error")
    return (
      <SectionCard title="I tuoi progetti">
        <InlineAlert>{LOAD_ERROR}</InlineAlert>
      </SectionCard>
    )
  if (!hasProjectHome(home)) return null
  const more = home.items.length - ITEMS_ON_CARD
  return (
    <SectionCard
      title="I tuoi progetti"
      padding="flush"
      action={
        <Link to="/dashboard/projects" className={shortcut}>
          Apri Progetti
        </Link>
      }
    >
      <div className="divide-y divide-(--pn-line)">
        {home.items.length > 0 && (
          <ul aria-label="Da fare" className="divide-y divide-(--pn-line)">
            <ItemRows items={home.items.slice(0, ITEMS_ON_CARD)} />
            {more > 0 && (
              <li>
                <Link to="/dashboard/projects" className={row}>
                  <span className="min-w-0 flex-1 text-sm text-(--pn-accent)">
                    <SensitiveDetails>
                      {more === 1 ? "Un’altra cosa da fare" : `Altre ${more} cose da fare`}
                    </SensitiveDetails>{" "}
                    in Progetti
                  </span>
                  {arrow}
                </Link>
              </li>
            )}
          </ul>
        )}
        {home.projects.length > 0 && (
          <ul aria-label="Progetti che gestisci" className="divide-y divide-(--pn-line)">
            {home.projects.map((project) => (
              <li key={project.id}>
                <Link
                  to="/dashboard/projects/$projectId"
                  params={{ projectId: String(project.id) }}
                  search={{ tab: "home" }}
                  className={row}
                >
                  <ProjectMark title={project.title} logo={project.logo} className="size-8 rounded-md" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium wrap-anywhere">{project.title}</span>
                    <span className="block text-[13px] text-(--pn-fg-muted)">
                      Lo gestisci dal {formatDate(project.since)}
                    </span>
                    {/* Beside the title only where there is room. */}
                    <span className="mt-1 block min-[460px]:hidden">
                      <ChangeBadge state={project.change?.state ?? null} />
                    </span>
                  </span>
                  <span className="hidden min-[460px]:block">
                    <ChangeBadge state={project.change?.state ?? null} />
                  </span>
                  {arrow}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {home.counters && (
          <div>
            <p className="px-4 pt-3 pb-1 text-[13px] font-medium text-(--pn-fg-muted) sm:px-5">
              Richieste per l’IT Lead
            </p>
            {waiting(home.counters) ? (
              <ul className="divide-y divide-(--pn-line)">
                <CounterRows counters={home.counters} />
              </ul>
            ) : (
              <p className="px-4 pb-3 text-sm text-(--pn-fg-muted) sm:px-5">Nessuna richiesta da decidere.</p>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  )
}

/**
 * «Da fare» at the top of Progetti: every item across the account's projects and requests, and the IT Lead's requests
 * waiting. Only for accounts the Home has something for.
 */
export function ProjectTodoPanel({ home, className }: { home: LoadedProjectHome; className?: string }) {
  if (home !== "error" && !hasProjectHome(home)) return null
  const empty = home !== "error" && home.items.length === 0 && !waiting(home.counters)
  return (
    <section className={cn(panel, className)} aria-labelledby="projects-todo">
      <SectionHeading id="projects-todo" title="Da fare" className="px-4 pt-4 pb-3 sm:px-5" />
      {home === "error" ? (
        <div className="px-4 pb-4 sm:px-5">
          <InlineAlert>{LOAD_ERROR}</InlineAlert>
        </div>
      ) : empty ? (
        <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Al momento è tutto in ordine.</p>
      ) : (
        <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line)">
          <ItemRows items={home.items} />
          {home.counters && <CounterRows counters={home.counters} />}
        </ul>
      )}
    </section>
  )
}

/**
 * A project's Home: what to follow on it (its owners' items), and how it stands: online, its proposal, its owners.
 * `home`: null for the IT Lead who doesn't own it, who follows its requests from Richieste.
 */
export function ProjectHomeTab({
  project,
  home,
  changeState,
}: {
  project: ProjectDetail
  home: LoadedProjectHome | null
  /** Where its open proposal stands, for its owners; null when there is none. */
  changeState: ProjectChangeState | null
}) {
  const params = { projectId: String(project.id) }
  const items = home && home !== "error" ? home.items.filter((item) => item.projectId === project.id) : []
  const owners = project.owners?.length ?? 0
  const status = (
    <aside className={panel} aria-label="Stato del progetto">
      <a href={projectWebsiteUrl(project.slug)} target="_blank" rel="noreferrer" className={row}>
        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
          <Globe className="size-5" aria-hidden />
        </div>
        <span className="min-w-0 flex-1">
          <span className="mb-1 block text-sm font-semibold">Sul sito</span>
          <span className="block text-[13px] wrap-anywhere text-(--pn-fg-muted)">
            polinetwork.org/progetti/{project.slug}
          </span>
        </span>
        <ExternalLink className="size-4 shrink-0 text-(--pn-fg-muted) group-hover:text-(--pn-accent)" aria-hidden />
      </a>
      {project.mine && (
        <Link
          to="/dashboard/projects/$projectId"
          params={params}
          search={{ tab: "requests" }}
          className={cn(row, "border-t border-(--pn-line)")}
        >
          <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
            <Pencil className="size-5" aria-hidden />
          </div>
          <span className="min-w-0 flex-1">
            <span className="mb-1 block text-sm font-semibold">Proposta di modifica</span>
            {changeState ? (
              <ChangeBadge state={changeState} />
            ) : (
              <span className="block text-[13px] text-(--pn-fg-muted)">Nessuna: il sito mostra la versione online</span>
            )}
          </span>
          {arrow}
        </Link>
      )}
      <Link
        to="/dashboard/projects/$projectId"
        params={params}
        search={{ tab: "owners" }}
        className={cn(row, "border-t border-(--pn-line)")}
      >
        <div className="grid size-10 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
          <UsersRound className="size-5" aria-hidden />
        </div>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">Owner</span>
          <span className="block text-[13px] text-(--pn-fg-muted)">{owners} owner</span>
        </span>
        {arrow}
      </Link>
    </aside>
  )
  if (!home) return status
  return (
    <div className="@container">
      <div className="grid items-start gap-5 @min-[700px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <section className={panel} aria-labelledby="project-work">
          <SectionHeading id="project-work" title="Da seguire" className="px-4 pt-4 pb-3 sm:px-5" />
          {home === "error" ? (
            <div className="px-4 pb-4 sm:px-5">
              <InlineAlert>{LOAD_ERROR}</InlineAlert>
            </div>
          ) : items.length ? (
            <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line)">
              <ItemRows items={items} />
            </ul>
          ) : (
            <p className="px-4 pb-5 text-sm text-(--pn-fg-muted) sm:px-5">Al momento è tutto in ordine.</p>
          )}
        </section>
        {status}
      </div>
    </div>
  )
}
