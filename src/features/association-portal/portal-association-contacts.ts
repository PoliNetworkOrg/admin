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
  type Profile,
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
  return [
    ...working.contacts.map((c) => ({ ...strip(c), stale: stale.get(c.id) ?? false })),
    ...a.contacts.filter((c) => c.visibility !== "public").map((c) => ({ ...strip(c), stale: c.stale })),
  ]
}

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
 * Public contacts, published against proposed, matched by `id`: those added, those removed, and those whose published
 * fields changed (the representative it is linked to is not published, so it does not count).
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
  return added.length || removed.length || changed.length ? { added, removed, changed } : null
}

/** Whether the working profile's public contacts differ from those on the website. */
export function publicContactsPending(working: Profile | null | undefined, published: Profile | null) {
  if (!working) return false
  return compareContacts(published?.contacts ?? [], working.contacts) !== null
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
