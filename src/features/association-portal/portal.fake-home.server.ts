// Agent mode only: what the backend's `associationPortal.home` (backend#278) computes, from the sample register's
// current state, never stored. Keep it in sync with the backend, like `portal.contract.ts`.

import { uniqueContacts, workingProposal } from "./portal-association-contacts.ts"
import type { CalendarEvent, Home, HomeItem, HomeItemKind, Profile, Request } from "./portal.contract.ts"
import type { StoredPromotion } from "./portal.fake-promotions.server.ts"
import {
  canConfirmAccess,
  canReply,
  isRepresentationRequest,
  type Record,
  type Store,
  type Viewer,
} from "./portal.fake-service.server.ts"

const DAY = 86_400_000
/** As the backend's table: who waits on whom. */
export const HOME_URGENCY = {
  "profile.changes": "action",
  "profile.draft": "todo",
  "profile.toSubmit": "todo",
  "profile.unpublished": "todo",
  "access.toConfirm": "action",
  "request.changes": "action",
  "contact.stale": "action",
  "event.toAnswer": "action",
  "event.changes": "action",
  "event.draft": "todo",
  "event.upcoming": "info",
  "promotion.changes": "action",
  "promotion.draft": "todo",
  "promotion.scheduled": "info",
  "promotion.published": "info",
  "handover.ongoing": "todo",
} satisfies { [K in HomeItemKind]: HomeItem["urgency"] }
/** Nothing to do while the association is suspended, though someone may be waiting: the changes would be refused. */
const SUSPENDED_QUIET = new Set<HomeItemKind>(["contact.stale", "profile.changes"])
const ORDER = { action: 0, todo: 1, info: 2 }

/** An event as Home reads it, as the backend's `HomeEvent`: the website's organizer may have answered a later version. */
type HomeEvent = CalendarEvent & { organizerNamed: boolean }
type Events = {
  /** The association's events as its representative sees them, and whether the website names their organizer. */
  forHome(v: Viewer, associationId: string): Promise<HomeEvent[]>
  queue(v: Viewer, status?: CalendarEvent["status"]): Promise<CalendarEvent[]>
}

const memberOf = (r: Record, sub: string) => r.members.find((m) => m.sub === sub && m.active)
/** As the submit command checks it: an explanation and both descriptions. */
const readyToSend = (q: Request) =>
  !!q.explanation.trim() && !!q.profile?.descriptionIt.trim() && !!q.profile.descriptionEn.trim()

/**
 * The event items of one association, the cases of the admin's former `eventsNeedingAttention`: an invitation to answer
 * (as the organizer of a Direttivo's event or as a co-organizer), else the association's own event to integrate or to
 * send; and, apart, its published events of the next 7 days, its own or co-organized.
 */
export function eventItems(events: readonly HomeEvent[], associationId: string, now = Date.now()) {
  const items: { kind: HomeItemKind; targetId: string; at: string | null }[] = []
  for (const e of events) {
    const invited = [
      ...(e.organizerConsent && e.associationId ? [{ id: e.associationId, ...e.organizerConsent }] : []),
      ...e.coOrganizers,
    ]
    const at = e.content.startsAt
    if (invited.some((a) => a.id === associationId && a.canRespond))
      items.push({ kind: "event.toAnswer", targetId: e.id, at })
    else if (e.associationId === associationId && e.canEdit && e.status === "changes_requested")
      items.push({ kind: "event.changes", targetId: e.id, at })
    else if (e.associationId === associationId && e.canEdit && e.status === "draft")
      items.push({ kind: "event.draft", targetId: e.id, at })
    // What the website shows: the approved version, which stays online while a change awaits review.
    const published = e.status !== "cancelled" ? e.published : null
    const startsAt = published?.content.startsAt ? Date.parse(published.content.startsAt) : Number.NaN
    // An organizer the website doesn't name, having declined the Direttivo's event, is not reminded of it.
    const ours =
      (e.associationId === associationId && e.organizerNamed) ||
      !!published?.coOrganizers.some((a) => a.id === associationId)
    if (published && ours && startsAt >= now && startsAt - now <= 7 * DAY)
      items.push({ kind: "event.upcoming", targetId: e.id, at: published.content.startsAt })
  }
  return items
}

/**
 * The promotion items of one association for one of its representatives (backend#279): a request PoliNetwork sent
 * back, a draft (its author's, or any for a responsible), one scheduled within 7 days, one published in the last 7.
 */
export function promotionItems(
  promotions: readonly StoredPromotion[],
  associationId: string,
  viewer: { sub: string; responsible: boolean; active: boolean },
  now = Date.now()
) {
  const items: { kind: HomeItemKind; targetId: string; at: string | null }[] = []
  for (const p of promotions) {
    if (p.associationId !== associationId) continue
    // While the association is suspended no one can change it, so nothing waits on them.
    if (p.status === "changes_requested" && viewer.active)
      items.push({ kind: "promotion.changes", targetId: p.id, at: p.content.desiredAt })
    if (p.status === "draft" && (viewer.responsible || p.authorSub === viewer.sub))
      items.push({ kind: "promotion.draft", targetId: p.id, at: p.content.desiredAt })
    const scheduled = p.status === "scheduled" && p.scheduledAt ? Date.parse(p.scheduledAt) : Number.NaN
    if (scheduled >= now && scheduled - now <= 7 * DAY)
      items.push({ kind: "promotion.scheduled", targetId: p.id, at: p.scheduledAt })
    const published = p.status === "published" && p.published ? Date.parse(p.published.at) : Number.NaN
    if (published <= now && now - published <= 7 * DAY)
      items.push({ kind: "promotion.published", targetId: p.id, at: p.published?.at ?? null })
  }
  return items
}

/**
 * Urgency, then `at` (undated last), then the association's name: the backend's order. Kind and target break the
 * remaining ties, so the same state always reads the same.
 */
export function sortHomeItems(items: HomeItem[]) {
  return items.sort(
    (a, b) =>
      ORDER[a.urgency] - ORDER[b.urgency] ||
      (a.at === b.at ? 0 : a.at === null ? 1 : b.at === null ? -1 : a.at.localeCompare(b.at)) ||
      a.associationName.localeCompare(b.associationName, "it") ||
      a.kind.localeCompare(b.kind) ||
      (a.targetId ?? "").localeCompare(b.targetId ?? "")
  )
}

export function createHomeService(
  store: Pick<Store, "list">,
  events: Events,
  promotions: { all(): Promise<StoredPromotion[]> } = { all: async () => [] }
) {
  return {
    async home(v: Viewer): Promise<Home> {
      const now = Date.now()
      const allPromotions = await promotions.all()
      // Archived and deleted associations produce nothing.
      const kept = (await store.list()).filter((r) => !r.deletedAt)
      const records = kept.filter((r) => r.status !== "archived")
      const live = new Set(records.map((r) => r.id))
      // An organizer archived or deleted takes its events off the website: none of them is upcoming.
      const listed = async (r: Record) =>
        (await events.forHome(v, r.id)).map((e) =>
          e.associationId && !live.has(e.associationId) ? { ...e, published: null } : e
        )
      const items: HomeItem[] = []
      for (const r of records) {
        const push = (kind: HomeItemKind, targetId: string | null, at: string | null) => {
          // A suspended association keeps only what someone waits on, and not the changes it could not make.
          if (r.status === "suspended" && (HOME_URGENCY[kind] !== "action" || SUSPENDED_QUIET.has(kind))) return
          items.push({
            kind,
            associationId: r.id,
            associationName: r.profile.name,
            targetId,
            urgency: HOME_URGENCY[kind],
            at,
          })
        }
        // The requests to integrate, for whoever can answer.
        for (const q of r.requests)
          if (
            q.kind !== "content" &&
            q.status === "changes" &&
            canReply(r, q, v) &&
            // A suspended association takes no request to represent it back for integrations.
            !(r.status === "suspended" && isRepresentationRequest(q))
          )
            push("request.changes", q.id, q.createdAt)
        const working = workingProposal(r.requests)
        const member = memberOf(r, v.sub)
        if (!member) {
          // An applicant prepares the profile beside the registration, until the Direttivo decides.
          if (!r.registered && working?.status === "draft" && working.by === v.sub)
            push("profile.draft", working.id, working.createdAt)
          // Sent back by PoliNetwork: the applicant integrates it, as a representative would.
          if (!r.registered && working?.status === "changes" && working.by === v.sub)
            push("profile.changes", working.id, working.createdAt)
          // The Direttivo prepares its own events for an association (`managedBy: "polinetwork"`): an operator who can
          // edit one gets its draft, as whoever can edit an event does. Reminders of upcoming events are representatives'.
          if (v.operator && r.registered)
            for (const item of eventItems(await listed(r), r.id, now))
              if (item.kind !== "event.upcoming") push(item.kind, item.targetId, item.at)
          continue
        }
        const responsible = member.role === "responsible"
        if (working?.status === "changes") push("profile.changes", working.id, working.createdAt)
        if (working?.status === "draft") {
          // Only a responsible sends it, and only while the association is active.
          if (responsible && r.status === "active" && readyToSend(working))
            push("profile.toSubmit", working.id, working.createdAt)
          else if (working.by === v.sub) push("profile.draft", working.id, working.createdAt)
        }
        if (responsible && r.registered && !r.published && !working) push("profile.unpublished", null, null)
        // The outgoing responsible's own handover, until they complete or cancel it (backend#281).
        if (r.handover?.outgoingSub === v.sub && responsible)
          push("handover.ongoing", r.handover.id, r.handover.startedAt)
        for (const q of r.requests) if (canConfirmAccess(r, q, v.sub)) push("access.toConfirm", q.id, q.createdAt)
        if (responsible) {
          const contacts = uniqueContacts([...(working?.profile ?? r.profile).contacts, ...r.contacts])
          for (const c of contacts) if (c.linkedSub && !memberOf(r, c.linkedSub)) push("contact.stale", c.id, null)
        }
        if (r.registered) {
          for (const item of eventItems(await listed(r), r.id, now)) push(item.kind, item.targetId, item.at)
          for (const item of promotionItems(
            allPromotions,
            r.id,
            { sub: v.sub, responsible, active: r.status === "active" },
            now
          ))
            push(item.kind, item.targetId, item.at)
        }
      }
      sortHomeItems(items)
      // Each counter only with the permission that reviews its queue: promotions apart from the rest.
      const reviewing = allPromotions.filter((p) => live.has(p.associationId))
      // An archived association's stay in the queue, where a group in doubt still has to be checked.
      const queued = new Set(kept.map((r) => r.id))
      const promotionCounters = v.promotionReviewer
        ? {
            promotions: reviewing.filter((p) => p.status === "submitted").length,
            promotionsToSchedule: reviewing.filter((p) => p.status === "approved").length,
            promotionsOverdue: reviewing.filter(
              (p) => p.status === "scheduled" && !!p.scheduledAt && Date.parse(p.scheduledAt) < now
            ).length,
            // A group the bot did not post in, or may have: once published, only the doubtful ones need a look.
            promotionsToCheck: allPromotions.filter(
              (p) =>
                queued.has(p.associationId) &&
                p.deliveries.some(
                  (d) =>
                    (p.status === "scheduled" && (d.state === "failed" || d.state === "unknown")) ||
                    (p.status === "published" && d.state === "unknown")
                )
            ).length,
          }
        : null
      if (!v.operator) return { items, counters: promotionCounters }
      const submitted = records.flatMap((r) =>
        r.requests.filter((q) => q.status === "submitted").map((q) => ({ r, q }))
      )
      return {
        items,
        // Each as its queue's "Da valutare" lists it, so a tile's number matches the page it opens.
        counters: {
          // A profile sent with a registration waits for the registration's approval.
          profiles: submitted.filter(({ r, q }) => q.kind === "content" && r.registered).length,
          registrations: submitted.filter(({ q }) => q.kind === "registration").length,
          // Waiting for the Direttivo: not for a responsible's confirmation, and an invitation only once accepted.
          access: submitted.filter(
            ({ r, q }) =>
              (q.kind === "access" || (q.kind === "membership" && q.accepted)) &&
              !r.members.some((m) => canConfirmAccess(r, q, m.sub))
          ).length,
          events: (await events.queue(v, "submitted")).length,
          handovers: records.filter((r) => r.handover).length,
          ...promotionCounters,
        },
      }
    },
  }
}

type Account = { sub: string; name: string }
const sample = (id: string, profile: Profile, members: Record["members"], fields: Partial<Record> = {}): Record => ({
  id,
  legacyId: null,
  revision: 1,
  creator: members[0]?.sub ?? "sample-direttivo",
  registered: true,
  status: "active",
  profile,
  published: profile,
  members,
  requests: [],
  events: [],
  invitations: [],
  notes: "",
  commands: [],
  contacts: [],
  collaboration: { open: false, contactId: null, updatedAt: null },
  ...fields,
})
function sampleRequest(
  id: string,
  kind: Request["kind"],
  status: Request["status"],
  by: Account,
  fields: Partial<Request> = {}
): Request {
  const at = new Date(Date.now() - 2 * DAY).toISOString()
  return {
    id,
    redirectId: null,
    kind,
    status,
    by: by.sub,
    byName: by.name,
    explanation: "",
    response: "",
    profile: null,
    targetSub: null,
    targetName: null,
    targetEmail: "",
    role: "responsible",
    email: "",
    remove: false,
    accepted: false,
    createdAt: at,
    updatedAt: at,
    decidedBy: null,
    ...fields,
  }
}

/**
 * What lets every "Da fare" kind show in agent mode (Alfa's sample events add the event kinds): as `responsible`, Gamma
 * (a profile proposal PoliNetwork sent back, an access request to confirm, a contact linked to a former collaborator),
 * Delta (a collaborator's proposal ready to send), Epsilon (registered, never published); as `responsible` and `none`,
 * the account's own registration of Zeta, sent back for integrations, with the profile drafted beside it.
 */
export function homeSampleRecords(user: Account, scenario: string, base: Profile): Record[] {
  const profile = (name: string, acronym: string, fields: Partial<Profile> = {}): Profile => ({
    ...base,
    name,
    acronym,
    logo: null,
    email: `info@${acronym.toLowerCase()}.example.org`,
    links: [],
    courses: [],
    campuses: [],
    contacts: [],
    ...fields,
  })
  const own = { sub: user.sub, name: user.name }
  const zetaProfile = profile("Associazione Zeta", "ZETA", { descriptionEn: "" })
  const zeta = sample("e1c5b7a2-9d3f-4c8e-b6a1-5f2d4e3c7b98", zetaProfile, [], {
    creator: user.sub,
    registered: false,
    status: "pending",
    published: null,
    requests: [
      sampleRequest("f2d6c8b3-0e4a-4d9f-87b2-6a3e5f4d8c09", "registration", "changes", own, {
        explanation: "Sono la presidente dell’associazione.",
        response: "Indicate un sito o una pagina social dell’associazione che riporti il vostro ruolo.",
        profile: zetaProfile,
      }),
      sampleRequest("0a3e7d9c-1f5b-4e0a-98c3-7b4f6a5e9d10", "content", "draft", own, { profile: zetaProfile }),
    ],
  })
  if (scenario === "none") return [zeta]
  if (scenario !== "responsible") return []
  const responsible = { ...own, role: "responsible" as const, active: true }
  const former = { sub: "sample-former", name: "Paolo Galli" }
  const delta = { sub: "sample-delta", name: "Davide Riva" }
  const gammaProfile = profile("Associazione Gamma", "GAMMA")
  const deltaProfile = profile("Associazione Delta", "DELTA")
  return [
    sample(
      "a4b8c2d6-3e7f-4a1b-9c5d-8e2f6a4b0c11",
      gammaProfile,
      [responsible, { ...former, role: "collaborator", active: false }],
      {
        requests: [
          sampleRequest("b5c9d3e7-4f8a-4b2c-8d6e-9f3a7b5c1d22", "content", "changes", own, {
            explanation: "Nuove attività del semestre.",
            response: "Aggiungete la descrizione in inglese delle nuove attività.",
            profile: { ...gammaProfile, descriptionIt: `${gammaProfile.descriptionIt} Nuove attività ogni mese.` },
          }),
          sampleRequest(
            "c6d0e4f8-5a9b-4c3d-9e7f-0a4b8c6d2e33",
            "access",
            "submitted",
            { sub: "sample-chiara", name: "Chiara Moretti" },
            {
              explanation: "Sono la nuova tesoriera dell’associazione.",
              verification: { method: "responsible" },
              targetSub: "sample-chiara",
              targetName: "Chiara Moretti",
              email: "chiara@example.org",
              role: "collaborator",
            }
          ),
        ],
        contacts: [
          {
            id: "d7e1f5a9-6b0c-4d4e-8f8a-1b5c9d7e3f44",
            function: "other",
            label: "Tesoreria",
            email: "tesoreria@gamma.example.org",
            name: former.name,
            phone: "",
            visibility: "polinetwork",
            linkedSub: former.sub,
          },
        ],
      }
    ),
    sample(
      "e8f2a6b0-7c1d-4e5f-9a9b-2c6d0e8f4a55",
      deltaProfile,
      [responsible, { ...delta, role: "collaborator", active: true }],
      {
        requests: [
          sampleRequest("f9a3b7c1-8d2e-4f6a-8b0c-3d7e1f9a5b66", "content", "draft", delta, {
            explanation: "Aggiornati i link e le attività.",
            profile: { ...deltaProfile, email: "contatti@delta.example.org" },
          }),
        ],
      }
    ),
    sample("0b4c8d2e-9f3a-4b7c-9d1e-4f8a2b0c6d77", profile("Associazione Epsilon", "EPSILON"), [responsible], {
      published: null,
    }),
    zeta,
  ]
}
