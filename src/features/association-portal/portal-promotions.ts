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
export const POSTED_BY_HAND = "Pubblicato a mano da PoliNetwork"

/** The text's limit: a Telegram message, or a photo's caption once a poster is added. */
export const textLimit = (poster: string | null) => (poster ? PROMOTION_CAPTION_MAX : PROMOTION_TEXT_MAX)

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
 * The form's starting point from an event's published version: its title and Italian description (cut to the limit,
 * `cut` then says so), link and poster; desired three days before it starts, or the earliest date allowed, without its
 * day of margin when only that would fall after the start; no targets.
 */
export function promotionFromEvent(event: Pick<CalendarEvent, "published">, now = Date.now()) {
  const content = event.published?.content
  if (!content) return null
  const poster = content.poster
  const title = cutText(content.title, PROMOTION_TITLE_MAX)
  const text = cutText(content.descriptionIt, textLimit(poster))
  const earliest = earliestDesiredAt(now)
  const targets: PromotionTarget[] = []
  const startsAt = content.startsAt ? Date.parse(content.startsAt) : Number.NaN
  const before = startsAt - PROMOTION_MIN_NOTICE_DAYS * DAY
  const tight = Date.parse(earliest) - DAY
  const soonest = Date.parse(earliest) >= startsAt && tight < startsAt ? new Date(tight).toISOString() : earliest
  return {
    title: title.text,
    text: text.text,
    link: content.link || null,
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

/** Scheduled but not marked published once its time has passed. */
export const isOverdue = (p: Pick<Promotion, "status" | "scheduledAt">, now = Date.now()) =>
  p.status === "scheduled" && !!p.scheduledAt && Date.parse(p.scheduledAt) < now

/**
 * The queue's order: the backend's (submitted first, then by desired date), except that scheduled promotions whose time
 * passed come right after the submitted ones, by scheduled time, since they too wait for the reviewer ("In ritardo").
 */
export function sortQueue<T extends Pick<Promotion, "status" | "content" | "scheduledAt">>(
  promotions: readonly T[],
  now = Date.now()
) {
  const late = (p: T) => (isOverdue(p, now) ? Date.parse(p.scheduledAt ?? "") : null)
  return [...promotions].sort((a, b) => {
    const [lateA, lateB] = [late(a), late(b)]
    return (
      Number(b.status === "submitted") - Number(a.status === "submitted") ||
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

/** What a dialog compares to know whether a refused command may be sent again: the promotion's state, date and text. */
export type PromotionSnapshot = Pick<Promotion, "status" | "scheduledAt" | "content">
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
  a.status === b.status && a.scheduledAt === b.scheduledAt && contentKey(a.content) === contentKey(b.content)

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
