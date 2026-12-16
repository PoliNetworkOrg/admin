// The guided handover (backend#246), without React: who sees what, the steps' state, the open work's links and the
// history's wording. `portal-handover-card.tsx` renders it; `tests/association-handover.test.mjs` checks it.

import { z } from "zod"

import type { ContactRow } from "./portal-association-contacts.ts"
import type { Contact, Detail, HandoverChecklist, Member } from "./portal.contract.ts"

/**
 * What the viewer sees of the handover on Referenti: `start` the button (an active responsible, none in progress),
 * `outgoing` the guided card, `responsible` the read-only notice, `operator` the Direttivo's notice (it closes a stuck
 * one from Gestione); null nothing, as for collaborators, who never see the controls.
 */
export type HandoverView = "start" | "outgoing" | "responsible" | "operator" | null

export function handoverView(
  a: Pick<Detail, "role" | "operator" | "registered" | "status" | "deletedAt" | "handover">,
  sub: string
): HandoverView {
  if (!a.registered || a.deletedAt) return null
  if (a.handover) {
    if (a.role === "responsible") return a.handover.outgoingSub === sub ? "outgoing" : "responsible"
    return a.operator && !a.role ? "operator" : null
  }
  return a.role === "responsible" && a.status === "active" ? "start" : null
}

/** The outgoing responsible's name, from the representatives the viewer reads. */
export const outgoingName = (a: Pick<Detail, "members" | "handover">) =>
  a.members.find((m) => m.sub === a.handover?.outgoingSub)?.name ?? "Un responsabile"

/** Each step's state, and whether «Completa» can be sent: what the backend checks, read from what it reports. */
export function handoverProgress(a: Pick<Detail, "handover" | "handoverChecklist">) {
  const successor = !!a.handoverChecklist?.successorReady
  const contacts = !!a.handover?.contactsConfirmedAt
  const openItems = !!a.handover?.openItemsReviewedAt
  return { successor, contacts, openItems, complete: successor && contacts && openItems }
}

/**
 * A personal contact the checklist names, as the page can show it: `listed` is one the Contatti tab lists (with
 * `stale`), which Modifica and Rimuovi change; `published` one only the published profile still carries (a public
 * contact the open proposal drops, on the website until PoliNetwork decides), shown without commands; `unknown` one the
 * page can't show at all, a placeholder row.
 */
export type PersonalContact =
  | { id: string; source: "listed" | "published"; contact: ContactRow }
  | { id: string; source: "unknown" }

/**
 * Every personal contact the checklist names, in its order: none is left out, since the confirmation sends the IDs the
 * backend reported (`handoverContactIds`), and a contact the page dropped would block the step with a refusal no reload
 * can fix.
 */
export function personalContactRows(
  rows: readonly ContactRow[],
  checklist: Pick<HandoverChecklist, "personalContacts"> | null,
  { published = [], members = [] }: { published?: readonly Contact[]; members?: readonly Member[] } = {}
): PersonalContact[] {
  const listed = new Map(rows.map((row) => [row.id, row]))
  const onWebsite = new Map(published.map((c) => [c.id, c]))
  // The backend flags only the contacts it lists: one on the website alone is stale as it would be, linked to someone
  // who no longer represents the association.
  const represents = (sub: string) => members.some((m) => m.active && m.sub === sub)
  return (checklist?.personalContacts ?? []).map((id): PersonalContact => {
    const row = listed.get(id)
    if (row) return { id, source: "listed", contact: row }
    const contact = onWebsite.get(id)
    return contact
      ? {
          id,
          source: "published",
          contact: { ...contact, stale: !!contact.linkedSub && !represents(contact.linkedSub) },
        }
      : { id, source: "unknown" }
  })
}

/** What "Ho controllato i contatti" sends: the IDs the backend listed, every one of them shown. */
export const handoverContactIds = (checklist: Pick<HandoverChecklist, "personalContacts"> | null) => [
  ...(checklist?.personalContacts ?? []),
]

export const SUCCESSOR_KIND_LABEL = {
  invitation: "Invito",
  access: "Richiesta di accesso",
  role: "Cambio di ruolo",
} as const satisfies Record<HandoverChecklist["pendingSuccessors"][number]["kind"], string>

/** Where a pending successor stands, as the request table says it. */
export function successorStatus(p: HandoverChecklist["pendingSuccessors"][number]) {
  if (p.status === "changes") return "Integrazioni richieste"
  if (p.kind === "invitation" && !p.accepted) return "Invito da accettare"
  return "In attesa di PoliNetwork"
}

const OPEN_STATUS = new Map([
  ["draft", "Bozza"],
  ["submitted", "In revisione"],
  ["changes", "Integrazioni richieste"],
  ["changes_requested", "Modifiche richieste"],
  ["approved", "Approvata"],
  ["scheduled", "Programmata"],
])
export const openStatusLabel = (status: string) => OPEN_STATUS.get(status) ?? status

/** One line of «Lavori aperti», and where it's resolved. */
export type OpenItemLink =
  | {
      key: string
      label: string
      status: string
      to: "/dashboard/associations/$id"
      params: { id: string }
      search: { tab: "profile"; request: string }
    }
  | {
      key: string
      label: string
      status: string
      to: "/dashboard/associations/events/$eventId"
      params: { eventId: string }
    }
  | {
      key: string
      label: string
      status: string
      to: "/dashboard/associations/promotions/$promotionId"
      params: { promotionId: string }
    }

/** «Lavori aperti»: profile proposals, then events, then promotion requests, each with its link. */
export function openItemLinks(associationId: string, checklist: HandoverChecklist | null): OpenItemLink[] {
  const open = checklist?.openItems ?? { profileRequests: [], events: [], promotions: [] }
  return [
    ...open.profileRequests.map((q): OpenItemLink => ({
      key: `profile:${q.id}`,
      label: "Proposta di scheda pubblica",
      status: openStatusLabel(q.status),
      to: "/dashboard/associations/$id",
      params: { id: associationId },
      search: { tab: "profile", request: q.id },
    })),
    ...open.events.map((e): OpenItemLink => ({
      key: `event:${e.id}`,
      label: `Evento: ${e.title || "senza titolo"}`,
      status: openStatusLabel(e.status),
      to: "/dashboard/associations/events/$eventId",
      params: { eventId: e.id },
    })),
    ...open.promotions.map((p): OpenItemLink => ({
      key: `promotion:${p.id}`,
      label: `Promozione: ${p.title || "senza titolo"}`,
      status: openStatusLabel(p.status),
      to: "/dashboard/associations/promotions/$promotionId",
      params: { promotionId: p.id },
    })),
  ]
}

/** A handover entry's detail: each field optional, so that one a newer backend adds is simply ignored. */
const handoverDetail = z.object({
  step: z.string().optional(),
  leave: z.boolean().optional(),
  byOperator: z.boolean().optional(),
  automatic: z.boolean().optional(),
  reason: z.string().optional(),
})

/** The history's handover entries, by their action. */
export const HANDOVER_HISTORY = new Map([
  ["handover.started", "Passaggio di consegne avviato"],
  ["handover.confirmed", "Passo del passaggio di consegne confermato"],
  ["handover.completed", "Passaggio di consegne completato"],
  ["handover.cancelled", "Passaggio di consegne chiuso"],
])

/**
 * A handover entry's detail, which the backend records as JSON without personal data: the step confirmed, whether the
 * responsible left, who closed it and why. Anything else is shown as recorded.
 */
export function handoverHistoryText(action: string, detail: string) {
  if (detail.trim() && !detail.trim().startsWith("{")) return detail
  let json: unknown
  try {
    json = detail.trim() ? JSON.parse(detail) : {}
  } catch (error) {
    console.error(error)
    return detail
  }
  const parsed = handoverDetail.safeParse(json)
  if (!parsed.success) return detail
  const data = parsed.data
  if (action === "handover.confirmed")
    return data.step === "contacts"
      ? "Contatti personali controllati"
      : data.step === "openItems"
        ? "Lavori aperti controllati"
        : ""
  if (action === "handover.completed")
    return data.leave ? "Il responsabile uscente ha lasciato l’associazione" : "Il responsabile uscente resta referente"
  if (action === "handover.cancelled") {
    if (data.automatic)
      return "Chiuso automaticamente: il responsabile uscente non è più responsabile, o l’associazione è stata archiviata o eliminata"
    if (data.byOperator) return data.reason ? `Chiuso da PoliNetwork: ${data.reason}` : "Chiuso da PoliNetwork"
    return "Annullato dal responsabile uscente"
  }
  return ""
}
