// An association's contacts by function, and its collaboration flag (backend#277). Not to be confused with Recapiti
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
 * them (the open proposal's, else the registry's without those since made non-public, whose public copy only waits for a
 * proposal to take it off the website), then the others. Each carries the backend's `stale` flag.
 */
export function associationContacts(a: Pick<Detail, "profile" | "contacts" | "requests">): ContactRow[] {
  const stale = new Map(a.contacts.map((c) => [c.id, c.stale]))
  const hidden = new Set(a.contacts.flatMap((c) => (c.visibility === "public" ? [] : [c.id])))
  const shown = workingProposal(a.requests)?.profile?.contacts ?? a.profile.contacts.filter((c) => !hidden.has(c.id))
  return uniqueContacts([
    ...shown.map((c) => ({ ...strip(c), stale: stale.get(c.id) ?? false })),
    ...a.contacts.filter((c) => c.visibility !== "public").map((c) => ({ ...strip(c), stale: c.stale })),
  ])
}

/** The public contacts already approved, in the registry's profile or on the website: a proposal may be removing some. */
export const approvedContacts = (a: Pick<Detail, "profile" | "publishedProfile">) =>
  uniqueContacts([...a.profile.contacts, ...(a.publishedProfile?.contacts ?? [])])

/**
 * Each contact once. One whose visibility changes to or from public has two copies with the same `id` until the
 * proposal is approved, rejected or withdrawn: the public one, listed first, is the one shown.
 */
export function uniqueContacts<T extends { id: string }>(contacts: readonly T[]): T[] {
  const seen = new Set<string>()
  return contacts.filter((c) => !seen.has(c.id) && seen.add(c.id))
}

/** Whether two copies of a contact are the same, whatever the order of their keys. */
const sameContact = (one: Contact, other: Contact) =>
  one.visibility === other.visibility &&
  one.linkedSub === other.linkedSub &&
  PUBLISHED_FIELDS.every((field) => one[field] === other[field])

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

/** Whether the website would show the two copies of a contact differently. */
export const publishedDiffers = (a: Contact, b: Contact) => PUBLISHED_FIELDS.some((field) => a[field] !== b[field])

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

/**
 * Whether a proposal changes the public contacts of the website or of the registered profile: with the profile off the
 * website, one that only removes a contact differs from the registered profile alone.
 */
export const proposesContacts = (a: Pick<Detail, "profile" | "publishedProfile">, proposed: PublicContact[]) =>
  [a.publishedProfile?.contacts ?? [], a.profile.contacts].some((approved) => compareContacts(approved, proposed))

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
const PUBLIC_REMOVED = "Rimozione aggiunta alla proposta di scheda: il contatto resta sul sito fino all’approvazione"
const REGISTERED_REMOVED =
  "Rimozione aggiunta alla proposta di scheda: il contatto resta nella scheda registrata fino all’approvazione"
const PROPOSAL_REMOVED = "Contatto tolto dalla proposta di scheda."
const PORTAL_REMOVED = "Contatto eliminato dal portale: resta sul sito fino all’approvazione della proposta di scheda"
const PROFILE_REMOVED =
  "Contatto eliminato dal portale: resta nella scheda registrata fino all’approvazione della proposta che lo toglie"
export const PUBLIC_RESTORED =
  "Il contatto è di nuovo pubblico: la scheda registrata lo ha già così, non c’è nulla da approvare."
export const REMOVAL_PROPOSED = "Rimozione dal sito aggiunta a una nuova proposta di scheda."
export const REMOVAL_INCLUDED = "Una nuova proposta di scheda toglie i contatti che avete reso non pubblici."

/** What the messages about an association's contacts read: its registered profile, the website's and the proposals. */
type ContactState = Pick<Detail, "profile" | "publishedProfile" | "requests">

const onWebsite = (a: ContactState, id: string) => !!a.publishedProfile?.contacts.some((c) => c.id === id)

/**
 * `message`, then the removals that saving `contacts` proposes on its own: with no proposal open, any save opens one
 * for the contacts made non-public that the registered profile still lists. `about`: the contact `message` is already
 * about.
 */
function withRemovals(a: ContactState, message: string, contacts: Contact[], about?: string) {
  if (workingProposal(a.requests)) return message
  const shown = new Set(contacts.flatMap((c) => (isPublicContact(c) ? [c.id] : [])))
  const removes = a.profile.contacts.some((c) => !shown.has(c.id) && c.id !== about)
  return removes ? `${message.replace(/\.$/, "")}. ${REMOVAL_INCLUDED}` : message
}

/**
 * What saving `next` in place of `previous` confirms, with `contacts` the whole list sent. A public contact goes into
 * the profile proposal, even when only its link to a representative changed: that is not published, so nothing changes
 * on the website.
 */
export function contactSavedMessage(
  a: ContactState,
  previous: Contact | undefined,
  next: Contact,
  contacts: Contact[]
) {
  // One that leaves the public ones has its own message for that.
  const about = previous && isPublicContact(previous) ? previous.id : undefined
  return withRemovals(a, savedMessage(a, previous, next), contacts, about)
}

function savedMessage(a: ContactState, previous: Contact | undefined, next: Contact) {
  if (previous && sameContact(previous, next)) return "Contatto salvato."
  if (isPublicContact(next)) {
    const registered = workingProposal(a.requests) ? undefined : a.profile.contacts.find((c) => c.id === next.id)
    if (registered && sameContact(registered, next)) return PUBLIC_RESTORED
    // Made public: those who saw it keep seeing it as it was until the proposal is approved.
    if (!previous || (!isPublicContact(previous) && !onWebsite(a, previous.id))) return PUBLIC_ADDED
    const relinkOnly =
      isPublicContact(previous) &&
      previous.linkedSub !== next.linkedSub &&
      PUBLISHED_FIELDS.every((field) => previous[field] === next[field])
    return relinkOnly ? PUBLIC_RELINKED : PUBLIC_CHANGED
  }
  // Made non-public: it leaves the proposal, while the website keeps it until the proposal is approved.
  if (previous && isPublicContact(previous)) return removedMessage(a, previous)
  return previous ? "Contatto salvato." : "Contatto aggiunto."
}

/**
 * What removing a contact confirms, with `contacts` the list left. One on the website, or in the registered profile
 * while that is off the website, stays there until the approval, even when it was made non-public first and only its
 * public copy is left.
 */
export const contactRemovedMessage = (a: ContactState, contact: Contact, contacts: Contact[]) =>
  withRemovals(a, removedMessage(a, contact), contacts, contact.id)

function removedMessage(a: ContactState, contact: Contact) {
  const online = onWebsite(a, contact.id)
  const registered = a.profile.contacts.some((c) => c.id === contact.id)
  if (isPublicContact(contact)) return online ? PUBLIC_REMOVED : registered ? REGISTERED_REMOVED : PROPOSAL_REMOVED
  if (online) return PORTAL_REMOVED
  return registered ? PROFILE_REMOVED : "Contatto eliminato."
}

/**
 * What the dialog that deletes a contact says of it, by where a copy of it still is and not only by its visibility: on
 * the website, only in the registered profile, or nowhere else.
 */
export function contactRemovalText(a: ContactState & Pick<Detail, "collaboration">, contact: Contact) {
  const kept = approvedContacts(a).some((c) => c.id === contact.id)
  const online = onWebsite(a, contact.id)
  const what = isPublicContact(contact)
    ? online
      ? "Il contatto esce dalla proposta di scheda e resta sul sito finché PoliNetwork non la approva."
      : kept
        ? "Il contatto esce dalla proposta di scheda e resta nella scheda registrata, che ora non è sul sito, finché PoliNetwork non approva la proposta. Se la proposta viene rifiutata o ritirata, il contatto torna pubblico."
        : // It may have been non-public before: that copy, still shown in the portal, goes with it.
          "Il contatto esce dalla proposta di scheda. Se qualcuno lo vedeva già nel portale, non lo vedrà più da subito."
    : online
      ? "La versione pubblica del contatto resta sul sito finché PoliNetwork non approva la proposta di scheda che la toglie. Se la proposta viene rifiutata o ritirata, il contatto torna pubblico."
      : kept
        ? "La scheda registrata ha ancora la versione pubblica del contatto, anche se ora non è sul sito: ci resta finché PoliNetwork non approva la proposta che la toglie. Se la proposta viene rifiutata o ritirata, il contatto torna pubblico."
        : "Il contatto non sarà più visibile. Lo storico ne conserva l’etichetta."
  if (a.collaboration.contactId !== contact.id) return what
  return `${what} ${
    kept
      ? "È il contatto per le collaborazioni: lo resta finché PoliNetwork non approva la proposta."
      : "È il contatto per le collaborazioni: non lo sarà più."
  }`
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
        return previous && !sameContact(previous, c)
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
