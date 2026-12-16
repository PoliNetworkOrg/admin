// Agent mode only: the guided handover's rules (backend#246), apart from the registry's commands so that tests can read
// them one by one. Keep them in sync with the backend, like `portal.contract.ts`.

import type { Contact, Handover, HandoverChecklist, Member, Request } from "./portal.contract.ts"

/** An open event or promotion request, as the checklist links it. */
export type OpenWorkItem = { id: string; title: string; status: string }
/** The association's events and promotion requests, which the registry doesn't hold: the fake reads them apart. */
export type OpenWork = { events: OpenWorkItem[]; promotions: OpenWorkItem[] }
export const NO_OPEN_WORK: OpenWork = { events: [], promotions: [] }
/** Events not over yet: not sent, sent, or sent back. */
export const OPEN_EVENT_STATUSES: readonly string[] = ["draft", "submitted", "changes_requested"]
/** Promotion requests not published, and not closed either. */
export const OPEN_PROMOTION_STATUSES: readonly string[] = [
  "draft",
  "submitted",
  "changes_requested",
  "approved",
  "scheduled",
]

const awaitingDecision = (q: Request) => q.status === "submitted" || q.status === "changes"
const activeResponsible = (members: readonly Member[], sub: string) =>
  members.some((m) => m.active && m.role === "responsible" && m.sub === sub)

/** A contact the outgoing responsible reviews: linked to them, or naming a person or a phone number. */
export const isPersonalContact = (contact: Contact, outgoingSub: string) =>
  contact.linkedSub === outgoingSub || !!contact.name.trim() || !!contact.phone.trim()

/** Another active responsible, who can carry on once the outgoing one completes and, maybe, leaves. */
export const successorReady = (members: readonly Member[], outgoingSub: string) =>
  members.some((m) => m.active && m.role === "responsible" && m.sub !== outgoingSub)

/**
 * The requests that would make someone responsible, still waiting: an invitation, an access request or a role change
 * proposed for an active collaborator.
 */
export function pendingSuccessors(requests: readonly Request[], outgoingSub: string) {
  return requests
    .filter(
      (q) =>
        (q.kind === "access" || q.kind === "membership") &&
        awaitingDecision(q) &&
        q.role === "responsible" &&
        !q.remove &&
        q.targetSub !== outgoingSub
    )
    .map((q) => ({
      requestId: q.id,
      kind:
        q.kind === "access"
          ? ("access" as const)
          : q.membershipSource === "invite"
            ? ("invitation" as const)
            : ("role" as const),
      name: q.targetName || q.email || q.byName,
      status: q.status,
      accepted: q.accepted,
    }))
}

/**
 * What `handoverChecklist` says, for the outgoing responsible: `contacts` are every contact of the association (the
 * working profile's public ones, then the others), `profileRequests` its open profile proposals.
 */
export function handoverChecklist(
  h: Handover,
  members: readonly Member[],
  requests: readonly Request[],
  contacts: readonly Contact[],
  work: OpenWork
): HandoverChecklist {
  return {
    successorReady: successorReady(members, h.outgoingSub),
    pendingSuccessors: pendingSuccessors(requests, h.outgoingSub),
    personalContacts: contacts.filter((c) => isPersonalContact(c, h.outgoingSub)).map((c) => c.id),
    openItems: {
      profileRequests: requests
        .filter((q) => q.kind === "content" && ["draft", "changes", "submitted"].includes(q.status))
        .map((q) => ({ id: q.id, title: q.profile?.name ?? "", status: q.status })),
      events: work.events.filter((e) => OPEN_EVENT_STATUSES.includes(e.status)),
      promotions: work.promotions.filter((p) => OPEN_PROMOTION_STATUSES.includes(p.status)),
    },
  }
}

/**
 * Why `contacts` can't be confirmed now, or null: a personal contact is still stale (linked to someone who no longer
 * represents the association), or the personal contacts are no longer the ones the client showed.
 */
export function contactsRefusal(personal: readonly (Contact & { stale: boolean })[], shown: readonly string[]) {
  if (personal.some((c) => c.stale)) return "Update the stale contacts before confirming the handover"
  const ids = new Set(personal.map((c) => c.id))
  const seen = new Set(shown.map((id) => id.toLowerCase()))
  if (ids.size !== seen.size || [...ids].some((id) => !seen.has(id)))
    return "The contacts changed. Review them again before confirming."
  return null
}

/** Why the outgoing responsible can't complete it now, or null. */
export function completeRefusal(h: Handover, members: readonly Member[]) {
  if (!successorReady(members, h.outgoingSub)) return "Get a new responsible approved before completing the handover"
  if (!h.contactsConfirmedAt || !h.openItemsReviewedAt) return "Confirm both steps before completing the handover"
  return null
}

/**
 * A handover closes by itself once its outgoing responsible no longer is one (left, revoked, removed, made a
 * collaborator, merged away), or the association is archived or deleted.
 */
export const handoverEnded = (
  r: { status: string; deletedAt?: string; members: readonly Member[] },
  h: Pick<Handover, "outgoingSub">
) => !!r.deletedAt || r.status === "archived" || !activeResponsible(r.members, h.outgoingSub)
