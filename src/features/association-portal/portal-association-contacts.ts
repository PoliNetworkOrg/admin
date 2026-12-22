// An association's contacts by function, and its collaboration flag (backend#241). Not to be confused with Recapiti
// (`portal-contacts.tsx`), PoliNetwork's own contacts for applicants.

import { z } from "zod"

import {
  type Contact,
  contactVisibility,
  type ContactFunction,
  type ContactVisibility,
  type Detail,
  MAX_OTHER_CONTACTS,
  MAX_PUBLIC_CONTACTS,
  type PublicContact,
  type Request,
} from "./portal.contract.ts"

export const CONTACT_FUNCTIONS = ["presidency", "events", "collaborations", "communication", "other"] as const
export const contactFunctionLabel = {
  presidency: "Presidenza",
  events: "Eventi",
  collaborations: "Collaborazioni",
  communication: "Comunicazione",
  other: "Altro",
} satisfies Record<ContactFunction, string>

export const CONTACT_VISIBILITIES = ["public", "associations", "polinetwork"] as const
export const visibilityLabel = {
  public: "Pubblico",
  associations: "Altre associazioni",
  polinetwork: "Solo PoliNetwork",
} satisfies Record<ContactVisibility, string>
/** Who sees a contact of each visibility, as the contact dialog explains it. */
export const visibilityDescription = {
  public: "Sul sito di PoliNetwork, dopo l’approvazione della scheda.",
  associations: "Ai referenti delle altre associazioni, nel portale.",
  polinetwork: "Ai referenti di questa associazione e al Direttivo.",
} satisfies Record<ContactVisibility, string>

export const STALE_CONTACT_HINT = "Il referente collegato non rappresenta più l’associazione"
/** The website's privacy policy, which the privacy notice links to. */
export const PRIVACY_POLICY_URL = "https://polinetwork.org/privacy"
/** Free text, as the backend stores it; the dialog keeps it to what a phone number is written with. */
export const PHONE_PATTERN = /^[0-9+() -]*$/

export const isPublicContact = (contact: Contact): contact is PublicContact => contact.visibility === "public"

/** A row of the Contatti tab: the contact, and whether its linked representative stopped representing the association. */
export type ContactRow = Contact & { stale: boolean }

/** The profile proposal still open (a draft, waiting for changes or under review), if any. */
export const workingProposal = (requests: Request[]) =>
  requests.find((q) => q.kind === "content" && ["draft", "changes", "submitted"].includes(q.status))

/**
 * Every contact of the association, as a `contacts` command replaces them: the public ones as the working profile lists
 * them (the open proposal's, else the registry's), then the others. Each carries the backend's `stale` flag.
 */
export function associationContacts(a: Pick<Detail, "profile" | "contacts" | "requests">): ContactRow[] {
  const stale = new Map(a.contacts.map((c) => [c.id, c.stale]))
  const working = workingProposal(a.requests)?.profile ?? a.profile
  return uniqueContacts([
    ...working.contacts.map((c) => ({ ...strip(c), stale: stale.get(c.id) ?? false })),
    ...a.contacts.filter((c) => c.visibility !== "public").map((c) => ({ ...strip(c), stale: c.stale })),
  ])
}

/**
 * Each contact once. One made non-public stays published until the proposal that removes it is approved, so it can come
 * twice with the same `id`: the public copy, listed first, is the one everyone sees on the website. Once that proposal is rejected or withdrawn the
 * public copy is the contact again, and the next `contacts` save, which lists each contact once, drops the other.
 */
export function uniqueContacts<T extends { id: string }>(contacts: readonly T[]): T[] {
  const seen = new Set<string>()
  return contacts.filter((c) => !seen.has(c.id) && seen.add(c.id))
}

/**
 * Whether saving `visibility` hides a contact that others see now: one made public leaves the non-public contacts at
 * once and waits in the proposal, unless the website already shows it.
 */
export const hiddenUntilApproved = (
  previous: Contact | undefined | null,
  visibility: ContactVisibility,
  online: ReadonlySet<string>
) => !!previous && !isPublicContact(previous) && visibility === "public" && !online.has(previous.id)

/** What one more contact of `visibility` would exceed, or null: at most 10 public contacts and 20 others. */
export function contactLimit(contacts: Contact[], visibility: ContactVisibility, except?: string) {
  const others = contacts.filter((c) => c.id !== except)
  if (visibility === "public")
    return others.filter(isPublicContact).length >= MAX_PUBLIC_CONTACTS
      ? `Al massimo ${MAX_PUBLIC_CONTACTS} contatti pubblici.`
      : null
  return others.filter((c) => !isPublicContact(c)).length >= MAX_OTHER_CONTACTS
    ? `Al massimo ${MAX_OTHER_CONTACTS} contatti non pubblici.`
    : null
}

/** The list with `contact` saved: replaced where it was, otherwise added at the end. */
export function withContact(contacts: Contact[], contact: Contact) {
  return contacts.some((c) => c.id === contact.id)
    ? contacts.map((c) => (c.id === contact.id ? contact : c))
    : [...contacts, contact]
}

/** The contact as the backend stores it, without the `stale` flag it reads with. */
function strip(row: Contact & { stale?: boolean }): Contact {
  const { stale: _, ...contact } = row
  return contact
}
export const withoutStale = (rows: ContactRow[]) => rows.map(strip)

const PUBLISHED_FIELDS = ["function", "label", "email", "name", "phone"] as const
type PublishedField = (typeof PUBLISHED_FIELDS)[number]
export const PERSONAL_FIELDS: readonly PublishedField[] = ["name", "phone"]
export const contactFieldLabel = {
  function: "Funzione",
  label: "Etichetta",
  email: "Email",
  name: "Nome",
  phone: "Telefono",
} satisfies Record<PublishedField, string>

/**
 * Public contacts, published against proposed, matched by `id`: those added, those removed, those whose published
 * fields changed, and those linked to another representative (`relinked`). The link is not published, but it is part of
 * the proposal: changing only it still opens one, which the Direttivo reviews.
 */
export function compareContacts(published: PublicContact[], proposed: PublicContact[]) {
  const before = new Map(published.map((c) => [c.id, c]))
  const after = new Map(proposed.map((c) => [c.id, c]))
  const added = proposed.filter((c) => !before.has(c.id))
  const removed = published.filter((c) => !after.has(c.id))
  const changed = proposed.flatMap((c) => {
    const old = before.get(c.id)
    if (!old) return []
    const fields = PUBLISHED_FIELDS.filter((field) => old[field] !== c[field])
    return fields.length ? [{ before: old, after: c, fields }] : []
  })
  const relinked = proposed.flatMap((c) => {
    const old = before.get(c.id)
    return old && old.linkedSub !== c.linkedSub ? [{ before: old, after: c }] : []
  })
  return added.length || removed.length || changed.length || relinked.length
    ? { added, removed, changed, relinked }
    : null
}

/** A public contact's link to a representative, changed: whether it is made, moved or ended, never who. */
export function relinkText(before: Pick<Contact, "linkedSub">, after: Pick<Contact, "linkedSub">) {
  if (!before.linkedSub) return "ora collegato a un referente"
  if (!after.linkedSub) return "non più collegato a un referente"
  return "collegato a un altro referente"
}

const PUBLIC_ADDED = "Contatto aggiunto alla proposta di scheda: sarà pubblicato dopo l’approvazione"
const PUBLIC_CHANGED = "Modifica aggiunta alla proposta di scheda: sarà pubblicata dopo l’approvazione"
export const PUBLIC_RELINKED =
  "Collegamento aggiunto alla proposta di scheda: sul sito non cambia nulla, vale dopo l’approvazione"
const PUBLIC_HIDDEN =
  "Contatto spostato nella proposta di scheda: fino all’approvazione non compare né sul sito né alle altre associazioni"
const PUBLIC_REMOVED = "Rimozione aggiunta alla proposta di scheda: il contatto resta sul sito fino all’approvazione"
const PROPOSAL_REMOVED = "Contatto tolto dalla proposta di scheda."

/**
 * What saving `next` in place of `previous` confirms. A public contact goes into the profile proposal, even when only
 * its link to a representative changed: that is not published, so nothing changes on the website. `online`: the IDs of
 * the public contacts on the website.
 */
export function contactSavedMessage(previous: Contact | undefined, next: Contact, online: ReadonlySet<string>) {
  if (previous && JSON.stringify(previous) === JSON.stringify(next)) return "Contatto salvato."
  if (isPublicContact(next)) {
    if (!previous) return PUBLIC_ADDED
    if (hiddenUntilApproved(previous, next.visibility, online)) return PUBLIC_HIDDEN
    const relinkOnly =
      isPublicContact(previous) &&
      previous.linkedSub !== next.linkedSub &&
      PUBLISHED_FIELDS.every((field) => previous[field] === next[field])
    return relinkOnly ? PUBLIC_RELINKED : PUBLIC_CHANGED
  }
  // Made non-public: it leaves the proposal, while the website keeps it until the proposal is approved.
  if (previous && isPublicContact(previous)) return contactRemovedMessage(previous, online)
  return previous ? "Contatto salvato." : "Contatto aggiunto."
}

/** What removing a public contact from the proposal confirms: one on the website stays there until the approval. */
export function contactRemovedMessage(contact: Contact, online: ReadonlySet<string>) {
  return online.has(contact.id) ? PUBLIC_REMOVED : PROPOSAL_REMOVED
}

/** A contact as the history names it: its label and visibility, never its name, phone or email. */
const historyContact = z.object({ label: z.string(), visibility: z.string() })
const historyList = z.array(historyContact).default([])
const contactsHistory = z.object({ added: historyList, removed: historyList, changed: historyList })
type HistoryContact = { label: string; visibility: ContactVisibility }
type ContactsHistory = { added: HistoryContact[]; removed: HistoryContact[]; changed: HistoryContact[] }

/** The history detail of a `contacts.saved` event: labels and visibility only. */
export function describeContactChanges(before: Contact[], after: Contact[]): ContactsHistory {
  const name = ({ label, visibility }: Contact): HistoryContact => ({ label, visibility })
  const old = new Map(before.map((c) => [c.id, c]))
  const next = new Set(after.map((c) => c.id))
  return {
    added: after.filter((c) => !old.has(c.id)).map(name),
    removed: before.filter((c) => !next.has(c.id)).map(name),
    changed: after
      .filter((c) => {
        const previous = old.get(c.id)
        return previous && JSON.stringify(previous) !== JSON.stringify(c)
      })
      .map(name),
  }
}

/** The Italian for a `contacts.saved` detail; any other text as it is. */
export function contactHistoryText(detail: string) {
  if (!detail.trim().startsWith("{")) return detail
  let json: unknown
  try {
    json = JSON.parse(detail)
  } catch (error) {
    console.error(error)
    return detail
  }
  const result = contactsHistory.safeParse(json)
  if (!result.success) return detail
  const parsed = result.data
  const list = (items: { label: string; visibility: string }[]) =>
    items
      .map((item) => {
        const known = contactVisibility.safeParse(item.visibility)
        return `${item.label} (${known.success ? visibilityLabel[known.data] : item.visibility})`
      })
      .join(", ")
  return [
    ["Aggiunti", list(parsed.added)],
    ["Modificati", list(parsed.changed)],
    ["Rimossi", list(parsed.removed)],
  ]
    .filter(([, names]) => names)
    .map(([what, names]) => `${what}: ${names}`)
    .join(". ")
}

/** The directory's "Solo aperte a collaborazioni" filter. */
export const openToCollaborations = (entry: { collaboration: { open: boolean } } | undefined) =>
  !!entry?.collaboration.open
