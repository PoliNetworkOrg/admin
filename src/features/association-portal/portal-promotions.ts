// Promotion requests (backend#279): what the pages say about them, in one place and without React, so the rules the
// form applies (the caption limit, the notice, the prefill from an event) are tested like the backend's.

import { courseName } from "./portal-courses.ts"
import {
  type CalendarEvent,
  type CourseCatalogue,
  PROMOTION_CAPTION_MAX,
  PROMOTION_GROUP_KINDS,
  PROMOTION_MIN_NOTICE_DAYS,
  PROMOTION_TEXT_MAX,
  PROMOTION_TITLE_MAX,
  type Promotion,
  type PromotionConflict,
  type PromotionContent,
  type PromotionDelivery,
  type PromotionDeliveryState,
  type PromotionGroupChoice,
  type PromotionLevel,
  type PromotionPlatform,
  type PromotionStatus,
  type PromotionTarget,
  type PromotionTargetGroup,
  type PromotionTargetKind,
  type PromotionTransition,
  type PromotionWhatsappConflict,
} from "./portal.contract.ts"

const DAY = 86_400_000
const HOUR = 3_600_000

/** RRI reg. 4 (Regole di condotta generale), whose art. 7 sets the rules for promotions and their credits. */
export const PROMOTION_RULES_URL = "https://polinetwork.org/documenti/view/regolamento-per-gli-utenti"

export const PROMOTION_STATUS_LABEL = {
  draft: "Bozza",
  submitted: "Inviata",
  changes_requested: "Modifiche richieste",
  approved: "Approvata",
  scheduled: "Programmata",
  published: "Pubblicata",
  rejected: "Rifiutata",
  withdrawn: "Ritirata",
} satisfies Record<PromotionStatus, string>
export const PROMOTION_STATUS_TONE = {
  draft: "neutral",
  submitted: "brand",
  changes_requested: "warning",
  approved: "success",
  scheduled: "success",
  published: "success",
  rejected: "danger",
  withdrawn: "neutral",
} as const satisfies Record<PromotionStatus, "neutral" | "brand" | "warning" | "success" | "danger">
/** The queue's Stato menu, in the order a request moves through it. */
export const PROMOTION_QUEUE_STATUSES: PromotionStatus[] = [
  "submitted",
  "changes_requested",
  "approved",
  "scheduled",
  "published",
  "draft",
  "rejected",
  "withdrawn",
]

/** The channel types of RRI reg. 4 art. 7 c. 5, as the form's Tipo offers them. */
export const TARGET_KIND_LABEL = {
  poliassociazioni: "Canale PoliAssociazioni",
  courseBroadcast: "Canale broadcast di un corso",
  courseAll: "Tutti i gruppi di un corso",
  levelGeneral: "Gruppo generale di livello",
  examGroup: "Gruppo di un esame o scaglione",
  other: "Altro",
} satisfies Record<PromotionTargetKind, string>
export const PROMOTION_LEVEL_LABEL = {
  bachelor: "Triennale",
  master: "Magistrale",
  "single-cycle": "Ciclo unico",
  "bachelor-master": "Triennale e magistrale",
} satisfies Record<PromotionLevel, string>

const groupKinds = new Set<string>(PROMOTION_GROUP_KINDS)
/** Whether a target always names a group. An "other" may: the 15-day rule covers it only then. */
export const namesGroups = (kind: PromotionTargetKind) => groupKinds.has(kind)

/** A group of either platform: Telegram's by chat ID, WhatsApp's by its ID in the directory. */
export type GroupRef = { platform: PromotionPlatform; id: number }
export const groupKey = ({ platform, id }: GroupRef) => `${platform}:${id}`
/** The groups the association chose for a target; none for the kinds without groups. */
export const chosenGroups = (target: PromotionTarget): readonly PromotionTargetGroup[] =>
  "groups" in target ? target.groups : []
/** The group a confirmed destination, or a published link, is in; null for one confirmed by name alone. */
export const confirmedGroup = ({
  telegramId,
  whatsappId,
}: Pick<PromotionGroupChoice, "telegramId" | "whatsappId">): GroupRef | null => {
  if (telegramId !== null) return { platform: "tg", id: telegramId }
  return whatsappId === undefined ? null : { platform: "wa", id: whatsappId }
}
/** A group as an approval confirms it for a target. */
export const confirmGroup = (
  targetIndex: number,
  { platform, id, title }: PromotionTargetGroup
): PromotionGroupChoice => ({
  targetIndex,
  ...(platform === "tg" ? { telegramId: id } : { telegramId: null, whatsappId: id }),
  title,
})
/** Said of every WhatsApp group: the bot isn't there. */
export const POSTED_BY_HAND = "Lo pubblica PoliNetwork a mano"

/** Whether a confirmed destination is one the bot can post in: a Telegram group. Channels are always by hand. */
export function postedByBot(
  targets: readonly PromotionTarget[],
  { targetIndex, telegramId }: Pick<PromotionGroupChoice, "targetIndex" | "telegramId">
) {
  const kind = targets[targetIndex]?.kind
  return telegramId !== null && !!kind && (namesGroups(kind) || kind === "other")
}
/** The confirmed destinations' names, each once, split between the bot and whoever posts by hand. */
export function splitByBot(p: Pick<Promotion, "content" | "resolution">) {
  const groups = p.resolution?.groups ?? []
  const names = (bot: boolean) => [
    ...new Map(
      groups
        .filter((group) => postedByBot(p.content.targets, group) === bot)
        .map((group) => {
          const ref = confirmedGroup(group)
          return [ref ? groupKey(ref) : group.title, group.title]
        })
    ).values(),
  ]
  return { bot: names(true), byHand: names(false) }
}

/** The text's limit: a Telegram message, or a photo's caption once a poster is added. */
export const textLimit = (poster: string | null) => (poster ? PROMOTION_CAPTION_MAX : PROMOTION_TEXT_MAX)

/** The message as the bot sends it: the link on a line of its own. */
export const deliveredText = ({ text, link }: Pick<PromotionContent, "text" | "link">) =>
  link ? `${text}\n${link}` : text
/** Whether text and link fit one Telegram message together, as the backend asks when a request is sent. */
export const fitsTelegram = (content: Pick<PromotionContent, "text" | "link" | "poster">) =>
  deliveredText(content).length <= textLimit(content.poster)

export const DELIVERY_STATE_LABEL = {
  pending: "In attesa",
  sending: "In invio",
  sent: "Pubblicato",
  failed: "Non riuscito",
  unknown: "Da verificare",
} satisfies Record<PromotionDeliveryState, string>
export const DELIVERY_STATE_TONE = {
  pending: "neutral",
  sending: "brand",
  sent: "success",
  failed: "danger",
  unknown: "warning",
} as const satisfies Record<PromotionDeliveryState, "neutral" | "brand" | "warning" | "success" | "danger">
/** Why the bot did not post in a group, for reviewers. `rate_limited` covers the bot's own passing problems too. */
const DELIVERY_REASON_TEXT = {
  not_in_group: "Il bot non è nel gruppo.",
  no_rights: "Il bot non ha i permessi per scrivere nel gruppo.",
  rate_limited: "Il bot non è riuscito a inviare in quel momento.",
  invalid: "Telegram non ha accettato il messaggio.",
  late: "Il tempo per pubblicare è finito: un’ora dall’orario previsto, o la scadenza della promozione.",
  offline: "Il bot non era raggiungibile.",
  no_answer: "Il bot non ha confermato l’invio.",
  not_posted: "Chi ha controllato il gruppo non ha trovato il messaggio.",
  association_inactive: "L’associazione non è attiva.",
  cancelled: "L’invio è stato fermato prima di questo gruppo.",
} satisfies Record<NonNullable<PromotionDelivery["reason"]>, string>
const reasonTexts = new Map<string, string>(Object.entries(DELIVERY_REASON_TEXT))
/** What a reviewer reads under a group's state; null when the state says it all. */
export function deliveryNote({ state, reason }: Pick<PromotionDelivery, "state" | "reason">) {
  if (state === "unknown")
    return "Il bot non ha confermato l’invio: il messaggio potrebbe essere nel gruppo. Aprilo su Telegram e controlla."
  if (state === "sent" || state === "sending") return null
  // A reason only a newer backend knows.
  const text = reason && (reasonTexts.get(reason) ?? "Il bot non è riuscito a pubblicare.")
  if (state === "pending") return text ? `${text} Riprova da solo.` : null
  return text
}

type BotState = Pick<Promotion, "deliveries" | "posts">
/** Whether the bot is posting in a group, or may have: the message can't be marked published before it is known. */
export const deliveryInDoubt = ({ deliveries }: Pick<Promotion, "deliveries">) =>
  deliveries.some((d) => d.state === "sending" || d.state === "unknown")
/** Whether the message is in a group, or may be: nobody can reject, withdraw or reschedule the promotion any more. */
export const deliveryStarted = (p: BotState) => p.posts.some((post) => post.posted) || deliveryInDoubt(p)
/** Whether a group waits for a reviewer: the bot did not post there, or may have. Representatives never see it. */
export const needsCheck = ({ deliveryIssues }: Partial<Pick<Promotion, "deliveryIssues">>) =>
  !!deliveryIssues && deliveryIssues.failed + deliveryIssues.unknown > 0

/** Cuts a text to `limit` characters, ending with an ellipsis; `cut` says whether anything was left out. */
export function cutText(text: string, limit: number) {
  const trimmed = text.trim()
  if (trimmed.length <= limit) return { text: trimmed, cut: false }
  return { text: `${withoutHalfEmoji(trimmed.slice(0, limit - 1)).trimEnd()}…`, cut: true }
}
/** A cut counts UTF-16 units: one that falls inside an emoji leaves a lone high surrogate, which no text accepts. */
export function withoutHalfEmoji(text: string) {
  const last = text.charCodeAt(text.length - 1)
  return last >= 0xd800 && last <= 0xdbff ? text.slice(0, -1) : text
}

/**
 * The date proposed when none is known: three days from now on the next full hour, and a day more, so that it still
 * meets the notice (`meetsNotice`, exact to the millisecond) while the form is being filled in.
 */
export function earliestDesiredAt(now = Date.now()) {
  return new Date(Math.ceil((now + PROMOTION_MIN_NOTICE_DAYS * DAY) / HOUR) * HOUR + DAY).toISOString()
}
/** Whether a desired date is far enough ahead to be sent now. */
export const meetsNotice = (desiredAt: string, now = Date.now()) =>
  Date.parse(desiredAt) >= now + PROMOTION_MIN_NOTICE_DAYS * DAY

/**
 * A target being edited: every kind's fields at once, so switching Tipo keeps what was typed. `examName` only names
 * the exam chosen from the search.
 */
export type TargetDraft = {
  kind: PromotionTargetKind
  courseCode: number | null
  level: PromotionLevel | null
  examCode: string
  examName: string
  description: string
  /** The groups chosen for this destination; empty leaves the choice to PoliNetwork. */
  groups: readonly PromotionTargetGroup[]
}
export const EMPTY_TARGET: TargetDraft = {
  kind: "poliassociazioni",
  courseCode: null,
  level: null,
  examCode: "",
  examName: "",
  description: "",
  groups: [],
}
export function targetDraft(target: PromotionTarget): TargetDraft {
  return {
    ...EMPTY_TARGET,
    kind: target.kind,
    courseCode: "courseCode" in target ? target.courseCode : null,
    level: target.kind === "levelGeneral" ? target.level : null,
    examCode: target.kind === "examGroup" ? target.examCode : "",
    description: target.kind === "other" ? target.description : "",
    groups: chosenGroups(target),
  }
}
/** A row after a change: its groups go once it names another kind, course, level or exam. */
export function editTarget(draft: TargetDraft, change: Partial<TargetDraft>): TargetDraft {
  const next = { ...draft, ...change }
  const same =
    next.kind === draft.kind &&
    next.courseCode === draft.courseCode &&
    next.level === draft.level &&
    next.examCode === draft.examCode
  return same ? next : { ...next, groups: [] }
}
export type DraftResult = { target: PromotionTarget; error: null } | { target: null; error: string }
/** The target a row names, or what it still lacks (in Italian), numbered as the form shows it. */
export function targetFromDraft(draft: TargetDraft, number: number): DraftResult {
  const where = `Destinatario ${number}`
  const ok = (target: PromotionTarget): DraftResult => ({ target, error: null })
  const missing = (what: string): DraftResult => ({ target: null, error: `${where}: ${what}` })
  const groups = [...draft.groups]
  switch (draft.kind) {
    case "poliassociazioni":
      return ok({ kind: "poliassociazioni" })
    case "courseBroadcast":
      return draft.courseCode === null
        ? missing("scegli il corso.")
        : ok({ kind: "courseBroadcast", courseCode: draft.courseCode })
    case "courseAll":
      return draft.courseCode === null
        ? missing("scegli il corso.")
        : ok({ kind: "courseAll", courseCode: draft.courseCode, groups })
    case "levelGeneral":
      return draft.level === null
        ? missing("scegli il livello.")
        : ok({ kind: "levelGeneral", level: draft.level, groups })
    case "examGroup":
      return /^[0-9]{6}$/.test(draft.examCode)
        ? ok({ kind: "examGroup", examCode: draft.examCode, courseCode: draft.courseCode, groups })
        : missing("cerca e scegli l’esame.")
    case "other":
      return draft.description.trim()
        ? ok({ kind: "other", description: draft.description.trim() })
        : missing("descrivi il destinatario.")
  }
}

/** A target in words: "Tutti i gruppi di Ingegneria Informatica". `exams` names the exam codes it knows. */
export function describeTarget(
  target: PromotionTarget,
  catalogue: CourseCatalogue | null,
  exams: ReadonlyMap<string, string> = new Map()
) {
  switch (target.kind) {
    case "poliassociazioni":
      return "Canale PoliAssociazioni"
    case "courseBroadcast":
      return `Canale broadcast di ${courseName(catalogue, target.courseCode)}`
    case "courseAll":
      return `Tutti i gruppi di ${courseName(catalogue, target.courseCode)}`
    case "levelGeneral":
      return `Gruppo generale ${PROMOTION_LEVEL_LABEL[target.level]}`
    case "examGroup": {
      const exam = exams.get(target.examCode)
      const name = exam ? `${exam} (${target.examCode})` : target.examCode
      return target.courseCode === null
        ? `Gruppo dell’esame ${name}`
        : `Gruppo dell’esame ${name}, ${courseName(catalogue, target.courseCode)}`
    }
    case "other":
      return `Altro: ${target.description}`
  }
}

/** Whether an event is over: at its end, or a day after it starts without one (as the website's calendar counts it). */
export function eventOver(content: { startsAt: string | null; endsAt: string | null }, now = Date.now()) {
  if (content.endsAt) return Date.parse(content.endsAt) <= now
  return !!content.startsAt && Date.parse(content.startsAt) + DAY <= now
}

/**
 * "Chiedi una promozione" from an event: for an association that represents its organizer or a co-organizer credited
 * on the website, once it has a published version, isn't cancelled and isn't over (and, for an event of the Direttivo,
 * unless its organizer declined). The associations the viewer may ask for, among
 * `own` (those they represent and that are active).
 */
export function promotableFor<T extends { id: string }>(
  event: Pick<CalendarEvent, "associationId" | "status" | "published" | "managedBy" | "organizerConsent">,
  own: readonly T[],
  now = Date.now()
): T[] {
  if (!event.published || event.status === "cancelled" || eventOver(event.published.content, now)) return []
  const credited = new Set(event.published.coOrganizers.map((a) => a.id))
  // The Direttivo's event names its organizer on the website only with its consent: one that declined can't promote it.
  const declined =
    event.managedBy === "polinetwork" && event.organizerConsent?.decision === "declined" ? event.associationId : null
  return own.filter((a) => a.id !== declined && (a.id === event.associationId || credited.has(a.id)))
}

/**
 * The form's starting point from an event's published version: its title and Italian description (cut to what the
 * limit leaves beside the link, `cut` then says so), link and poster; desired three days before it starts, or the earliest date allowed, without its
 * day of margin when only that would fall after the start; no targets.
 */
export function promotionFromEvent(event: Pick<CalendarEvent, "published">, now = Date.now()) {
  const content = event.published?.content
  if (!content) return null
  const poster = content.poster
  const title = cutText(content.title, PROMOTION_TITLE_MAX)
  const link = content.link || null
  // The link goes in the same message: with one longer than the message itself, only the text's own limit is left.
  const limit = textLimit(poster)
  const room = link ? limit - link.length - 1 : limit
  const text = cutText(content.descriptionIt, room > 0 ? room : limit)
  const earliest = earliestDesiredAt(now)
  const targets: PromotionTarget[] = []
  const startsAt = content.startsAt ? Date.parse(content.startsAt) : Number.NaN
  const before = startsAt - PROMOTION_MIN_NOTICE_DAYS * DAY
  const tight = Date.parse(earliest) - DAY
  const soonest = Date.parse(earliest) >= startsAt && tight < startsAt ? new Date(tight).toISOString() : earliest
  return {
    title: title.text,
    text: text.text,
    link,
    poster,
    desiredAt: before >= Date.parse(earliest) ? new Date(before).toISOString() : soonest,
    deadlineAt: null,
    targets,
    noteForReviewers: "",
    cut: text.cut || title.cut,
  }
}

/** One line of the timeline, in words. `scheduled` formats the scheduled time. */
export function promotionTransitionLabel(t: PromotionTransition, format: (iso: string) => string) {
  if (t.kind === "comment") return t.internal ? "Nota interna" : "Commento"
  if (!t.from) return "Bozza creata"
  switch (t.to) {
    case "submitted":
      return t.from === "changes_requested" ? "Inviata di nuovo a PoliNetwork" : "Inviata a PoliNetwork"
    case "changes_requested":
      return "Modifiche richieste"
    case "approved":
      return "Approvata"
    case "scheduled": {
      const at = t.data?.at
      return at ? `Programmata per ${format(at)}` : "Programmata"
    }
    case "published":
      return "Pubblicata"
    case "rejected":
      return "Rifiutata"
    case "withdrawn":
      return "Ritirata"
    default:
      return "Aggiornata"
  }
}

/**
 * The message a confirmed group's publication links to: by its ID on Telegram or WhatsApp, or by name for a channel the bot
 * doesn't know. Never by position, since `published.links` keeps no `resolutionIndex` and needn't follow the resolution's order.
 */
export function publishedLink(
  published: Promotion["published"],
  group: Pick<PromotionGroupChoice, "telegramId" | "whatsappId" | "title">
) {
  const ref = confirmedGroup(group)
  const found =
    published?.links.filter((link) => {
      const posted = confirmedGroup(link)
      if (!ref || !posted) return !ref && !posted && link.title === group.title
      return groupKey(posted) === groupKey(ref)
    }) ?? []
  // One group may serve two targets, each with an entry: the one that has a link says where the message is.
  return found.find((link) => link.url) ?? found[0] ?? null
}

/** The 15-day rule's conflicts of both platforms, as the pages list them: Telegram's first. */
export type AnyConflict = PromotionConflict | PromotionWhatsappConflict
export const allConflicts = (answer: {
  conflicts: readonly PromotionConflict[]
  whatsappConflicts: readonly PromotionWhatsappConflict[]
}): AnyConflict[] => [...answer.conflicts, ...answer.whatsappConflicts]
/** "Il gruppo X ha già una promozione il …; prima data libera …", for the reviewer before confirming. */
export const conflictText = (conflict: AnyConflict, format: (iso: string) => string) =>
  `Il gruppo ${conflict.title} ha già una promozione il ${format(conflict.at)} (${conflict.associationName}); prima data libera ${format(conflict.nextFreeAt)}.`
/** The latest of the conflicts' own free dates: free for each group alone, not yet for all of them together. */
export const firstFreeAt = (conflicts: readonly AnyConflict[]) =>
  conflicts.reduce<string | null>(
    (latest, c) => (!latest || Date.parse(c.nextFreeAt) > Date.parse(latest) ? c.nextFreeAt : latest),
    null
  )
/**
 * The first date free in every chosen group at once, to suggest in "Chiedi modifiche". Each conflict's `nextFreeAt`
 * reads only its own group, so the latest of them may still be within 15 days of another group's promotion: `recheck`
 * (`checkPromotionGroups` at that date) asks again until no group clashes. Each answer moves the date forward, so it
 * ends; null after `attempts` checks, or with no conflicts to start from. `notBefore` is the earliest date to suggest.
 */
export async function jointFreeAt(
  conflicts: readonly AnyConflict[],
  recheck: (at: string) => Promise<readonly AnyConflict[]>,
  attempts = 10,
  notBefore: string | null = null
) {
  // A date the representatives couldn't follow (inside the notice) is no help: start from `notBefore` when it is later.
  let candidate = firstFreeAt(conflicts)
  if (candidate && notBefore && Date.parse(notBefore) > Date.parse(candidate)) candidate = notBefore
  for (let attempt = 0; candidate && attempt < attempts; attempt++) {
    const more = await recheck(candidate)
    if (!more.length) return candidate
    const next = firstFreeAt(more)
    // A backend whose free date doesn't move forward would ask forever.
    if (!next || Date.parse(next) <= Date.parse(candidate)) return null
    candidate = next
  }
  return null
}

type Schedule = Pick<Promotion, "status" | "scheduledAt"> & Partial<BotState & Pick<Promotion, "delivery">>
/** Whether the bot still has groups to post in. A representative, who sees no state, gives it its hour. */
function botAtWork({ delivery, deliveries = [], posts = [], scheduledAt }: Schedule, now: number) {
  if (delivery !== "bot") return false
  if (deliveries.length) return deliveries.some((d) => d.state === "pending" || d.state === "sending")
  return posts.some((post) => !post.posted) && !!scheduledAt && now < Date.parse(scheduledAt) + HOUR
}
/** Scheduled but not marked published once its time has passed, unless the bot is still posting it. */
export const isOverdue = (p: Schedule, now = Date.now()) =>
  p.status === "scheduled" && !!p.scheduledAt && Date.parse(p.scheduledAt) < now && !botAtWork(p, now)

/**
 * The queue's order: the backend's (submitted first, then by desired date), except that what else waits for the reviewer
 * comes right after the submitted ones: a group the bot did not post in, or may have ("Da controllare"), then scheduled
 * promotions whose time passed ("In ritardo"), by scheduled time.
 */
export function sortQueue<T extends Schedule & Pick<Promotion, "content"> & Partial<Pick<Promotion, "deliveryIssues">>>(
  promotions: readonly T[],
  now = Date.now()
) {
  const late = (p: T) => (isOverdue(p, now) ? Date.parse(p.scheduledAt ?? "") : null)
  return [...promotions].sort((a, b) => {
    const [lateA, lateB] = [late(a), late(b)]
    return (
      Number(b.status === "submitted") - Number(a.status === "submitted") ||
      Number(needsCheck(b)) - Number(needsCheck(a)) ||
      Number(lateB !== null) - Number(lateA !== null) ||
      (lateA !== null && lateB !== null ? lateA - lateB : 0) ||
      Date.parse(a.content.desiredAt) - Date.parse(b.content.desiredAt)
    )
  })
}

/** Whether every target has at least one confirmed destination, and every group target a group. */
export function groupsComplete(targets: readonly PromotionTarget[], groups: readonly PromotionGroupChoice[]) {
  return targets.every((target, index) => {
    const chosen = groups.filter((group) => group.targetIndex === index)
    return (
      chosen.length > 0 &&
      chosen.every((group) => group.title.trim() && (!namesGroups(target.kind) || confirmedGroup(group) !== null))
    )
  })
}

/** When the reviewers approved the promotion: the last transition into "approved", or null before it. */
export const approvedAt = (p: Pick<Promotion, "transitions">) =>
  p.transitions.findLast((t) => t.kind === "transition" && t.to === "approved")?.at ?? null

/** What a promotion's page shows of its schedule: only while it is scheduled, since the history keeps the rest. */
export const shownScheduledAt = (p: Pick<Promotion, "status" | "scheduledAt">) =>
  p.status === "scheduled" ? p.scheduledAt : null

/** The refusal the backend gives when the promotion changed since the revision that was sent (translated). */
export const STALE_PROMOTION = "Nel frattempo la richiesta è cambiata. Ricarica la pagina e riprova."

const COPY_THEN_RELOAD =
  "Copia quello che hai scritto qui, poi ricarica la pagina per vederla: ricaricando, il testo si perde."

/**
 * What a dialog compares to know whether a refused command may be sent again: the promotion's state, date and text, and
 * the groups where the bot needs someone, with its attempts (one a colleague settled or retried is no longer what the
 * dialog showed, even if the new attempt ended the same way).
 */
export type PromotionSnapshot = Pick<Promotion, "status" | "scheduledAt" | "content"> &
  Partial<Pick<Promotion, "delivery" | "deliveries">>
const issuesKey = ({ delivery = "manual", deliveries = [] }: PromotionSnapshot) =>
  [
    delivery,
    ...deliveries.flatMap((d) =>
      d.state === "failed" || d.state === "unknown" ? [`${d.telegramId}:${d.state}:${d.attempts}`] : []
    ),
  ].join()
/**
 * A content to compare, without the groups' titles: the backend writes the directory's again at every save. Both sides
 * come out of the contract's schema, which fixes the order of the keys.
 */
export const contentKey = (content: PromotionContent) =>
  JSON.stringify({
    ...content,
    targets: content.targets.map((target) =>
      namesGroups(target.kind) ? { ...target, groups: chosenGroups(target).map(groupKey) } : target
    ),
  })
const samePromotion = (a: PromotionSnapshot, b: PromotionSnapshot) =>
  a.status === b.status &&
  a.scheduledAt === b.scheduledAt &&
  issuesKey(a) === issuesKey(b) &&
  contentKey(a.content) === contentKey(b.content)

/**
 * Sends a command with `revision`; if the backend answers that the promotion changed (a comment does that, with
 * nothing the sender wrote), reads it again with `read`. One in the same state, date and content, as the
 * dialog started from (`started`), is sent the command again, once, with the new revision. Otherwise it throws what
 * changed, so the dialog stays open with what the user typed. Returns the revision the command was sent with.
 */
export async function sendWithFreshRevision<T extends PromotionSnapshot & Pick<Promotion, "revision">>({
  started,
  revision,
  read,
  send,
}: {
  started: PromotionSnapshot
  revision: number
  read: () => Promise<T>
  send: (revision: number) => Promise<object>
}) {
  try {
    await send(revision)
    return revision
  } catch (error) {
    if (!(error instanceof Error) || error.message !== STALE_PROMOTION) throw error
    console.error(error)
    const fresh = await read()
    if (samePromotion(started, fresh)) {
      await send(fresh.revision)
      return fresh.revision
    }
    throw new Error(
      fresh.status !== started.status
        ? `Nel frattempo la richiesta è passata a «${PROMOTION_STATUS_LABEL[fresh.status]}». ${COPY_THEN_RELOAD}`
        : `Nel frattempo qualcuno ha modificato la richiesta. ${COPY_THEN_RELOAD}`
    )
  }
}
