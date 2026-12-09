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
  EventStatus,
  EventTransition,
  eventCreateSchema,
} from "./portal.contract"
import type { Mail as AssociationMail, Record, Viewer } from "./portal.fake-service.server"

type Mail = AssociationMail & { event?: EventNotice; eventInvite?: EventInvite }

export type EventCollaborationDecisions = { [associationId: string]: EventCollaborationDecision | undefined }
/** The version on the website: PoliNetwork's last approval, with the co-organizers' answers at that time. */
export type PublishedEvent = {
  content: EventContent
  collaborationDecisions: EventCollaborationDecisions
  approvedAt: string
}

/** An association's calendar event. Deleted events are kept, with `deletedAt`, but no one sees them any more. */
export type CalendarEvent = {
  id: string
  associationId: string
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
   * between the check and the write. `replayed` when an event with that ID already exists for the same author.
   */
  create(
    associationId: string,
    actor: string,
    operation: (owner: Record) => CalendarEvent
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
  | "collaboration-confirmed"
  | "collaboration-declined"
export type EventInvite = { eventId: string; associationId: string; submissionId: string; recipientSub: string }
type Recipient = { name: string; email: string }
export type EventNotice = {
  outcome: EventOutcome
  recipientName: string
  associationName: string
  coOrganizerName?: string
  title: string
  note: string
  url: string | null
}

function fail(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST", message: string): never {
  throw new TRPCError({ code, message })
}

/** An approved representation of an association that is not archived; changing events also needs it to be active. */
const represents = (r: Record, sub: string) =>
  r.status !== "archived" ? r.members.find((m) => m.sub === sub && m.active) : undefined
const responsibleFor = (r: Record, sub: string) => r.status === "active" && represents(r, sub)?.role === "responsible"
/** A confirmation, or a co-organizer added before they were asked. */
const consents = (decision: EventCollaborationDecision | undefined) => decision === "confirmed" || decision === "legacy"
/**
 * Co-organizers see an event, read-only, once it has been sent to PoliNetwork: from then on in every status, including
 * a later draft or a change PoliNetwork asked for. A first draft stays the owner's.
 */
const sharedWithCoOrganizers = (e: CalendarEvent) => e.transitions.some((t) => t.to === "submitted")
/** Invited to the version being prepared, or credited on the website's. */
const coOrganizerIdsOf = (e: CalendarEvent) => [
  ...new Set([...e.content.coOrganizerIds, ...(e.published?.content.coOrganizerIds ?? [])]),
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
 * Drafts may be incomplete; what goes to PoliNetwork must be complete and in the future (`upcoming`). A change to an
 * approved event may come while it is running, so it only has to be not over yet (`unfinished`).
 */
function check(
  c: EventContent,
  ownerId: string,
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
  const byId = async () => new Map((await registry.list()).map((r) => [r.id, r]))

  function present(e: CalendarEvent, associations: Map<string, Record>, v: Viewer) {
    const owner = associations.get(e.associationId)
    if (!owner) return null
    const member = represents(owner, v.sub)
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
    const writer = owner.status === "active" ? member : undefined
    const responsible = writer?.role === "responsible"
    const open = e.status === "draft" || e.status === "changes_requested"
    return {
      id: e.id,
      associationId: e.associationId,
      associationName: owner.profile.name,
      coOrganizers: e.content.coOrganizerIds.flatMap((id) => {
        const r = associations.get(id)
        if (!r) return []
        const decision = e.collaborationDecisions[id] ?? null
        return [
          {
            id,
            name: r.profile.name,
            decision,
            canRespond: e.status === "submitted" && !decision && responsibleFor(r, v.sub),
          },
        ]
      }),
      status: e.status,
      revision: e.revision,
      content: e.content,
      createdByName: e.createdByName,
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      transitions: e.transitions.filter((t) => v.operator || !t.internal),
      published: e.published && {
        content: e.published.content,
        approvedAt: e.published.approvedAt,
        coOrganizers: credited(e.published, associations),
      },
      coOrganizer,
      // A collaborator prepares drafts; changing an approved event sends it back to PoliNetwork, so only a responsible.
      canEdit: (open && !!writer) || (e.status === "approved" && responsible),
      canSubmit: open && responsible,
      canWithdraw: e.status === "submitted" && responsible,
      // Cancelling takes the published version off the calendar's list, marked as cancelled, even during a review.
      canCancel:
        (e.status === "approved" || (!!e.published && e.status !== "cancelled")) && (responsible || v.operator),
      canDelete: responsible || v.operator || (e.status === "draft" && e.createdBy === v.sub && !!writer),
      canComment: !!writer || v.operator,
      operator: v.operator,
    }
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
    owner: Record,
    recipient: Recipient,
    outcome: EventOutcome,
    note: string,
    coOrganizerName?: string
  ): Mail {
    const title = e.content.title || "Evento senza titolo"
    return {
      id: randomUUID(),
      to: recipient.email,
      subject: `${title} — ${owner.profile.name}`,
      text: "",
      event: {
        outcome,
        recipientName: recipient.name,
        associationName: owner.profile.name,
        coOrganizerName,
        title,
        note,
        url: outcome === "deleted" ? null : `${dashboardUrl}/dashboard/associations/events/${e.id}`,
      },
    }
  }

  /** Updates reach the author and submitter while they still represent the association. */
  function notify(
    e: CalendarEvent,
    owner: Record,
    v: Viewer,
    outcome: EventOutcome,
    note: string,
    coOrganizerName?: string
  ): Mail[] {
    const recipients = new Map<string, Recipient>()
    if (e.createdByEmail) recipients.set(e.createdBy, { name: e.createdByName, email: e.createdByEmail })
    if (e.submittedBy && e.submittedByEmail)
      recipients.set(e.submittedBy, { name: e.submittedByName, email: e.submittedByEmail })
    return [...recipients].flatMap(([sub, recipient]) =>
      sub !== v.sub && represents(owner, sub) ? [eventMail(e, owner, recipient, outcome, note, coOrganizerName)] : []
    )
  }

  /** One invitation per responsible of each co-organizer, except whoever sent it: they answer from the event's page. */
  function invite(
    e: CalendarEvent,
    owner: Record,
    associations: Map<string, Record>,
    submissionId: string,
    v: Viewer
  ): Mail[] {
    return e.content.coOrganizerIds.flatMap((id) => {
      const association = associations.get(id)
      if (!association) return []
      return association.members
        .filter((member) => member.active && member.role === "responsible" && member.sub !== v.sub)
        .map((member) => ({
          ...eventMail(
            e,
            owner,
            { name: member.name, email: "" },
            "collaboration-invite",
            "",
            association.profile.name
          ),
          eventInvite: { eventId: e.id, associationId: id, submissionId, recipientSub: member.sub },
        }))
    })
  }

  return {
    async list(v: Viewer, associationId: string) {
      const associations = await byId()
      const r = associations.get(associationId)
      if (!r || (!v.operator && !represents(r, v.sub))) fail("NOT_FOUND", "Association not found")
      return (await store.events({ associationId })).flatMap((e) =>
        e.associationId === associationId || sharedWithCoOrganizers(e) ? (present(e, associations, v) ?? []) : []
      )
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
      return store.create(input.associationId, v.sub, (owner) => {
        if (owner.status !== "active" || !represents(owner, v.sub))
          fail("FORBIDDEN", "Only the representatives of an active association can propose an event")
        check(input.content, owner.id, associations, false, isUpload)
        const now = new Date().toISOString()
        return {
          id: input.id,
          associationId: owner.id,
          status: "draft",
          revision: 0,
          content: input.content,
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
      })
    },
    async command(v: Viewer, c: EventCommand) {
      await store.change(c.id, v.sub, c.action === "save" ? c.content.coOrganizerIds : [], (e, associations) => {
        const owner = associations.get(e.associationId)
        if (!owner) fail("NOT_FOUND", "Association not found")
        const view = present(e, associations, v)
        if (!view) fail("NOT_FOUND", "Event not found")
        if (view.coOrganizer && c.action !== "respondCollaboration" && !v.operator)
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
          kind?: "deleted" | "collaboration" | "restored"
        ) => {
          const id = randomUUID()
          e.transitions.push({
            id,
            kind: kind ?? (to ? "transition" : "comment"),
            from: to || kind === "deleted" ? e.status : null,
            to,
            at: now,
            actorName: v.name,
            note,
            internal,
          })
          if (to) e.status = to
          return id
        }
        const submit = (complete: "upcoming" | "unfinished") => {
          check(e.content, owner.id, associations, complete, isUpload, e.content.poster)
          if (
            e.content.coOrganizerIds.some(
              (id) => !associations.get(id)?.members.some((m) => m.active && m.role === "responsible")
            )
          )
            fail("BAD_REQUEST", "Each co-organizer needs an active responsible")
          e.submittedBy = v.sub
          e.submittedByName = v.name
          e.submittedByEmail = v.email ?? ""
          e.collaborationDecisions = {}
          e.submissionId = record("submitted", "")
          e.submittedRevision = e.revision + 1
          return invite(e, owner, associations, e.submissionId, v)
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
            check(c.content, owner.id, associations, false, isUpload, e.content.poster)
            e.content = c.content
            // A change to a published event goes back to PoliNetwork; the approved version stays on the website until
            // the change is approved. It may be running already: a venue can still be corrected until it is over.
            if (e.status === "approved") mail = submit("unfinished")
            break
          case "submit":
            if (!view.canSubmit) fail("FORBIDDEN", "Only a responsible can send the event to PoliNetwork")
            mail = submit(e.published ? "unfinished" : "upcoming")
            break
          case "respondCollaboration": {
            const association = associations.get(c.associationId)
            if (
              !association ||
              !e.content.coOrganizerIds.includes(c.associationId) ||
              !responsibleFor(association, v.sub)
            )
              fail("FORBIDDEN", "Only a responsible of the invited association can respond")
            if (e.status !== "submitted" || e.collaborationDecisions[c.associationId])
              fail("CONFLICT", "The collaboration invitation is no longer open")
            e.collaborationDecisions[c.associationId] = c.accept ? "confirmed" : "declined"
            const name = association.profile.name
            record(
              null,
              c.accept ? `${name} ha confermato la collaborazione.` : `${name} ha rifiutato la collaborazione.`,
              false,
              "collaboration"
            )
            mail = notify(e, owner, v, c.accept ? "collaboration-confirmed" : "collaboration-declined", "", name)
            break
          }
          case "withdraw":
            if (!view.canWithdraw) fail("FORBIDDEN", "You cannot withdraw this event")
            e.collaborationDecisions = {}
            record("draft", "")
            break
          case "changes":
            decide()
            e.collaborationDecisions = {}
            record("changes_requested", c.note)
            mail = notify(e, owner, v, "changes", c.note)
            break
          case "approve":
            decide()
            if (owner.status !== "active") fail("CONFLICT", "Reactivate the association before approving")
            // It may have waited in the queue past its start: it can still go on the website until it is over.
            if (endOf(e.content) < Date.now()) fail("CONFLICT", "The event is already over")
            if (!e.content.coOrganizerIds.every((id) => consents(e.collaborationDecisions[id]))) {
              // A precaution for PoliNetwork: those who have not confirmed are then not credited on the website.
              if (!c.overrideConsent) fail("CONFLICT", "All co-organizers must confirm before publication")
              if (!c.note)
                fail("BAD_REQUEST", "Explain why the event is published without every co-organizer's confirmation")
            }
            record("approved", c.note)
            e.published = {
              content: structuredClone(e.content),
              collaborationDecisions: { ...e.collaborationDecisions },
              approvedAt: now,
            }
            mail = notify(e, owner, v, "approved", c.note)
            break
          case "reject":
            decide()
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
            if (v.operator) mail = notify(e, owner, v, "cancelled", c.note)
            break
          case "delete":
            if (!view.canDelete) fail("FORBIDDEN", "You cannot delete this event")
            // The history keeps who deleted it and why, though no one sees the event any more.
            record(null, c.note, false, "deleted")
            e.deletedAt = now
            if (v.operator) mail = notify(e, owner, v, "deleted", c.note)
            break
          case "comment":
            if (!view.canComment) fail("FORBIDDEN", "You cannot comment on this event")
            record(null, c.note, v.operator && c.internal)
            if (v.operator && !c.internal) mail = notify(e, owner, v, "comment", c.note)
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
    async create(associationId, actor, operation) {
      const owner = await registry.get(associationId)
      if (!owner) fail("NOT_FOUND", "Association not found")
      const e = operation(owner)
      const existing = events.get(e.id)
      if (existing) {
        if (existing.associationId !== associationId || existing.createdBy !== actor || existing.deletedAt)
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
          stored.associationId,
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
  return store
}
