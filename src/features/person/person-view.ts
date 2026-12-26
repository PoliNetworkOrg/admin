import type { StatusTone } from "@/components/primitives"
import {
  currentAdmin,
  currentAssignments,
  currentCapo,
  currentTeams,
  formatDay,
  openRefusals,
  personName,
  teamName,
  waitingForAuth,
} from "@/features/people/people-format"
import type { PersonDetail, Telegram } from "@/features/people/types"
import { ACCOUNT_STATE, END_REASON, FEE_STATUS, MISMATCH, socioName } from "@/features/soci/soci-format"
import type { SocioDetail } from "@/features/soci/types"
import type { AzureMember } from "@/lib/api/types"

/**
 * One person as the dashboard shows them, wherever their page is opened from: People, the Libro Soci and Microsoft 365
 * each keep their own record, and `person-view.server.ts` puts them side by side. Everything here is what the page's
 * identity card and tabs say about them, without React, so tests can read it.
 */

/** One of the records behind a person, or why it isn't here. */
export type Facet<T> =
  | { status: "found"; data: T }
  /** The account that would hold it was looked up, and there is none. */
  | { status: "none" }
  /** Nothing linked leads to it, so there may still be one. Never "there is none". */
  | { status: "unmatched" }
  /** It couldn't be read right now. */
  | { status: "failed" }

/** The records the viewer may read; the ones they may not are absent, so that their absence says nothing. */
export type PersonView = {
  /** The People record, for `people:read`. */
  record?: Facet<PersonDetail>
  /** The Libro Soci entry, for `soci:read`. */
  socio?: Facet<SocioDetail>
  /** The Microsoft 365 account: the one the page was opened from, or the socio's own by its object ID. */
  member?: AzureMember
  /**
   * A People record whose account has the member's address, for `people:link`. Only to be checked by hand: an address
   * isn't a person. `failed` when PoliNetwork Auth's accounts couldn't be searched.
   */
  suggested?: { id: string; name: string } | "failed"
}

/**
 * The view without what the viewer may no longer read. The page keeps what it has read while a tab changes, and each of
 * its records has a permission of its own, so one taken away in the meantime must not leave its record on screen.
 */
export function allowedView(
  view: PersonView,
  may: { people: boolean; linking: boolean; soci: boolean; members: boolean }
): PersonView {
  return {
    ...(may.people && view.record && { record: view.record }),
    ...(may.people && may.linking && view.suggested && { suggested: view.suggested }),
    ...(may.soci && view.socio && { socio: view.socio }),
    ...(may.members && view.member && { member: view.member }),
  }
}

/** The person's account in the Microsoft 365 directory, or why it isn't here. */
export type Directory = { retry: () => void } & (
  | { status: "loading" | "failed" | "none" | "skipped" }
  | { status: "found"; member: AzureMember }
)

export type DirectoryKey = { id: string } | { mail: string }

/** What the page can look the account up by: its object ID, or the PoliNetwork address linked in PoliNetwork Auth. */
export function directoryKey(view: PersonView): DirectoryKey | null {
  const socio = socioOf(view)
  if (socio) return socio.accountState === "deleted" ? null : { id: socio.entraObjectId }
  const identity = recordOf(view)?.identity
  return identity?.microsoft365Linked && identity.email ? { mail: identity.email } : null
}

/**
 * The view with the account just read, when it was found by its object ID: certainly the socio's, and newer than what
 * the register noted at admission. One found by an address is only for the Accounts tab to show.
 */
export function withDirectory(view: PersonView, directory: Directory): PersonView {
  return directory.status === "found" && socioOf(view) ? { ...view, member: directory.member } : view
}

export const PERSON_TABS = ["volunteer", "socio", "accounts", "history"] as const
export type PersonTab = (typeof PERSON_TABS)[number]

/** Which list the page was opened from: it picks the first tab and where Back leads, nothing else. */
export type PersonOrigin =
  | { kind: "record"; personId: string }
  | { kind: "socio"; number: string }
  | { kind: "member"; memberId: string }

const ORIGIN_TAB = { record: "volunteer", socio: "socio", member: "accounts" } as const satisfies Record<
  PersonOrigin["kind"],
  PersonTab
>

const found = <T>(facet: Facet<T> | undefined) => (facet?.status === "found" ? facet.data : null)

export function recordOf(view: PersonView) {
  return found(view.record)
}

export function socioOf(view: PersonView) {
  return found(view.socio)
}

/** The tabs the viewer may read, found or not, so that they keep their places. Microsoft 365 alone has no history. */
export function visibleTabs(view: PersonView): PersonTab[] {
  return PERSON_TABS.filter((tab) => {
    if (tab === "volunteer") return view.record !== undefined
    if (tab === "socio") return view.socio !== undefined
    if (tab === "history") return view.record !== undefined || view.socio !== undefined
    return true
  })
}

/** The tab to show: the one asked for, else the origin's own, else the first there is. */
export function openTab(view: PersonView, origin: PersonOrigin, asked: PersonTab | undefined): PersonTab {
  const tabs = visibleTabs(view)
  const own = ORIGIN_TAB[origin.kind]
  if (asked && tabs.includes(asked)) return asked
  return tabs.includes(own) ? own : (tabs[0] ?? "accounts")
}

/** The name the page goes by, the same from every list: People's, else the Libro Soci's, else Microsoft 365's. */
export function displayName(view: PersonView) {
  const record = recordOf(view)
  if (record) return personName(record)
  const socio = socioOf(view)
  if (socio) return socioName(socio)
  return view.member?.displayName ?? view.member?.mail ?? "Unnamed member"
}

/** The Libro Soci's name for them, when it isn't the one the page goes by. */
export function legalName(view: PersonView) {
  const socio = socioOf(view)
  if (!socio) return null
  const legal = socioName(socio)
  return legal === displayName(view) ? null : legal
}

/* ---------------------------------------------------------------------------------------------- Contacts */

/** One way to reach the person, and which record it comes from when more than one is shown. */
export type Contact = { value: string; from: string }
/**
 * `null` is "not known": no record found says, so they may still have one. An empty list is a record that says there is
 * none. Absent: the viewer may read no record that would say.
 */
export type Contacts = {
  mailbox: { value: string; deleted: boolean } | null
  /** "mailbox": the only one is the PoliNetwork address, already in its own slot. */
  emails?: Contact[] | "mailbox" | null
  phones?: Contact[] | null
  /** "none": their account has no Telegram linked. */
  telegram?: NonNullable<Telegram> | "none" | null
}

export const sameAddress = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Digits without the international prefix's zeros, and without Italy's +39: how two records may write one number. */
function phoneKey(phone: string) {
  const digits = phone.replace(/\D/g, "").replace(/^00/, "")
  return digits.length > 10 && digits.startsWith("39") ? digits.slice(2) : digits
}

function distinct(contacts: (Contact | null)[], same: (a: string, b: string) => boolean) {
  const kept: Contact[] = []
  for (const contact of contacts)
    if (contact && !kept.some((other) => same(other.value, contact.value))) kept.push(contact)
  return kept
}

/** "+39 333 123 4567" for an Italian mobile number; any other as it was written. */
export function formatPhone(phone: string) {
  const mobile = /^(?:\+|00)39(3\d{2})(\d{3})(\d{3,4})$/.exec(phone.replace(/[\s.-]/g, ""))
  return mobile ? `+39 ${mobile.slice(1).join(" ")}` : phone
}

/**
 * How to reach them, from every record the viewer may read, each value once. The PoliNetwork address is the directory's,
 * the one the register noted, or the one they linked in PoliNetwork Auth: never a contact address someone typed.
 */
export function contactsOf(view: PersonView): Contacts {
  const record = recordOf(view)
  const socio = socioOf(view)
  const linked = record?.identity?.microsoft365Linked ? record.identity.email : null
  const mailbox = view.member?.mail ?? socio?.mailbox ?? linked
  const contacts: Contacts = {
    mailbox: mailbox ? { value: mailbox, deleted: !view.member && socio?.accountState === "deleted" } : null,
  }
  if (view.record) {
    const emails = record && emailsOf(record)
    const others = emails && emails.filter(({ value }) => !mailbox || !sameAddress(value, mailbox))
    contacts.emails = emails?.length && !others?.length ? "mailbox" : others
    contacts.telegram = record?.telegram ?? (record && holdsRole(record) ? "none" : null)
  }
  if (view.record || view.socio)
    contacts.phones =
      record || socio
        ? distinct(
            [
              record?.phone ? { value: record.phone, from: "Volunteer profile" } : null,
              socio?.phone ? { value: socio.phone, from: "Libro Soci" } : null,
            ],
            (a, b) => phoneKey(a) === phoneKey(b)
          )
        : null
  return contacts
}

function emailsOf({ contactEmail, identity, account }: PersonDetail) {
  const signIn = identity?.email && !identity.microsoft365Linked ? identity.email : null
  return distinct(
    [
      contactEmail ? { value: contactEmail, from: "Volunteer profile" } : null,
      signIn ? { value: signIn, from: "Sign-in email" } : null,
      account.status === "invite" ? { value: account.email, from: "Invited address" } : null,
    ],
    sameAddress
  )
}

/**
 * Whether PoliNetwork Auth holds one of the record's roles. The backend reads an account's Telegram and PoliNetwork APS
 * only while it does, so until then neither can be said to be missing.
 */
export function holdsRole(record: PersonDetail) {
  return record.assignments.some((assignment) => assignment.endedOn === null && assignment.status === "applied")
}

/* ------------------------------------------------------------------------------------------ Tab summaries */

/** What a tab says before it is opened. `personal`: the detail is someone's data, hidden in privacy mode. */
export type TabSummary = {
  headline: string
  /** Nothing there: the headline is muted. */
  empty?: boolean
  detail: string | null
  tone: StatusTone
  personal?: boolean
}

const FAILED: TabSummary = { headline: "Couldn't load", empty: true, detail: "Reload to try again", tone: "danger" }

/** "Capo Admin, IT Lead": a Capo Admin is always an admin too, and scopes and team fields are in the tab. */
export function shortRoles(record: PersonDetail) {
  const roles: string[] = []
  if (currentCapo(record)) roles.push("Capo Admin")
  else if (currentAdmin(record)) roles.push("Admin")
  for (const { team, teamRole } of currentTeams(record))
    roles.push(teamRole === "lead" ? `${teamName(team)} Lead` : teamName(team))
  return roles.join(", ")
}

export function volunteerSummary(facet: Facet<PersonDetail>, suggested?: PersonView["suggested"]): TabSummary {
  if (facet.status === "failed" || (facet.status !== "found" && suggested === "failed")) return FAILED
  if (facet.status !== "found") {
    if (suggested) return { headline: "To check", empty: true, detail: "A record has this address", tone: "brand" }
    const detail = facet.status === "none" ? "None through this account" : "Can’t tell from this account"
    return { headline: "No record found", empty: true, detail, tone: "neutral" }
  }
  const record = facet.data
  const current = currentAssignments(record)
  const headline = shortRoles(record)
  const status = volunteerStatus(record)
  if (!current.length)
    return {
      headline: "No current roles",
      empty: true,
      detail: status?.detail ?? pastRoles(record.assignments.length),
      tone: status?.tone ?? "neutral",
    }
  if (status) return { headline, ...status }
  const since = current.map((assignment) => assignment.since).toSorted()[0]
  return { headline, detail: since ? `Since ${formatDay(since)}` : null, tone: "success" }
}

function pastRoles(count: number) {
  return count ? `${count} past ${count === 1 ? "role" : "roles"}` : "Never had one"
}

/** What a role waits for, the most urgent first; `null` when PoliNetwork Auth holds every one. */
function volunteerStatus(record: PersonDetail): { detail: string; tone: StatusTone } | null {
  const waiting = currentAssignments(record).map((assignment) => assignment.status)
  if (openRefusals(record).length) return { detail: "Refused by PoliNetwork Auth", tone: "danger" }
  if (record.needsAttention) return { detail: "Needs attention", tone: "warning" }
  if (waiting.includes("needs_approval")) return { detail: "Waiting for HR’s approval", tone: "warning" }
  if (waitingForAuth(record)) return { detail: "Waiting for PoliNetwork Auth", tone: "brand" }
  if (waiting.includes("pending")) return { detail: "Pending until linked", tone: "neutral" }
  return null
}

export function socioSummary(facet: Facet<SocioDetail>): TabSummary {
  if (facet.status === "failed") return FAILED
  if (facet.status !== "found")
    return {
      headline: "No entry found",
      empty: true,
      // Without PoliNetwork APS linked they may still be a socio: this never says they aren't.
      detail: facet.status === "none" ? "Nothing for this account" : "Can’t tell without PoliNetwork APS",
      tone: "neutral",
    }
  const socio = facet.data
  if (socio.endedOn) {
    const reason = socio.endReason && socio.endReason !== "other" ? END_REASON[socio.endReason] : "Ended"
    return {
      headline: "Former socio",
      detail: socio.mismatch ? "Still in the Soci group" : `${reason} ${formatDay(socio.endedOn)}`,
      tone: socio.mismatch ? "warning" : "neutral",
    }
  }
  if (socio.mismatch) return { headline: "Active", detail: "Not in the Soci group", tone: "warning" }
  const [fee] = socio.fees
  if (!fee || socio.fee === null) return { headline: "Active", detail: "This year’s fee isn’t open", tone: "neutral" }
  return { headline: "Active", detail: FEE_DETAIL[fee.status](fee.label), tone: FEE_STATUS[fee.status].tone }
}

const FEE_DETAIL = {
  due: (label) => `Fee ${label} due`,
  uploaded: (label) => `Receipt ${label} to review`,
  paid: (label) => `Fee ${label} paid`,
  exempt: (label) => `No fee for ${label}`,
} satisfies Record<SocioDetail["fees"][number]["status"], (label: string) => string>

/** The accounts someone has with the association, from what the page already read. */
export function accountsSummary(view: PersonView): TabSummary {
  const record = recordOf(view)
  const socio = socioOf(view)
  const microsoft =
    view.member !== undefined ||
    record?.identity?.microsoft365Linked === true ||
    (socio !== null && socio.accountState !== "deleted")
  const names = [microsoft && "Microsoft 365", record?.telegram && "Telegram"].filter(
    (name) => name !== false && !!name
  )
  const status = signInStatus(record) ?? microsoftStatus(view)
  if (names.length) return { headline: names.join(", "), ...status }
  if (record?.account.status === "linked") return { headline: "Sign-in only", ...status }
  return { headline: "None linked", empty: true, ...status }
}

function signInStatus(record: PersonDetail | null): Pick<TabSummary, "detail" | "tone"> | null {
  if (!record) return null
  const { account } = record
  if (account.status === "linked") return { detail: "Can sign in", tone: "success" }
  // Also after an invite expired or was revoked.
  if (account.status === "none") return { detail: "No open invite", tone: "neutral" }
  return account.mail.status === "failed"
    ? { detail: "Invite email failed", tone: "danger" }
    : { detail: `Invited ${formatDay(account.sentOn)}`, tone: "brand" }
}

function microsoftStatus(view: PersonView): Pick<TabSummary, "detail" | "tone"> {
  const socio = socioOf(view)
  if (socio) {
    const { label, tone } = ACCOUNT_STATE[socio.accountState]
    return { detail: `Account ${label.toLowerCase()}`, tone }
  }
  return { detail: view.member?.isMember ? "In the Soci group" : "Not in the Soci group", tone: "neutral" }
}

/* ------------------------------------------------------------------------------------------------- History */

export type HistoryEntry = { at: string; actor: string; text: string; source: "volunteer" | "socio" }

/** Both records' histories as one, newest first. */
export function historyOf(view: PersonView): HistoryEntry[] {
  const entries: HistoryEntry[] = [
    ...(recordOf(view)?.activity ?? []).map((entry) => ({ ...entry, source: "volunteer" as const })),
    ...(socioOf(view)?.activity ?? []).map((entry) => ({ ...entry, source: "socio" as const })),
  ]
  return entries.toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

/** The records whose changes couldn't be read, so that the others never pass for the whole history. */
export function unreadHistories(view: PersonView): HistoryEntry["source"][] {
  const sources: HistoryEntry["source"][] = []
  if (view.record?.status === "failed") sources.push("volunteer")
  if (view.socio?.status === "failed") sources.push("socio")
  return sources
}

export function historySummary(view: PersonView): TabSummary {
  const [last] = historyOf(view)
  const unread = unreadHistories(view).length > 0
  if (!last) return unread ? FAILED : { headline: "No changes found", empty: true, detail: null, tone: "neutral" }
  if (unread) return { headline: formatDay(last.at), detail: "Some changes couldn’t load", tone: "warning" }
  return { headline: formatDay(last.at), detail: last.text, tone: "neutral", personal: true }
}

/* -------------------------------------------------------------------------------------------------- Socio */

/** What the Socio tab warns about, apart from the fees. */
export function socioWarnings(socio: SocioDetail) {
  return {
    mismatch: socio.mismatch ? MISMATCH[socio.mismatch] : null,
    numberDiffers: socio.accountNumber !== null && socio.accountNumber !== String(socio.number),
  }
}

/** This year's fee and every one still open stay in view; the settled years before it are one line. */
export function splitFees({ fees, fee: current }: Pick<SocioDetail, "fees" | "fee">) {
  const shown = fees.filter(
    (fee, index) => (index === 0 && current !== null) || fee.status === "due" || fee.status === "uploaded"
  )
  return { shown, settled: fees.filter((fee) => !shown.includes(fee)) }
}
