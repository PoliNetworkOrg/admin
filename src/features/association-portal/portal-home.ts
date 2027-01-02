// "Da fare" (backend#278, `associationPortal.home`): what each item says and where it is resolved, in one map, like
// the refusals in `portal-errors.ts`. The backend decides which items exist; this only words and links them.

import { everyMember } from "../../lib/api/every-member.ts"
import { romeParts } from "./portal-dates.ts"
import {
  type Dashboard,
  type Home,
  type HomeCounters,
  type HomeItem,
  type HomeItemKind,
  type HomeUrgency,
} from "./portal.contract.ts"

/** The Home as a page loaded it: "unavailable" when it could not be read, so no page says that nothing needs doing. */
export type LoadedHome = Home | "unavailable"

/** The area an item belongs to, which picks its icon. */
export type HomeArea = "profile" | "requests" | "contacts" | "events" | "promotions" | "handover" | "other"
type DetailTab = "home" | "profile" | "contacts" | "events" | "promozioni" | "requests" | "members" | "activity"
/** Where an item is resolved: a tab of the association's page, an event's page or a promotion request's. */
export type HomeDestination =
  | {
      to: "/dashboard/associations/$id"
      params: { id: string }
      search: { tab: DetailTab; request?: string; contact?: string }
    }
  | { to: "/dashboard/associations/events/$eventId"; params: { eventId: string } }
  | { to: "/dashboard/associations/promotions/$promotionId"; params: { promotionId: string } }

const association = (item: HomeItem, tab: DetailTab, extra: { request?: string; contact?: string } = {}) =>
  ({ to: "/dashboard/associations/$id", params: { id: item.associationId }, search: { tab, ...extra } }) as const
/** The association's tab with the request open, or the tab itself when the backend names none. */
const withRequest = (item: HomeItem, tab: DetailTab) =>
  association(item, tab, item.targetId ? { request: item.targetId } : {})
/** The event's page; without an event, the association's Eventi tab. */
const event = (item: HomeItem): HomeDestination =>
  item.targetId
    ? { to: "/dashboard/associations/events/$eventId", params: { eventId: item.targetId } }
    : association(item, "events")

/** The promotion request's page; without one, the association's Promozioni tab. */
const promotion = (item: HomeItem): HomeDestination =>
  item.targetId
    ? { to: "/dashboard/associations/promotions/$promotionId", params: { promotionId: item.targetId } }
    : association(item, "promozioni")

type HomeItemCopy = {
  area: HomeArea
  text: string
  /** What `at` is for this kind, worded around the relative date ("inizia tra 3 giorni", "proposta creata ieri"). */
  date: (when: string, past: boolean) => string
  destination: (item: HomeItem) => HomeDestination
}
// A draft's or an invitation's start may have passed. "Creata" and "inviata" read well before any date ("l’altro ieri").
const starts = (when: string, past: boolean) => (past ? `inizio previsto ${when}` : `inizia ${when}`)
const proposal = (when: string) => `proposta creata ${when}`
const request = (when: string) => `richiesta inviata ${when}`
const draft = (when: string) => `bozza creata ${when}`
const asked = (when: string) => `data chiesta: ${when}`

/**
 * Every kind this version knows: a sentence (the association's name is shown beside it) and where it is resolved.
 * `tests/association-home.test.mjs` checks that each `HomeItemKind` has both.
 */
export const HOME_ITEMS = {
  "profile.changes": {
    area: "profile",
    text: "PoliNetwork ha chiesto modifiche alla proposta di scheda",
    date: proposal,
    destination: (item) => withRequest(item, "profile"),
  },
  "profile.draft": {
    area: "profile",
    text: "Completa la tua bozza della scheda pubblica",
    date: draft,
    destination: (item) => withRequest(item, "profile"),
  },
  "profile.toSubmit": {
    area: "profile",
    text: "La proposta di scheda è pronta: inviala a PoliNetwork",
    date: proposal,
    destination: (item) => withRequest(item, "profile"),
  },
  "profile.unpublished": {
    area: "profile",
    text: "La scheda non è sul sito: preparala e inviala a PoliNetwork",
    date: proposal,
    destination: (item) => association(item, "profile"),
  },
  "access.toConfirm": {
    area: "requests",
    text: "Una richiesta di accesso aspetta la tua conferma",
    date: request,
    destination: (item) => withRequest(item, "requests"),
  },
  "request.changes": {
    area: "requests",
    text: "PoliNetwork ha chiesto integrazioni a una richiesta: rispondi",
    date: request,
    destination: (item) => withRequest(item, "requests"),
  },
  "contact.stale": {
    area: "contacts",
    text: "Un contatto è collegato a chi non è più referente: aggiornalo",
    date: (when) => when,
    destination: (item) => association(item, "contacts", item.targetId ? { contact: item.targetId } : {}),
  },
  "event.toAnswer": {
    area: "events",
    text: "Un evento aspetta la vostra risposta all’invito",
    date: starts,
    destination: event,
  },
  "event.changes": {
    area: "events",
    text: "PoliNetwork ha chiesto modifiche a un evento",
    date: starts,
    destination: event,
  },
  "event.draft": {
    area: "events",
    text: "Completa e invia la bozza di un evento",
    date: starts,
    destination: event,
  },
  "event.upcoming": {
    area: "events",
    text: "Un vostro evento si avvicina",
    date: starts,
    destination: event,
  },
  "promotion.changes": {
    area: "promotions",
    text: "PoliNetwork ha chiesto modifiche a una richiesta di promozione",
    date: asked,
    destination: promotion,
  },
  "promotion.draft": {
    area: "promotions",
    text: "Completa e invia la bozza di una promozione",
    date: asked,
    destination: promotion,
  },
  "promotion.scheduled": {
    area: "promotions",
    text: "Una vostra promozione sarà pubblicata a breve",
    date: (when, past) => (past ? `uscita prevista ${when}` : `esce ${when}`),
    destination: promotion,
  },
  "promotion.published": {
    area: "promotions",
    text: "Una vostra promozione è stata pubblicata",
    date: (when) => `pubblicata ${when}`,
    destination: promotion,
  },
  "handover.ongoing": {
    area: "handover",
    text: "Completa il passaggio di consegne",
    date: (when) => `avviato ${when}`,
    destination: (item) => association(item, "members"),
  },
} satisfies { [K in HomeItemKind]: HomeItemCopy }

/** A kind from a newer backend: shown, never dropped, and opened on the association's Home. */
export const GENERIC_HOME_ITEM: HomeItemCopy = {
  area: "other",
  text: "C’è qualcosa da controllare",
  date: (when) => when,
  destination: (item) => association(item, "home"),
}

/** The backend may add kinds before this version knows them. */
const isHomeItemKind = (kind: string): kind is HomeItemKind => Object.hasOwn(HOME_ITEMS, kind)
export const homeItemCopy = (item: HomeItem): HomeItemCopy =>
  isHomeItemKind(item.kind) ? HOME_ITEMS[item.kind] : GENERIC_HOME_ITEM
/** The item's date worded for its kind, null without a valid one. */
export function homeItemWhen(item: HomeItem, now = Date.now()) {
  const when = relativeDate(item.at, now)
  return when ? homeItemCopy(item).date(when, !!item.at && Date.parse(item.at) < now) : null
}
export const homeItemKey = (item: HomeItem) => `${item.kind}:${item.associationId}:${item.targetId ?? ""}`

/**
 * What an association's Home can name an item by, from what its page already holds: an event's or a
 * promotion's title, a request's title, a contact's label. Null when nothing names it (the item's kind is then all a row says).
 */
export function homeItemTitle(
  item: HomeItem,
  named: {
    events: readonly { id: string; content: { title: string }; published: { content: { title: string } } | null }[]
    requests: readonly { id: string; title: string }[]
    promotions: readonly { id: string; content: { title: string } }[]
    contacts: readonly { id: string; label: string }[]
  }
) {
  if (!item.targetId) return null
  if (item.kind.startsWith("event.")) {
    const event = named.events.find((e) => e.id === item.targetId)
    if (!event) return null
    // A reminder is about the event on the website, whatever a change being prepared calls it.
    const { content } = (item.kind === "event.upcoming" && event.published) || event
    return content.title.trim() || "Evento senza titolo"
  }
  if (item.kind.startsWith("promotion.")) {
    const promotion = named.promotions.find((p) => p.id === item.targetId)
    return promotion?.content.title.trim() || null
  }
  if (item.kind === "contact.stale") {
    const contact = named.contacts.find((c) => c.id === item.targetId)
    return contact?.label.trim() || null
  }
  const request = named.requests.find((q) => q.id === item.targetId)
  return request?.title ?? null
}

/** What My area needs of the register: the associations an account deals with, never anyone else's data. */
export type MyPortal = {
  operator: boolean
  associations: { id: string; name: string; role: Dashboard["associations"][number]["role"] }[]
}

/**
 * The account's own associations, from the whole register, for the server to filter before anything reaches the
 * browser: those it represents, and those with a request of its own open. An invitation an approver sent
 * (`staffProposal`) is not the approver's own request: it counts only for the invited account (`targetSub`).
 */
export function myPortal(portal: Dashboard, sub: string): MyPortal {
  const open = (status: string) => status === "draft" || status === "submitted" || status === "changes"
  const associations = [
    ...portal.associations.filter((a) => a.role && !a.deletedAt).map((a) => ({ id: a.id, name: a.name, role: a.role })),
    ...portal.requests
      .filter((r) => open(r.status) && (r.targetSub === sub || (r.by === sub && !r.staffProposal)))
      .map((r) => ({ id: r.associationId, name: r.associationName, role: null })),
  ].filter((a, index, list) => list.findIndex((other) => other.id === a.id) === index)
  return { operator: portal.operator, associations }
}

/** The urgencies of the "Da fare" panel's groups, most urgent first. */
const URGENCIES = everyMember<HomeUrgency>()(["action", "todo", "info"])
const GROUP_TITLES: Record<HomeUrgency, string> = {
  action: "Ti aspettano",
  todo: "Da completare",
  info: "Promemoria",
}
/** An item's urgency; one from a newer backend is a reminder, so its item still shows. */
const urgencyOf = ({ urgency }: HomeItem): HomeUrgency => (URGENCIES.includes(urgency) ? urgency : "info")
/** How many items the panel shows before "Mostra tutto". */
export const HOME_PREVIEW = 8

/** One association's items, in the backend's order: its Home shows the same items as the panel. */
export const itemsFor = (items: readonly HomeItem[], associationId: string) =>
  items.filter((item) => item.associationId === associationId)

/**
 * The panel's groups, most urgent first, without the empty ones. Collapsed, only the first `HOME_PREVIEW` items in the
 * backend's order (urgency, then date, then name), so the groups never reorder what the backend sorted.
 */
export function homeGroups(items: readonly HomeItem[], expanded: boolean) {
  const shown = expanded ? items : items.slice(0, HOME_PREVIEW)
  return URGENCIES.flatMap((urgency) => {
    const grouped = shown.filter((item) => urgencyOf(item) === urgency)
    return grouped.length ? [{ urgency, title: GROUP_TITLES[urgency], items: grouped }] : []
  })
}

/**
 * Each association the account deals with and its items, for My area's «Le tue associazioni»: those with something
 * that waits on the account first, then those with unfinished work, then the rest, each by name. `associations` are the
 * account's own (represented, or with a request of theirs open); an item about another one still gets its row, with
 * `own` false: nothing says how the account deals with it (the list may not have loaded).
 */
export function associationsWithItems(
  associations: readonly { id: string; name: string }[],
  items: readonly HomeItem[]
) {
  const rows = new Map<string, { id: string; name: string; own: boolean; items: HomeItem[] }>(
    associations.map((a) => [a.id, { id: a.id, name: a.name, own: true, items: [] }])
  )
  for (const item of items) {
    const row = rows.get(item.associationId) ?? {
      id: item.associationId,
      name: item.associationName,
      own: false,
      items: [],
    }
    row.items.push(item)
    rows.set(item.associationId, row)
  }
  const rank = (row: { items: HomeItem[] }) =>
    Math.min(...row.items.map((item) => URGENCIES.indexOf(urgencyOf(item))), URGENCIES.length)
  return [...rows.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "it"))
}

/** Event kinds the Eventi tab lists under "Da seguire", with the action each one asks for, in this order. */
export const EVENT_ACTIONS = {
  "event.toAnswer": "Rispondi all’invito",
  "event.changes": "Integra evento",
  "event.draft": "Apri bozza",
} as const satisfies Partial<Record<HomeItemKind, string>>
type EventActionKind = keyof typeof EVENT_ACTIONS
const eventActionOrder: EventActionKind[] = ["event.toAnswer", "event.changes", "event.draft"]

/**
 * The association's events that wait on the account, from its Home items: event ID → the action, invitations first,
 * then events to integrate, then drafts. One action per event, the most pressing.
 */
export function eventActions(items: readonly HomeItem[], associationId: string) {
  const actions = new Map<string, (typeof EVENT_ACTIONS)[EventActionKind]>()
  for (const kind of eventActionOrder)
    for (const item of itemsFor(items, associationId))
      if (item.kind === kind && item.targetId && !actions.has(item.targetId))
        actions.set(item.targetId, EVENT_ACTIONS[kind])
  return actions
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const relative = new Intl.RelativeTimeFormat("it", { numeric: "auto" })
const romeDay = (time: number) => Date.parse(romeParts(new Date(time).toISOString()).day)
/** The calendar days from one moment to another, in Rome: any time tomorrow is one day away, as people count. */
const calendarDays = (from: number, to: number) => (romeDay(to) - romeDay(from)) / DAY
/** "tra 3 giorni", "ieri", "2 settimane fa": when an item matters, from `at`. Null without a valid date. */
export function relativeDate(at: string | null, now = Date.now()) {
  const time = at ? Date.parse(at) : Number.NaN
  if (Number.isNaN(time)) return null
  const diff = time - now
  const abs = Math.abs(diff)
  if (abs < HOUR) return relative.format(Math.round(diff / MINUTE), "minute")
  if (abs < DAY) return relative.format(Math.round(diff / HOUR), "hour")
  const days = calendarDays(now, time)
  if (Math.abs(days) < 14) return relative.format(days, "day")
  if (Math.abs(days) < 60) return relative.format(Math.round(days / 7), "week")
  if (Math.abs(days) < 365) return relative.format(Math.round(days / 30), "month")
  return relative.format(Math.round(days / 365), "year")
}

/** The Direttivo's request queue by state (`?filter=`): ready for a decision, waiting for someone else, closed. */
export const reviewFilters = ["ready", "waiting", "closed"] as const
/** The request queue by type (`?kind=`): registrations, access and representatives, profile proposals. */
export const requestQueueKinds = ["registration", "access", "content"] as const
export type RequestQueueKind = (typeof requestQueueKinds)[number]
/** Access and representative requests (invitations, role changes, removals) are one queue, as their counter. */
export const inRequestQueue = (kind: RequestQueueKind, request: { kind: string }) =>
  kind === "access" ? request.kind === "access" || request.kind === "membership" : request.kind === kind
export type CounterLink =
  | {
      to: "/dashboard/associations"
      search:
        | { view: "requests"; filter: "ready"; kind: RequestQueueKind }
        | { view: "registry" }
        | { view: "registry"; handover: true }
    }
  | { to: "/dashboard/associations/events"; search: { status: "submitted" } }
  | { to: "/dashboard/associations/promotions"; search: { status?: "submitted" | "approved" | "scheduled" } }

/**
 * The approvers' counters, in the order the tiles show them. A tile shows only when the backend sends its counter: each
 * goes only to who reviews its queue.
 */
export const COUNTER_TILES: {
  key: keyof HomeCounters
  label: string
  description: string
  link: CounterLink
}[] = [
  {
    key: "profiles",
    label: "Schede",
    description: "Proposte di scheda da valutare",
    link: { to: "/dashboard/associations", search: { view: "requests", filter: "ready", kind: "content" } },
  },
  {
    key: "registrations",
    label: "Registrazioni",
    description: "Registrazioni da valutare",
    link: { to: "/dashboard/associations", search: { view: "requests", filter: "ready", kind: "registration" } },
  },
  {
    key: "access",
    label: "Accessi",
    description: "Accessi e referenti da valutare",
    link: { to: "/dashboard/associations", search: { view: "requests", filter: "ready", kind: "access" } },
  },
  {
    key: "events",
    label: "Eventi",
    description: "Eventi da valutare",
    link: { to: "/dashboard/associations/events", search: { status: "submitted" } },
  },
  {
    key: "promotions",
    label: "Promozioni",
    description: "Promozioni da valutare",
    link: { to: "/dashboard/associations/promotions", search: { status: "submitted" } },
  },
  {
    key: "promotionsToSchedule",
    label: "Da programmare",
    description: "Promozioni approvate",
    link: { to: "/dashboard/associations/promotions", search: { status: "approved" } },
  },
  // The queue's scheduled ones: those whose time passed (the count) come first, by scheduled time (`sortQueue`).
  {
    key: "promotionsOverdue",
    label: "In ritardo",
    description: "Promozioni da segnare pubblicate",
    link: { to: "/dashboard/associations/promotions", search: { status: "scheduled" } },
  },
  // A group the bot did not post in, or may have: a published one too, so without a filter. The queue lists them first.
  {
    key: "promotionsToCheck",
    label: "Da controllare",
    description: "Pubblicazioni del bot non riuscite o dubbie",
    link: { to: "/dashboard/associations/promotions", search: {} },
  },
  // The registry with only the associations whose handover is in progress, each with its badge.
  {
    key: "handovers",
    label: "Passaggi",
    description: "Passaggi di consegne in corso",
    link: { to: "/dashboard/associations", search: { view: "registry", handover: true } },
  },
]

/** The tiles of the counters the backend sent, in order. */
export const counterTiles = (counters: HomeCounters | null) =>
  counters ? COUNTER_TILES.filter((tile) => counters[tile.key] !== undefined) : []

/**
 * Whether the Home has something for an account that deals with no association: items, or an approver's counters (who
 * only reviews promotions has those and no association).
 */
export const homeHasContent = (home: LoadedHome) =>
  home !== "unavailable" && (home.items.length > 0 || counterTiles(home.counters).length > 0)
