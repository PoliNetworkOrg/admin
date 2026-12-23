// Agent mode only: a copy of the backend's calendar event rules (`src/associations/events.ts`), so the fake portal
// applies the same permissions, statuses, revisions and idempotency. Keep it in sync with the backend, like the
// registry copy in `portal.fake-service.server.ts`. The website's `upcoming` list is left out: the admin never reads it.

import { randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"

import { TRPCError } from "@trpc/server"
import type { z } from "zod"

import type {
  EventCollaborationDecision,
  EventCommand,
  EventContent,
  EventManager,
  EventStatus,
  EventTransition,
  eventCreateAsPoliNetworkSchema,
  eventCreateSchema,
} from "./portal.contract"
import type { Mail as AssociationMail, MovedEvent, Record, Viewer } from "./portal.fake-service.server"

type Mail = AssociationMail & { event?: EventNotice; eventInvite?: EventInvite }

export type EventCollaborationDecisions = { [associationId: string]: EventCollaborationDecision | undefined }

/**
 * After a merge of associations: `from` becomes `into` wherever the event names it, as its owner, a co-organizer (once,
 * and never its own owner) or an answer, in the version being prepared and in the published one. An answer `into`
 * already gave stays. Returns whether anything changed.
 */
export function moveEventAssociation(
  e: Pick<CalendarEvent, "associationId" | "content" | "collaborationDecisions" | "published">,
  from: string,
  into: string
) {
  let changed = false
  if (e.associationId === from) {
    e.associationId = into
    changed = true
  }
  const ids = (list: string[]) => {
    if (!list.includes(from) && !(e.associationId && list.includes(e.associationId))) return list
    changed = true
    return [...new Set(list.map((id) => (id === from ? into : id)))].filter((id) => id !== e.associationId)
  }
  const answers = (decisions: EventCollaborationDecisions) => {
    if (!(from in decisions)) return decisions
    changed = true
    const { [from]: moved, ...rest } = decisions
    return into in rest ? rest : { ...rest, [into]: moved }
  }
  e.content = { ...e.content, coOrganizerIds: ids(e.content.coOrganizerIds) }
  e.collaborationDecisions = answers(e.collaborationDecisions)
  if (e.published)
    e.published = {
      ...e.published,
      content: { ...e.published.content, coOrganizerIds: ids(e.published.content.coOrganizerIds) },
      collaborationDecisions: answers(e.published.collaborationDecisions),
    }
  return changed
}
/**
 * `moveEventAssociation`, also saying whether the event now waits for an answer from `into` that it was never asked for:
 * `from` was invited to the submission waiting for answers and had not answered, and `into` takes its place.
 */
export function moveEventAndInvitation(
  e: Pick<CalendarEvent, "associationId" | "managedBy" | "status" | "content" | "collaborationDecisions" | "published">,
  from: string,
  into: string
) {
  const asked = e.status === "submitted" ? invitedIds(e) : []
  const waitedForSource = asked.includes(from) && !e.collaborationDecisions[from]
  const changed = moveEventAssociation(e, from, into)
  const invite =
    changed &&
    waitedForSource &&
    !asked.includes(into) &&
    invitedIds(e).includes(into) &&
    !e.collaborationDecisions[into]
  return { changed, invite }
}
/** The version on the website: PoliNetwork's last approval, with the co-organizers' answers at that time. */
export type PublishedEvent = {
  content: EventContent
  collaborationDecisions: EventCollaborationDecisions
  approvedAt: string
}

/**
 * A calendar event. Deleted events are kept, with `deletedAt`, but no one sees them any more. `associationId` is null
 * for PoliNetwork's own event; `managedBy` says who prepares and sends it.
 */
export type CalendarEvent = {
  id: string
  associationId: string | null
  managedBy: EventManager
  status: EventStatus
  revision: number
  content: EventContent
  collaborationDecisions: EventCollaborationDecisions
  /** Kept while a change is prepared and reviewed; replaced by the next approval. */
  published: PublishedEvent | null
  createdBy: string
  createdByName: string
  createdByEmail: string
  /** Who last sent it to PoliNetwork: with the author, the one told about PoliNetwork's decisions. */
  submittedBy: string | null
  /** The latest submission's history entry and the revision it reached, as in the backend. */
  submissionId: string | null
  submittedRevision: number | null
  submittedByName: string
  submittedByEmail: string
  createdAt: string
  updatedAt: string
  deletedAt: string | null
  transitions: EventTransition[]
}

export type EventStore = {
  /** Events not deleted: owned or co-organised by `associationId`, or all of them. */
  events(filter: { associationId?: string; status?: EventStatus }): Promise<CalendarEvent[]>
  event(id: string): Promise<CalendarEvent | null>
  /**
   * Inserts the event the operation builds, under a shared lock on its association so that a revocation cannot slip
   * between the check and the write. `replayed` when an event with that ID already exists for the same author: the
   * operation is told so, and then only checks access, since nothing is written.
   */
  create(
    id: string,
    associationId: string | null,
    actor: string,
    operation: (owner: Record | null, replay: boolean) => CalendarEvent
  ): Promise<{ id: string; replayed: boolean }>
  /** Locks the event and the associations involved, and queues the emails returned by the operation. */
  change(
    id: string,
    actor: string,
    additionalAssociationIds: string[],
    operation: (event: CalendarEvent, associations: Map<string, Record>) => Mail[]
  ): Promise<void>
}

/** Updates sent through the event email template. */
export type EventOutcome =
  | "approved"
  | "changes"
  | "rejected"
  | "update-rejected"
  | "comment"
  | "cancelled"
  | "deleted"
  | "collaboration-invite"
  | "organizer-invite"
  | "collaboration-confirmed"
  | "collaboration-declined"
  | "change-proposal"
export type EventInvite = { eventId: string; associationId: string; submissionId: string; recipientSub: string }
type Recipient = { name: string; email: string }
export type EventNotice = {
  outcome: EventOutcome
  recipientName: string
  associationName: string
  coOrganizerName?: string
  inviterName?: string
  title: string
  note: string
  url: string | null
}

/** How the website and the emails name the organizer of PoliNetwork's own events. */
const POLINETWORK = "PoliNetwork"

function fail(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST", message: string): never {
  throw new TRPCError({ code, message })
}

/** An approved representation of an association that is not archived; changing events also needs it to be active. */
const represents = (r: Record, sub: string) =>
  r.status !== "archived" ? r.members.find((m) => m.sub === sub && m.active) : undefined
const responsibleFor = (r: Record, sub: string) => r.status === "active" && represents(r, sub)?.role === "responsible"
/** A confirmation, or a co-organizer added before they were asked. */
const consents = (decision: EventCollaborationDecision | undefined) =>
  decision === "confirmed" || decision === "legacy" || decision === "polinetwork"
const byPoliNetwork = (e: Pick<CalendarEvent, "managedBy">) => e.managedBy === "polinetwork"
/**
 * As in the backend: an invited association answers while the event waits for it, or, once the Master Admin published
 * the Direttivo's event without its answer (`polinetwork`), at any time until it is cancelled.
 */
const canAnswer = (e: Pick<CalendarEvent, "status">, decision: EventCollaborationDecision | null | undefined) =>
  e.status !== "cancelled" && (decision === "polinetwork" || (e.status === "submitted" && !decision))
/** As in the backend: credited on the website by the bypass without an answer, it can answer until cancelled. */
const creditedWithoutAnswer = (e: CalendarEvent, id: string) =>
  e.status !== "cancelled" &&
  e.published?.collaborationDecisions[id] === "polinetwork" &&
  (id === e.associationId || e.published.content.coOrganizerIds.includes(id))
/**
 * Invited associations see an event, read-only, once it has been sent: from then on in every status. A first draft
 * stays its author's. The Direttivo's event goes straight to `approved` when it has no one to ask.
 */
const sharedWithCoOrganizers = (e: CalendarEvent) =>
  e.transitions.some((t) => t.to === "submitted" || (byPoliNetwork(e) && t.to === "approved"))
/** Whether the organizer of the Direttivo's event declined the version on the website, which doesn't name it. */
const organizerDeclinedOnline = (e: CalendarEvent) =>
  byPoliNetwork(e) && !!e.associationId && e.published?.collaborationDecisions[e.associationId] === "declined"
/** The associations whose confirmation publication waits for: the co-organizers, and the organizer of a Direttivo's event. */
const invitedIds = (e: Pick<CalendarEvent, "managedBy" | "associationId" | "content">) => [
  ...(byPoliNetwork(e) && e.associationId ? [e.associationId] : []),
  ...e.content.coOrganizerIds,
]
/** The invited associations that have not answered the version being prepared. */
const unanswered = (e: CalendarEvent) => invitedIds(e).filter((id) => !e.collaborationDecisions[id])
/** Invited to the version being prepared, or credited on the website's. */
const coOrganizerIdsOf = (e: CalendarEvent) => [
  ...new Set([...invitedIds(e), ...(e.published?.content.coOrganizerIds ?? [])]),
]
/** Whether `revision` was seen during the submission waiting for review: answers to it are still accepted. */
const withinCurrentSubmission = (e: CalendarEvent, revision: number) =>
  e.status === "submitted" && e.submittedRevision !== null && revision >= e.submittedRevision && revision <= e.revision
const MAX_DURATION_MS = 31 * 86_400_000
const DAY_MS = 86_400_000
/** When an event is over: at its end, or a day after it starts without one (as the website's calendar counts it). */
const endOf = (c: EventContent) =>
  c.endsAt ? Date.parse(c.endsAt) : c.startsAt ? Date.parse(c.startsAt) + DAY_MS : Number.NEGATIVE_INFINITY
/**
 * The events an association still has to work on: its own, not those it only co-organizes nor PoliNetwork's, and not
 * over. A draft without a date is not over.
 */
export const ownUpcoming = <T extends Pick<CalendarEvent, "associationId" | "managedBy" | "content">>(
  events: T[],
  associationId: string,
  now = Date.now()
) =>
  events.filter(
    (e) => e.associationId === associationId && !byPoliNetwork(e) && (!e.content.startsAt || endOf(e.content) >= now)
  )

/**
 * Drafts may be incomplete; what goes to PoliNetwork must be complete and in the future (`upcoming`). A change to an
 * approved event may come while it is running, so it only has to be not over yet (`unfinished`).
 */
function check(
  c: EventContent,
  ownerId: string | null,
  associations: Map<string, Record>,
  complete: false | "upcoming" | "unfinished",
  isUpload: (url: string) => boolean,
  stored: string | null = null
) {
  // Only images re-encoded by `uploadPoster`, never an outside URL whose image could change after approval.
  if (c.poster && c.poster !== stored && !isUpload(c.poster))
    fail("BAD_REQUEST", "Upload the poster through the portal")
  if (c.startsAt && c.endsAt) {
    const length = Date.parse(c.endsAt) - Date.parse(c.startsAt)
    if (length < 0) fail("BAD_REQUEST", "The event cannot end before it starts")
    if (length > MAX_DURATION_MS) fail("BAD_REQUEST", "An event can last at most a month")
  }
  if (new Set(c.coOrganizerIds).size !== c.coOrganizerIds.length) fail("BAD_REQUEST", "Choose each co-organizer once")
  for (const id of c.coOrganizerIds) {
    const r = associations.get(id)
    if (id === ownerId || !r?.registered || r.status !== "active")
      fail("BAD_REQUEST", "Choose co-organizers among the other active associations")
  }
  if (!complete) return
  if (!c.title || !c.descriptionIt || !c.descriptionEn)
    fail("BAD_REQUEST", "Add a title and both descriptions before submitting")
  if (!c.startsAt) fail("BAD_REQUEST", "Choose when the event starts")
  if (complete === "upcoming" && Date.parse(c.startsAt) < Date.now())
    fail("BAD_REQUEST", "The event has already started")
  if (endOf(c) < Date.now()) fail("BAD_REQUEST", "The event is already over")
  if (!c.online && !c.venue) fail("BAD_REQUEST", "Add the venue, or mark the event as online")
}

export function createEventService(
  store: EventStore,
  registry: { get(id: string): Promise<Record | null>; list(): Promise<Record[]> },
  dashboardUrl: string,
  /** Whether a URL is an image uploaded through the portal. */
  isUpload: (url: string) => boolean = () => false
) {
  // A deleted association is gone for its events too: they are hidden with it, and it is no one's co-organizer.
  const byId = async () => new Map((await registry.list()).flatMap((r) => (r.deletedAt ? [] : [[r.id, r] as const])))
  const withoutDeleted = (associations: Map<string, Record>) => {
    for (const [id, r] of associations) if (r.deletedAt) associations.delete(id)
    return associations
  }

  /**
   * A deleted association is no one's co-organizer any more: it leaves the event when the event next changes, from the
   * version being prepared and the published one (so that restoring that version after a refused change or a
   * cancellation does not bring it back), so that a co-organizer no one can see blocks nothing. Returns the deleted IDs
   * among `locked`.
   */
  function dropDeleted(e: CalendarEvent, locked: Map<string, Record>) {
    const gone = new Set([...locked.values()].flatMap((r) => (r.deletedAt ? [r.id] : [])))
    if (!gone.size) return gone
    const keep = (ids: string[]) => ids.filter((id) => !gone.has(id))
    e.content = { ...e.content, coOrganizerIds: keep(e.content.coOrganizerIds) }
    for (const id of gone) delete e.collaborationDecisions[id]
    if (e.published) {
      const answers = { ...e.published.collaborationDecisions }
      for (const id of gone) delete answers[id]
      e.published = {
        ...e.published,
        content: { ...e.published.content, coOrganizerIds: keep(e.published.content.coOrganizerIds) },
        collaborationDecisions: answers,
      }
    }
    return gone
  }

  function present(e: CalendarEvent, associations: Map<string, Record>, v: Viewer) {
    const owner = e.associationId ? associations.get(e.associationId) : null
    if (owner === undefined) return null
    const managed = byPoliNetwork(e)
    // The organizer of a Direttivo's event is invited to it, as a co-organizer is: it reads and answers, never edits.
    const member = owner && !managed ? represents(owner, v.sub) : undefined
    // An operator acts as PoliNetwork even when they also represent a co-organizer.
    const coOrganizer =
      !member &&
      !v.operator &&
      sharedWithCoOrganizers(e) &&
      coOrganizerIdsOf(e).some((id) => {
        const r = associations.get(id)
        return !!r && !!represents(r, v.sub)
      })
    if (!v.operator && !member && !coOrganizer) return null
    const writer = owner?.status === "active" ? member : undefined
    const responsible = writer?.role === "responsible"
    const open = e.status === "draft" || e.status === "changes_requested"
    const manager = managed && v.operator
    const decisionOf = (id: string) =>
      e.collaborationDecisions[id] ?? (creditedWithoutAnswer(e, id) ? ("polinetwork" as const) : null)
    const answerableBy = (r: Record, decision: EventCollaborationDecision | null) =>
      (canAnswer(e, decision) || creditedWithoutAnswer(e, r.id)) && responsibleFor(r, v.sub)
    const organizerDecision = managed && owner ? decisionOf(owner.id) : null
    return {
      id: e.id,
      associationId: e.associationId,
      associationName: owner?.profile.name ?? POLINETWORK,
      managedBy: e.managedBy,
      organizerConsent:
        managed && owner
          ? {
              decision: organizerDecision,
              canRespond: answerableBy(owner, organizerDecision),
            }
          : null,
      // As the backend: those the version being prepared names, then those the website still credits without an answer.
      coOrganizers: [
        ...new Set([
          ...e.content.coOrganizerIds,
          ...(e.published?.content.coOrganizerIds.filter((id) => creditedWithoutAnswer(e, id)) ?? []),
        ]),
      ].flatMap((id) => {
        const r = associations.get(id)
        if (!r) return []
        const decision = decisionOf(id)
        return [{ id, name: r.profile.name, decision, canRespond: answerableBy(r, decision) }]
      }),
      status: e.status,
      revision: e.revision,
      // Without the deleted associations, which no one sees: the next save drops them for good.
      content: visible(e.content, associations),
      createdByName: e.createdByName,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      transitions: e.transitions.filter((t) => v.operator || !t.internal),
      published: e.published && {
        content: visible(e.published.content, associations),
        approvedAt: e.published.approvedAt,
        coOrganizers: credited(e.published, associations),
      },
      coOrganizer,
      // A collaborator prepares drafts; changing an approved event sends it back to PoliNetwork, so only a responsible.
      canEdit: managed
        ? manager && (open || e.status === "approved")
        : (open && !!writer) || (e.status === "approved" && responsible),
      canSubmit: open && (managed ? manager : responsible),
      canWithdraw: e.status === "submitted" && (managed ? manager : responsible),
      // Only once every association answered: publishing without an answer is the Master Admin's bypass (`override`).
      canPublish:
        manager &&
        (open || e.status === "submitted") &&
        organizerDecision !== "declined" &&
        // A deleted association is no longer asked: the next change drops it.
        (!unanswered({ ...e, content: visible(e.content, associations) }).length || !!v.override),
      // Cancelling takes the published version off the calendar's list, marked as cancelled, even during a review.
      canCancel:
        (e.status === "approved" || (!!e.published && e.status !== "cancelled")) && (responsible || v.operator),
      // Its author may delete a draft that never reached the website; a published one, only a responsible.
      canDelete:
        responsible || v.operator || (e.status === "draft" && !e.published && e.createdBy === v.sub && !!writer),
      // The responsibles of the associations a Direttivo's event names propose changes to it with a comment.
      canComment: !!writer || v.operator || (managed && !!proposerOf(e, associations, v)),
      operator: v.operator,
    }
  }

  /** The association whose responsible proposes a change to a Direttivo's event: one it names, once it was sent. */
  function proposerOf(e: CalendarEvent, associations: Map<string, Record>, v: Viewer) {
    if (!byPoliNetwork(e) || !sharedWithCoOrganizers(e)) return undefined
    return coOrganizerIdsOf(e)
      .map((id) => associations.get(id))
      .find((r): r is Record => !!r && responsibleFor(r, v.sub))
  }

  /** The association's events, each with what the viewer sees of it. */
  async function listed(v: Viewer, associationId: string) {
    const associations = await byId()
    const r = associations.get(associationId)
    if (!r || (!v.operator && !represents(r, v.sub))) fail("NOT_FOUND", "Association not found")
    return (await store.events({ associationId })).flatMap((e) => {
      const visibleHere = (e.associationId === associationId && !byPoliNetwork(e)) || sharedWithCoOrganizers(e)
      const shown = visibleHere ? present(e, associations, v) : null
      return shown ? [{ e, shown }] : []
    })
  }

  /** The content without the co-organizers that are gone (deleted associations). */
  function visible(c: EventContent, associations: Map<string, Record>): EventContent {
    return c.coOrganizerIds.every((id) => associations.has(id))
      ? c
      : { ...c, coOrganizerIds: c.coOrganizerIds.filter((id) => associations.has(id)) }
  }

  /** The co-organizers the website names for a published version: those that consented. */
  function credited(p: PublishedEvent, associations: Map<string, Record>) {
    return p.content.coOrganizerIds.flatMap((id) => {
      const r = associations.get(id)
      return r && consents(p.collaborationDecisions[id]) ? [{ id, name: r.profile.name }] : []
    })
  }

  function eventMail(
    e: CalendarEvent,
    owner: Record | null,
    recipient: Recipient,
    outcome: EventOutcome,
    note: string,
    coOrganizerName?: string
  ): Mail {
    const title = e.content.title || "Evento senza titolo"
    const associationName = owner?.profile.name ?? POLINETWORK
    return {
      id: randomUUID(),
      to: recipient.email,
      subject: `${title} — ${associationName}`,
      text: "",
      event: {
        outcome,
        recipientName: recipient.name,
        associationName,
        coOrganizerName,
        ...(byPoliNetwork(e) && owner && { inviterName: POLINETWORK }),
        title,
        note,
        url: outcome === "deleted" ? null : `${dashboardUrl}/dashboard/associations/events/${e.id}`,
      },
    }
  }

  /** Updates reach the author and submitter while they still represent the association, or the Direttivo's members. */
  function notify(
    e: CalendarEvent,
    owner: Record | null,
    v: Viewer,
    outcome: EventOutcome,
    note: string,
    coOrganizerName?: string
  ): Mail[] {
    const recipients = new Map<string, Recipient>()
    if (e.createdByEmail) recipients.set(e.createdBy, { name: e.createdByName, email: e.createdByEmail })
    if (e.submittedBy && e.submittedByEmail)
      recipients.set(e.submittedBy, { name: e.submittedByName, email: e.submittedByEmail })
    if (byPoliNetwork(e) || !owner)
      return [...recipients].flatMap(([sub, recipient]) =>
        sub !== v.sub ? [eventMail(e, owner, recipient, outcome, note, coOrganizerName)] : []
      )
    return [...recipients].flatMap(([sub, recipient]) =>
      sub !== v.sub && represents(owner, sub) ? [eventMail(e, owner, recipient, outcome, note, coOrganizerName)] : []
    )
  }

  /** One invitation per responsible of each invited association, except whoever sent it. */
  function invite(
    e: CalendarEvent,
    owner: Record | null,
    associations: Map<string, Record>,
    submissionId: string,
    v: Viewer,
    only = invitedIds(e)
  ): Mail[] {
    return only.flatMap((id) => {
      const association = associations.get(id)
      if (!association) return []
      return association.members
        .filter((member) => member.active && member.role === "responsible" && member.sub !== v.sub)
        .map((member) => ({
          ...eventMail(
            e,
            owner,
            { name: member.name, email: "" },
            id === e.associationId ? "organizer-invite" : "collaboration-invite",
            "",
            association.profile.name
          ),
          eventInvite: { eventId: e.id, associationId: id, submissionId, recipientSub: member.sub },
        }))
    })
  }

  function draft(
    v: Viewer,
    id: string,
    associationId: string | null,
    managedBy: EventManager,
    content: EventContent
  ): CalendarEvent {
    const now = new Date().toISOString()
    return {
      id,
      associationId,
      managedBy,
      status: "draft",
      revision: 0,
      content,
      collaborationDecisions: {},
      published: null,
      createdBy: v.sub,
      createdByName: v.name,
      createdByEmail: v.email ?? "",
      submittedBy: null,
      submissionId: null,
      submittedRevision: null,
      submittedByName: "",
      submittedByEmail: "",
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      transitions: [
        {
          id: randomUUID(),
          kind: "transition",
          from: null,
          to: "draft",
          at: now,
          actorName: v.name,
          note: "",
          internal: false,
        },
      ],
    }
  }

  return {
    async list(v: Viewer, associationId: string) {
      return (await listed(v, associationId)).map(({ shown }) => shown)
    },
    /** `list` for Home, with whether the website names each event's organizer, as the backend's `forHome`. */
    async forHome(v: Viewer, associationId: string) {
      return (await listed(v, associationId)).map(({ e, shown }) => ({
        ...shown,
        organizerNamed: !organizerDeclinedOnline(e),
      }))
    },
    async queue(v: Viewer, status?: EventStatus) {
      if (!v.operator) fail("FORBIDDEN", "PoliNetwork approval is required")
      const associations = await byId()
      return (await store.events({ status })).flatMap((e) => present(e, associations, v) ?? [])
    },
    async get(v: Viewer, id: string) {
      const e = await store.event(id)
      const shown = e && present(e, await byId(), v)
      if (!shown) fail("NOT_FOUND", "Event not found")
      return shown
    },
    /** Whether the viewer may propose events, and so upload a poster, for this association. */
    async canPropose(v: Viewer, associationId: string) {
      const r = await registry.get(associationId)
      return r?.status === "active" && !!represents(r, v.sub)
    },
    async create(v: Viewer, input: z.infer<typeof eventCreateSchema>) {
      const associations = await byId()
      return store.create(input.id, input.associationId, v.sub, (owner, replay) => {
        if (owner?.status !== "active" || !represents(owner, v.sub))
          fail("FORBIDDEN", "Only the representatives of an active association can propose an event")
        if (!replay) check(input.content, owner.id, associations, false, isUpload)
        return draft(v, input.id, owner.id, "association", input.content)
      })
    },
    /** The Direttivo's own event, organized by PoliNetwork or by an active association that will be asked to confirm. */
    async createAsPoliNetwork(v: Viewer, input: z.infer<typeof eventCreateAsPoliNetworkSchema>) {
      if (!v.operator) fail("FORBIDDEN", "PoliNetwork approval is required")
      const associations = await byId()
      return store.create(input.id, input.associationId, v.sub, (owner, replay) => {
        // A retry finds the event it made, even if the organizer has changed since.
        if (!replay && input.associationId && (owner?.status !== "active" || !owner.registered))
          fail("BAD_REQUEST", "Choose an active association as the organizer")
        if (!replay) check(input.content, input.associationId, associations, false, isUpload)
        return draft(v, input.id, input.associationId, "polinetwork", input.content)
      })
    },
    /**
     * After a merge of associations, for each moved event still waiting for answers: invites the destination's
     * responsibles when it now waits for the destination's answer in place of the source's (see
     * `moveEventAndInvitation`), and publishes a Direttivo's event the merge left with every answer a confirmation, as
     * the last confirmation would have. An event deleted since is skipped; any other failure is reported once the others
     * are done.
     */
    async afterMerge(v: Viewer, destinationId: string, moved: MovedEvent[]) {
      let failure: unknown
      for (const { id, invite: inviteDestination } of moved)
        try {
          await store.change(id, v.sub, [destinationId], (e, locked) => {
            dropDeleted(e, locked)
            const associations = withoutDeleted(locked)
            const owner = e.associationId ? associations.get(e.associationId) : null
            if (owner === undefined || e.status !== "submitted" || !e.submissionId) return []
            if (inviteDestination && invitedIds(e).includes(destinationId) && !e.collaborationDecisions[destinationId])
              return invite(e, owner, associations, e.submissionId, v, [destinationId])
            if (
              byPoliNetwork(e) &&
              invitedIds(e).every((id) => consents(e.collaborationDecisions[id])) &&
              endOf(e.content) >= Date.now() &&
              (!owner || owner.status === "active")
            ) {
              const now = new Date().toISOString()
              e.transitions.push({
                id: randomUUID(),
                kind: "transition",
                from: e.status,
                to: "approved",
                at: now,
                actorName: POLINETWORK,
                note: "Pubblicato dopo la conferma di tutte le associazioni.",
                internal: false,
              })
              e.status = "approved"
              e.published = {
                content: structuredClone(e.content),
                collaborationDecisions: { ...e.collaborationDecisions },
                approvedAt: now,
              }
              e.revision++
              e.updatedAt = now
            }
            return []
          })
        } catch (error) {
          console.error("[agent] Unione: evento non aggiornato", id, error)
          if (!(error instanceof TRPCError && error.code === "NOT_FOUND")) failure ??= error
        }
      if (failure) throw failure
    },
    async command(v: Viewer, c: EventCommand) {
      await store.change(c.id, v.sub, c.action === "save" ? c.content.coOrganizerIds : [], (e, locked) => {
        const gone = dropDeleted(e, locked)
        if (gone.size && c.action === "save")
          c.content = { ...c.content, coOrganizerIds: c.content.coOrganizerIds.filter((id) => !gone.has(id)) }
        const associations = withoutDeleted(locked)
        const owner = e.associationId ? associations.get(e.associationId) : null
        if (owner === undefined) fail("NOT_FOUND", "Association not found")
        const managed = byPoliNetwork(e)
        const view = present(e, associations, v)
        if (!view) fail("NOT_FOUND", "Event not found")
        if (view.coOrganizer && c.action !== "respondCollaboration" && c.action !== "comment" && !v.operator)
          fail("FORBIDDEN", "Only the owner association can change the event")
        // Two co-organizers answering at once both succeed; anything else needs the event as the viewer last saw it.
        if (
          e.revision !== c.revision &&
          !(c.action === "respondCollaboration" && withinCurrentSubmission(e, c.revision))
        )
          fail("CONFLICT", "The event changed. Reload before continuing.")
        const now = new Date().toISOString()
        const record = (
          to: EventStatus | null,
          note: string,
          internal = false,
          kind?: "deleted" | "collaboration" | "restored",
          actorName = v.name
        ) => {
          const id = randomUUID()
          e.transitions.push({
            id,
            kind: kind ?? (to ? "transition" : "comment"),
            from: to || kind === "deleted" ? e.status : null,
            to,
            at: now,
            actorName,
            note,
            internal,
          })
          if (to) e.status = to
          return id
        }
        const publish = (note: string, actorName = v.name) => {
          record("approved", note, false, undefined, actorName)
          e.published = {
            content: structuredClone(e.content),
            collaborationDecisions: { ...e.collaborationDecisions },
            approvedAt: now,
          }
        }
        const ready = (complete: "upcoming" | "unfinished") => {
          check(e.content, owner?.id ?? null, associations, complete, isUpload, e.content.poster)
          if (managed && owner && (owner.status !== "active" || !owner.registered))
            fail("BAD_REQUEST", "The organizing association is no longer active")
          e.submittedBy = v.sub
          e.submittedByName = v.name
          e.submittedByEmail = v.email ?? ""
        }
        /** Every association asked must have someone to answer: an active responsible. */
        const answerable = (ids: string[]) => {
          if (ids.some((id) => !associations.get(id)?.members.some((m) => m.active && m.role === "responsible")))
            fail(
              "BAD_REQUEST",
              managed &&
                owner &&
                ids.includes(owner.id) &&
                !owner.members.some((m) => m.active && m.role === "responsible")
                ? "The organizing association needs an active responsible"
                : "Each co-organizer needs an active responsible"
            )
        }
        const submit = (complete: "upcoming" | "unfinished") => {
          ready(complete)
          answerable(invitedIds(e))
          e.collaborationDecisions = {}
          if (managed && !invitedIds(e).length) {
            publish("")
            return []
          }
          e.submissionId = record("submitted", "")
          e.submittedRevision = e.revision + 1
          return invite(e, owner, associations, e.submissionId, v)
        }
        /**
         * A change to the Direttivo's published event that names an association not asked yet: only the new ones are
         * asked, the others' answers stand, and the version on the website stays until the last confirmation.
         */
        const askNew = (complete: "upcoming" | "unfinished") => {
          ready(complete)
          const pending = unanswered(e)
          answerable(pending)
          const invited = new Set(invitedIds(e))
          e.collaborationDecisions = Object.fromEntries(
            Object.entries(e.collaborationDecisions).filter(([id, decision]) => invited.has(id) && decision)
          )
          e.submissionId = record("submitted", "")
          e.submittedRevision = e.revision + 1
          return invite(e, owner, associations, e.submissionId, v, pending)
        }
        /**
         * The Direttivo publishes its own event at once, emailing no one, once every association asked has answered:
         * those that declined are not credited, and an organizer that declined stops it. Publishing without an answer,
         * crediting an association all the same (`polinetwork`), is the Master Admin's bypass for extreme cases.
         */
        const publishNow = (complete: "upcoming" | "unfinished") => {
          ready(complete)
          if (endOf(e.content) < Date.now()) fail("CONFLICT", "The event is already over")
          if (owner && e.collaborationDecisions[owner.id] === "declined")
            fail("CONFLICT", "The organizing association declined the event")
          const pending = unanswered(e)
          if (pending.length && !v.override)
            fail("FORBIDDEN", "Every association must answer before the event is published")
          for (const id of pending) e.collaborationDecisions[id] = "polinetwork"
          publish(pending.length ? "Pubblicato senza attendere la risposta di tutte le associazioni." : "")
        }
        /** Back to the version on the website: a refused change, or a cancellation during a review. */
        const restorePublished = () => {
          if (!e.published) return
          e.content = structuredClone(e.published.content)
          e.collaborationDecisions = { ...e.published.collaborationDecisions }
        }
        const decide = () => {
          if (!v.operator) fail("FORBIDDEN", "PoliNetwork approval is required")
          if (e.status !== "submitted") fail("CONFLICT", "The event is not awaiting review")
        }
        let mail: Mail[] = []
        switch (c.action) {
          case "save":
            if (!view.canEdit) fail("FORBIDDEN", "You cannot edit this event")
            check(c.content, owner?.id ?? null, associations, false, isUpload, e.content.poster)
            e.content = c.content
            // An association the Direttivo's event no longer names loses its answer: named again, it is asked again.
            if (managed) {
              const invited = new Set(invitedIds(e))
              e.collaborationDecisions = Object.fromEntries(
                Object.entries(e.collaborationDecisions).filter(([id]) => invited.has(id))
              )
            }
            // A change to a published event goes back to PoliNetwork; the approved version stays on the website until
            // the change is approved. It may be running already: a venue can still be corrected until it is over.
            // The Direttivo's own event is not reviewed: its change goes online at once, without asking again those that
            // already answered. An association it newly names is asked first.
            if (e.status === "approved") {
              if (!managed) mail = submit("unfinished")
              else if (unanswered(e).length) mail = askNew("unfinished")
              else publishNow("unfinished")
            }
            break
          case "submit":
            if (!view.canSubmit) fail("FORBIDDEN", "Only a responsible can send the event to PoliNetwork")
            mail = submit(e.published ? "unfinished" : "upcoming")
            break
          case "respondCollaboration": {
            const association = associations.get(c.associationId)
            const invited = invitedIds(e).includes(c.associationId)
            const credited = creditedWithoutAnswer(e, c.associationId)
            if (!association || !(invited || credited) || !responsibleFor(association, v.sub))
              fail("FORBIDDEN", "Only a responsible of the invited association can respond")
            const before = e.collaborationDecisions[c.associationId] ?? (credited ? "polinetwork" : null)
            if (!credited && !canAnswer(e, before)) fail("CONFLICT", "The collaboration invitation is no longer open")
            const decision = c.accept ? "confirmed" : "declined"
            // As the backend: the version being prepared records it only if it still names the association.
            if (invited) e.collaborationDecisions[c.associationId] = decision
            if (credited && e.published)
              e.published = {
                ...e.published,
                collaborationDecisions: { ...e.published.collaborationDecisions, [c.associationId]: decision },
              }
            const name = association.profile.name
            const organizer = managed && c.associationId === e.associationId
            record(
              null,
              organizer
                ? c.accept
                  ? `${name} ha confermato l’evento come organizzatrice.`
                  : `${name} ha rifiutato l’evento come organizzatrice.`
                : c.accept
                  ? `${name} ha confermato la collaborazione.`
                  : `${name} ha rifiutato la collaborazione.`,
              false,
              "collaboration"
            )
            mail = notify(e, owner, v, c.accept ? "collaboration-confirmed" : "collaboration-declined", "", name)
            if (
              managed &&
              e.status === "submitted" &&
              invitedIds(e).every((id) => consents(e.collaborationDecisions[id])) &&
              endOf(e.content) >= Date.now() &&
              (!owner || owner.status === "active")
            )
              publish("Pubblicato dopo la conferma di tutte le associazioni.", POLINETWORK)
            break
          }
          case "publish":
            // `canPublish` also waits for the answers; `publishNow` says which one is missing.
            if (!managed || !v.operator || !["draft", "changes_requested", "submitted"].includes(e.status))
              fail("FORBIDDEN", "Only PoliNetwork publishes its own events directly")
            // Once the invitations are out it may go online until it is over, as the last confirmation would publish it;
            // straight from a draft it must not have started.
            publishNow(e.published || e.status === "submitted" ? "unfinished" : "upcoming")
            break
          case "withdraw":
            if (!view.canWithdraw) fail("FORBIDDEN", "You cannot withdraw this event")
            // The Direttivo's event keeps the refusals, so that publishing it does not credit them: only sending it
            // again asks those associations anew.
            e.collaborationDecisions = managed
              ? Object.fromEntries(Object.entries(e.collaborationDecisions).filter(([, d]) => d === "declined"))
              : {}
            record("draft", "")
            break
          case "changes":
            decide()
            if (managed)
              fail("CONFLICT", "The Direttivo's own events are not reviewed: withdraw the event to change it")
            e.collaborationDecisions = {}
            record("changes_requested", c.note)
            mail = notify(e, owner, v, "changes", c.note)
            break
          case "approve":
            decide()
            if (managed) fail("CONFLICT", "The Direttivo's own events are not reviewed: publish the event directly")
            if (owner && owner.status !== "active") fail("CONFLICT", "Reactivate the association before approving")
            // It may have waited in the queue past its start: it can still go on the website until it is over.
            if (endOf(e.content) < Date.now()) fail("CONFLICT", "The event is already over")
            if (!e.content.coOrganizerIds.every((id) => consents(e.collaborationDecisions[id]))) {
              // A precaution for PoliNetwork: those who have not confirmed are then not credited on the website.
              if (!c.overrideConsent) fail("CONFLICT", "All co-organizers must confirm before publication")
              if (!c.note)
                fail("BAD_REQUEST", "Explain why the event is published without every co-organizer's confirmation")
            }
            publish(c.note)
            mail = notify(e, owner, v, "approved", c.note)
            break
          case "reject":
            decide()
            if (managed) fail("CONFLICT", "The Direttivo's own events are not reviewed: withdraw or delete the event")
            if (e.published) {
              // A change to a published event is refused: the approved version, still on the website, comes back.
              restorePublished()
              record("approved", c.note, false, "restored")
              mail = notify(e, owner, v, "update-rejected", c.note)
            } else {
              record("rejected", c.note)
              mail = notify(e, owner, v, "rejected", c.note)
            }
            break
          case "cancel":
            if (!view.canCancel) fail("FORBIDDEN", "You cannot cancel this event")
            // What is cancelled is the version on the website; a change being prepared or reviewed is dropped.
            restorePublished()
            record("cancelled", c.note)
            if (v.operator && !managed) mail = notify(e, owner, v, "cancelled", c.note)
            break
          case "delete":
            if (!view.canDelete) fail("FORBIDDEN", "You cannot delete this event")
            // The history keeps who deleted it and why, though no one sees the event any more.
            record(null, c.note, false, "deleted")
            e.deletedAt = now
            if (v.operator && !managed) mail = notify(e, owner, v, "deleted", c.note)
            break
          case "comment":
            if (!view.canComment) fail("FORBIDDEN", "You cannot comment on this event")
            record(null, c.note, v.operator && c.internal)
            if (v.operator && !c.internal && !managed) mail = notify(e, owner, v, "comment", c.note)
            // An association's proposal reaches the Direttivo members who created and sent the event.
            if (!v.operator && managed && view.coOrganizer)
              mail = notify(e, owner, v, "change-proposal", c.note, proposerOf(e, associations, v)?.profile.name)
            break
        }
        e.revision++
        e.updatedAt = now
        return mail
      })
      return { id: c.id }
    },
  }
}

/** The in-memory store: soonest first, undated last, like the backend's query. */
export function memoryEventStore(registry: { get(id: string): Promise<Record | null> }, seed: CalendarEvent[] = []) {
  const events = new Map(seed.map((e) => [e.id, e]))
  const startsAt = (e: CalendarEvent) =>
    e.content.startsAt ? Date.parse(e.content.startsAt) : Number.POSITIVE_INFINITY
  const store: EventStore = {
    async events({ associationId, status }) {
      return structuredClone(
        [...events.values()]
          .filter(
            (e) =>
              !e.deletedAt &&
              (!associationId ||
                e.associationId === associationId ||
                e.content.coOrganizerIds.includes(associationId) ||
                !!e.published?.content.coOrganizerIds.includes(associationId)) &&
              (!status || e.status === status)
          )
          .sort((a, b) => startsAt(a) - startsAt(b) || a.createdAt.localeCompare(b.createdAt))
      )
    },
    async event(id) {
      const e = events.get(id)
      return e && !e.deletedAt ? structuredClone(e) : null
    },
    async create(id, associationId, actor, operation) {
      const owner = associationId ? await registry.get(associationId) : null
      if (associationId && !owner) fail("NOT_FOUND", "Association not found")
      // A retry finds the saved event before the content is checked again, as in the backend.
      const existing = events.get(id)
      const e = operation(owner, !!existing)
      if (existing) {
        if (
          existing.associationId !== associationId ||
          existing.createdBy !== actor ||
          existing.managedBy !== e.managedBy ||
          existing.deletedAt
        )
          fail("CONFLICT", "This event ID is already in use. Reload and try again.")
        // A retry that carries other content would lose it silently: the event was saved, but not with these changes.
        if (!isDeepStrictEqual(existing.content, e.content))
          fail("CONFLICT", "The event was already saved. Reload it before changing it.")
        return { id: e.id, replayed: true }
      }
      events.set(e.id, structuredClone(e))
      return { id: e.id, replayed: false }
    },
    async change(id, _actor, additionalAssociationIds, operation) {
      const stored = events.get(id)
      if (!stored || stored.deletedAt) fail("NOT_FOUND", "Event not found")
      const next = structuredClone(stored)
      const ids = [
        ...new Set([
          ...(stored.associationId ? [stored.associationId] : []),
          ...stored.content.coOrganizerIds,
          ...(stored.published?.content.coOrganizerIds ?? []),
          ...additionalAssociationIds,
        ]),
      ]
      const records = await Promise.all(ids.map((associationId) => registry.get(associationId)))
      const associations = new Map(records.flatMap((record) => (record ? [[record.id, record]] : [])))
      const mail = operation(next, associations)
      if (events.get(id) !== stored) fail("CONFLICT", "The event changed. Reload before continuing.")
      events.set(id, next)
      for (const message of mail) console.info("[agent] Mail eventi:", message.event?.outcome, message.subject)
    },
  }
  return Object.assign(store, {
    /**
     * A merge of associations moves their events (`moveEventAndInvitation`), as the backend does in its transaction, and
     * says which ones moved and which now wait for the destination's answer.
     */
    moveAssociation(from: string, into: string): MovedEvent[] {
      const moved: MovedEvent[] = []
      for (const [id, stored] of events) {
        // A copy replaces the stored event, so that a change that read it before the merge is refused as stale.
        const e = structuredClone(stored)
        const { changed, invite } = moveEventAndInvitation(e, from, into)
        if (!changed) continue
        e.revision++
        // An answer from a page opened before the merge is refused too: the merge may have changed who is asked.
        if (e.status === "submitted") e.submittedRevision = e.revision
        events.set(id, e)
        const waiting = e.status === "submitted" && !e.deletedAt
        moved.push({ id: e.id, invite: invite && waiting, waiting })
      }
      return moved
    },
  })
}
