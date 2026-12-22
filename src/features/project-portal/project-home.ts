// What the Progetti Home says about each item of the backend's `home`, and where it leads. Plain TypeScript, so the
// tests import it as it is.
import type {
  ProjectChangeState,
  ProjectHome,
  ProjectHomeItem,
  ProjectHomeItemKind,
  ProjectRequestStatus,
} from "./project-portal.contract"

/** The project page's tabs, in order; `requests` only for its owners. */
export const PROJECT_TABS = ["home", "profile", "owners", "requests"] as const
export type ProjectTab = (typeof PROJECT_TABS)[number]

/** Where an item opens: a project's tab, a new project's draft, or the viewer's requests in the portal. */
export type ProjectHomeDestination =
  | { to: "/dashboard/projects/$projectId"; params: { projectId: string }; search: { tab?: ProjectTab } }
  | { to: "/dashboard/projects/new"; search: { request: string } }
  | { to: "/dashboard/projects"; search: { view: "requests" } }

export type ProjectHomeEntry = {
  /** One Italian sentence, the project's title in it. */
  sentence: string
  /** What `at` is, before its date: «Salvata», «Inviata», «Rifiutata»… */
  when: string
  destination: ProjectHomeDestination
}

const quoted = (title: string | null, fallback: string) => (title ? `«${title}»` : fallback)
const myRequests: ProjectHomeDestination = { to: "/dashboard/projects", search: { view: "requests" } }
const projectTab = (projectId: number | null, tab?: ProjectTab): ProjectHomeDestination =>
  projectId === null
    ? myRequests
    : { to: "/dashboard/projects/$projectId", params: { projectId: String(projectId) }, search: { tab } }

/**
 * Every kind this dashboard knows. A new kind is added here: TypeScript asks for it once the contract lists it, and the
 * tests check that each has a sentence and a destination.
 */
const ENTRIES: Record<ProjectHomeItemKind, (item: ProjectHomeItem) => ProjectHomeEntry> = {
  "request.submitted": (item) =>
    item.requestKind === "creation"
      ? {
          sentence: `La proposta del nuovo progetto ${quoted(item.title, "senza titolo")} aspetta l’IT Lead.`,
          when: "Inviata",
          destination: myRequests,
        }
      : {
          sentence: `La tua richiesta di gestire ${quoted(item.title, "un progetto")} aspetta l’IT Lead.`,
          when: "Inviata",
          // The project's page shows the claim, with how the IT Lead verifies it.
          destination: projectTab(item.projectId),
        },
  "request.rejected": (item) => ({
    sentence:
      item.requestKind === "creation"
        ? `L’IT Lead ha rifiutato il nuovo progetto ${quoted(item.title, "senza titolo")}: leggi il motivo.`
        : `L’IT Lead ha rifiutato la tua richiesta di gestire ${quoted(item.title, "un progetto")}: leggi il motivo.`,
    when: "Rifiutata",
    // The reason is in the viewer's requests.
    destination: myRequests,
  }),
  "creation.draft": (item) => ({
    sentence: `Il nuovo progetto ${quoted(item.title, "senza titolo")} è ancora una bozza: completalo e invialo all’IT Lead.`,
    when: "Salvata",
    destination: item.requestId ? { to: "/dashboard/projects/new", search: { request: item.requestId } } : myRequests,
  }),
  "change.draft": (item) => ({
    sentence: `La proposta di modifica di ${quoted(item.title, "un tuo progetto")} non è ancora stata inviata all’IT Lead.`,
    when: "Salvata",
    destination: projectTab(item.projectId, "requests"),
  }),
  "change.submitted": (item) => ({
    sentence: `La proposta di modifica di ${quoted(item.title, "un tuo progetto")} aspetta l’IT Lead.`,
    when: "Inviata",
    destination: projectTab(item.projectId, "requests"),
  }),
  "change.rejected": (item) => ({
    sentence: `L’IT Lead ha rimandato indietro la proposta di modifica di ${quoted(item.title, "un tuo progetto")}: correggila e inviala di nuovo.`,
    when: "Rifiutata",
    destination: projectTab(item.projectId, "requests"),
  }),
  // The link to accept is only in the email (the token is never on the Home): the item leads to the project's page.
  "invite.pending": (item) => ({
    sentence: `Sei stato invitato a gestire ${quoted(item.title, "un progetto")}: accetta dal link nell’email che hai ricevuto.`,
    when: "Ricevuto",
    destination: projectTab(item.projectId),
  }),
}

const isKnown = (kind: string): kind is ProjectHomeItemKind => Object.hasOwn(ENTRIES, kind)

/** An item's sentence and destination; a kind this dashboard doesn't know yet gets a generic one, never dropped. */
export function projectHomeEntry(item: ProjectHomeItem): ProjectHomeEntry {
  if (isKnown(item.kind)) return ENTRIES[item.kind](item)
  return {
    sentence: item.title ? `C’è una novità su «${item.title}».` : "C’è una novità nel portale Progetti.",
    when: "Aggiornato",
    destination: projectTab(item.projectId),
  }
}

/** Whether the Home has anything for the account: projects, items, or the IT Lead's counters. */
export const hasProjectHome = (home: ProjectHome) =>
  home.projects.length > 0 || home.items.length > 0 || home.counters !== null

/** The IT Lead's counters, each opening the queue filtered to that kind's requests waiting. */
export const projectCounters = (counters: NonNullable<ProjectHome["counters"]>) =>
  [
    { kind: "claim", count: counters.claims, label: ["richiesta di gestione", "richieste di gestione"] },
    { kind: "creation", count: counters.creations, label: ["nuovo progetto", "nuovi progetti"] },
    { kind: "change", count: counters.changes, label: ["modifica", "modifiche"] },
  ] as const

/** Where a project's open proposal stands, for its badge; null when the website shows it with nothing pending. */
export const changeStateLabel = {
  draft: "Modifica in bozza",
  submitted: "Modifica in revisione",
  rejected: "Modifica da correggere",
} satisfies Record<ProjectChangeState, string>

/**
 * Where a project's open proposal stands on its page, null when there is none. The Home says whether a draft was sent
 * back by the IT Lead; the proposal itself (`change`, read apart, so either may be missing) says it when the Home could
 * not be read.
 */
export function openChangeState(
  project: { id: number; openChange: { status: ProjectRequestStatus } | null },
  home: ProjectHome | "error" | null,
  change: { decisionReason: string | null } | null
): ProjectChangeState | null {
  if (!project.openChange) return null
  if (project.openChange.status === "submitted") return "submitted"
  const known = home && home !== "error" ? home.projects.find(({ id }) => id === project.id)?.change?.state : undefined
  if (known) return known
  return change?.decisionReason ? "rejected" : "draft"
}
