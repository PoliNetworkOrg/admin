// Agent mode only: a copy of the backend's promotion requests (backend#279, `associationPromotions`), so the fake portal
// applies the same states, permissions, revisions, 15-day rule and refusals. Keep it in sync with the backend, like the
// event copy in `portal.fake-events.server.ts`. Notifications are only logged.

import { randomUUID } from "node:crypto"

import { TRPCError } from "@trpc/server"

import { degreeCodes } from "./portal-courses.ts"
import {
  chosenGroups,
  confirmedGroup,
  contentKey,
  fitsTelegram,
  type GroupRef,
  groupKey,
  postedByBot,
} from "./portal-promotions.ts"
import {
  type CatalogueCourse,
  MAX_PROMOTION_GROUPS,
  PROMOTION_CAPTION_MAX,
  PROMOTION_GROUP_GAP_DAYS,
  PROMOTION_GROUP_KINDS,
  PROMOTION_MIN_NOTICE_DAYS,
  type Promotion,
  type PromotionCommand,
  type PromotionContent,
  type PromotionDelivery,
  type PromotionDeliveryMode,
  type PromotionExam,
  type PromotionFoundGroup,
  type PromotionFreeDate,
  type PromotionGroup,
  type PromotionGroupChoice,
  type PromotionQueueFilter,
  type PromotionStatus,
  type PromotionTarget,
  type PromotionTransition,
} from "./portal.contract.ts"
import type { CreditService } from "./portal.fake-credits.server.ts"
import type { Record, Viewer } from "./portal.fake-service.server.ts"

const DAY = 86_400_000
const GAP = PROMOTION_GROUP_GAP_DAYS * DAY
/** The backend's transition actor for what no one did by hand (backend#279: `system`), and the name pages show. */
const SYSTEM = "system"
const SYSTEM_NAME = "PoliNetwork"

/** A promotion as the backend stores it: subjects, not names, and every transition, internal ones included. */
export type StoredPromotion = {
  id: string
  associationId: string
  eventId: string | null
  authorSub: string
  authorName: string
  submittedBySub: string | null
  status: PromotionStatus
  revision: number
  content: PromotionContent
  resolution: { groups: PromotionGroupChoice[] } | null
  scheduledAt: string | null
  delivery: PromotionDeliveryMode
  /** With `delivery: "bot"`, the state of each Telegram group. */
  deliveries: StoredDelivery[]
  published: Promotion["published"]
  createdAt: string
  updatedAt: string
  transitions: (PromotionTransition & { actorSub: string })[]
}

/**
 * A Telegram group's row, without its title. `askedAt`: when the bot was last asked to post there. `postAt`: when it is
 * planned, as the 15-day rule counts it.
 */
export type StoredDelivery = Omit<PromotionDelivery, "title"> & { askedAt: string | null; postAt: string }

/** A Polimi exam of the newest loaded academic year not after the current one, with the courses whose tracks include it (`polimi_track_exams`). */
export type SampleExam = PromotionExam & { courses: number[] }

/** A group of the directory, with what its labels and exam links say it is about. */
export type SampleGroup = PromotionFoundGroup &
  Pick<PromotionGroup, "tag"> & {
    hide: boolean
    courses: number[]
    levels: CatalogueCourse["level"][]
    /** With a course, that course's edition of the exam only. */
    exams: { examCode: string; courseCode: number | null }[]
  }

/** What the 15-day rule reads: one row per confirmed group of an approved, scheduled or published promotion. */
export type GroupRow = GroupRef & { promotionId: string; title: string; associationName: string; at: string }

/** The calendar event a promotion may come from, as the event store keeps it. */
type SourceEvent = {
  associationId: string | null
  managedBy: string
  status: string
  content: { poster: string | null }
  published: {
    content: { poster: string | null; coOrganizerIds: string[] }
    collaborationDecisions: { [associationId: string]: string | undefined }
  } | null
}

function fail(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST", message: string): never {
  throw new TRPCError({ code, message })
}

const groupKinds = new Set<string>(PROMOTION_GROUP_KINDS)
export const isGroupTarget = (target: PromotionTarget) => groupKinds.has(target.kind)
/** As the backend: the 15-day rule covers a target once a group is confirmed for it: any but channels. */
const mayHoldGroup = (target: PromotionTarget) => isGroupTarget(target) || target.kind === "other"
/** Still open: withdraw is possible from every one of these, reject from the last three. */
const BEFORE_PUBLICATION: PromotionStatus[] = ["draft", "submitted", "changes_requested", "approved", "scheduled"]
const EDITABLE: PromotionStatus[] = ["draft", "changes_requested"]
const HOLDS_GROUPS: PromotionStatus[] = ["approved", "scheduled", "published"]
const TOO_LONG = "The message and its link are at most 4096 characters, or 1024 with a poster"
const DEADLINE = "Schedule the promotion before its deadline"
const BOT_OFF = "The bot's posts are turned off"

// The bot's posts (backend#322, `promotion-delivery.ts`). There is no bot here: a group waits until the samples or a
// reviewer say otherwise.
const HOUR = 3_600_000
/** Posted from `at`, for an hour or until the promotion's deadline, whichever comes first. */
const postWindow = (at: string, deadlineAt: string | null) => {
  const end = Date.parse(at) + HOUR
  return { postAt: at, notAfter: new Date(deadlineAt ? Math.min(end, Date.parse(deadlineAt)) : end).toISOString() }
}
export const pendingDelivery = (
  telegramId: number,
  at: string,
  deadlineAt: string | null,
  now: string
): StoredDelivery => ({
  telegramId,
  state: "pending",
  attempts: 0,
  askedAt: null,
  messageId: null,
  link: null,
  reason: null,
  ...postWindow(at, deadlineAt),
  updatedAt: now,
})
const inDoubt = (d: Pick<StoredDelivery, "state">) => d.state === "sending" || d.state === "unknown"
const mayBePosted = (d: StoredDelivery) => d.state === "sent" || inDoubt(d)
const deliveryStarted = (p: Pick<StoredPromotion, "deliveries">) => p.deliveries.some(mayBePosted)
/** Nothing more will be posted: the groups still waiting are closed. */
function cancelPending(p: StoredPromotion, now: string) {
  p.deliveries = p.deliveries.map((d) =>
    d.state === "pending" ? { ...d, state: "failed", reason: "cancelled", updatedAt: now } : d
  )
}

/** When a promotion is (or was) in its groups: published, else scheduled, else desired. */
export const effectiveAt = (p: Pick<StoredPromotion, "published" | "scheduledAt" | "content">) =>
  p.published?.at ?? p.scheduledAt ?? p.content.desiredAt

/** The rows of `web_association_promotion_group`: the confirmed groups of every promotion that holds them. */
export function groupRows(promotions: readonly StoredPromotion[], associationName: (id: string) => string) {
  const rows: GroupRow[] = []
  for (const p of promotions) {
    if (!HOLDS_GROUPS.includes(p.status) || !p.resolution) continue
    const seen = new Set<string>()
    // Once published, only the groups it is in: an association that ended halfway leaves the rest free.
    const published =
      p.published &&
      new Set(
        p.published.links.flatMap((link) => {
          const group = confirmedGroup(link)
          return group ? [groupKey(group)] : []
        })
      )
    for (const choice of p.resolution.groups) {
      const target = p.content.targets[choice.targetIndex]
      const group = confirmedGroup(choice)
      if (!target || !mayHoldGroup(target) || !group || seen.has(groupKey(group))) continue
      if (published && !published.has(groupKey(group))) continue
      seen.add(groupKey(group))
      // The bot's own time where it posts, or may have.
      const row = p.deliveries.find((d) => d.telegramId === choice.telegramId && d.state !== "failed")
      rows.push({
        ...group,
        promotionId: p.id,
        title: choice.title,
        associationName: associationName(p.associationId),
        at: row?.postAt ?? effectiveAt(p),
      })
    }
  }
  return rows
}

/** The first time at or after `at` that is at least 15 days from every one of `others`. */
export function nextFreeAt(others: readonly number[], at: number) {
  let candidate = at
  for (;;) {
    const clash = others.find((other) => Math.abs(other - candidate) < GAP)
    if (clash === undefined) return candidate
    candidate = clash + GAP
  }
}

/**
 * The 15-day rule (RRI c. 8): for each confirmed group of `targets` (never channels, nor an "other" confirmed by name alone), every
 * other promotion in that group less than 15 days from `at`, with the first free time. `promotionId`'s own rows never
 * count, so rescheduling a promotion never clashes with itself.
 */
export function groupConflicts(
  rows: readonly GroupRow[],
  targets: readonly PromotionTarget[],
  groups: readonly PromotionGroupChoice[],
  at: string,
  promotionId: string
): (GroupRow & { nextFreeAt: string })[] {
  const time = Date.parse(at)
  const requested = new Set(
    groups.flatMap((choice) => {
      const target = targets[choice.targetIndex]
      const group = confirmedGroup(choice)
      return target && mayHoldGroup(target) && group ? [groupKey(group)] : []
    })
  )
  const others = rows.filter((row) => requested.has(groupKey(row)) && row.promotionId !== promotionId)
  return others
    .filter((row) => Math.abs(Date.parse(row.at) - time) < GAP)
    .map((row) => ({
      ...row,
      nextFreeAt: freeAt(
        others.filter((other) => groupKey(other) === groupKey(row)),
        at
      ),
    }))
    .sort((a, b) => a.platform.localeCompare(b.platform) || a.id - b.id || a.at.localeCompare(b.at))
}
const freeAt = (rows: readonly GroupRow[], at: string) =>
  new Date(
    nextFreeAt(
      rows.map((row) => Date.parse(row.at)),
      Date.parse(at)
    )
  ).toISOString()

/** Whether a link or a label ties a group to its target's exam, course or level, as the backend decides it. */
function isLinkedToTarget(
  group: SampleGroup,
  target: PromotionTarget,
  catalogue: readonly CatalogueCourse[],
  exams: readonly SampleExam[]
) {
  switch (target.kind) {
    case "levelGeneral":
      // A course's group is of its level too, but not one of the level's general groups, which cost less.
      return (
        !group.courses.length &&
        group.levels.some((level) =>
          target.level === "bachelor-master" ? level !== "single-cycle" : level === target.level
        )
      )
    case "courseAll": {
      const degree = degreeCodes([target.courseCode], catalogue)
      const inDegree = (codes: readonly number[]) => codes.some((code) => degree.has(code))
      return (
        inDegree(group.courses) ||
        group.exams.some(({ examCode, courseCode }) =>
          inDegree(
            courseCode === null ? (exams.find((exam) => exam.examCode === examCode)?.courses ?? []) : [courseCode]
          )
        )
      )
    }
    case "examGroup": {
      const degree = target.courseCode === null ? null : degreeCodes([target.courseCode], catalogue)
      return group.exams.some(
        ({ examCode, courseCode }) =>
          examCode === target.examCode && (!degree || courseCode === null || degree.has(courseCode))
      )
    }
    default:
      return true
  }
}

type Confirmed = PromotionGroupChoice & { delivery: StoredDelivery | null }
/** The confirmed destinations, each with the bot's row for it: none for the ones by hand. */
const destinations = (p: StoredPromotion): Confirmed[] =>
  (p.resolution?.groups ?? []).map((choice) => ({
    ...choice,
    delivery: postedByBot(p.content.targets, choice)
      ? (p.deliveries.find((d) => d.telegramId === choice.telegramId) ?? null)
      : null,
  }))
const isPosted = ({ delivery }: Confirmed) => delivery?.state === "sent"
/** Where the bot posted, or may have, as a publication: its time is the last one's. */
function publishedByBot(p: StoredPromotion): Promotion["published"] {
  const last = p.deliveries
    .flatMap((d) => (mayBePosted(d) && d.askedAt ? [d.askedAt] : []))
    .sort()
    .at(-1)
  if (!last) return null
  return {
    at: last,
    links: destinations(p).flatMap(({ delivery, targetIndex: _, ...group }) =>
      delivery && mayBePosted(delivery) ? [{ ...group, url: delivery.link }] : []
    ),
  }
}
/** The groups the bot posts in: the confirmed Telegram ones, each once. Channels are always by hand. */
const botGroups = (p: StoredPromotion) => [
  ...new Set(
    (p.resolution?.groups ?? []).flatMap((choice) =>
      choice.telegramId !== null && postedByBot(p.content.targets, choice) ? [choice.telegramId] : []
    )
  ),
]

/** An approved representation of an association that is neither archived nor deleted. */
const represents = (r: Record, sub: string) =>
  r.status !== "archived" && !r.deletedAt ? r.members.find((m) => m.sub === sub && m.active) : undefined

export type PromotionDependencies = {
  registry: { get(id: string): Promise<Record | null>; list(): Promise<Record[]> }
  catalogue: () => Promise<CatalogueCourse[]>
  exams: readonly SampleExam[]
  groups: readonly SampleGroup[]
  /** The calendar event, as stored, for a promotion made from one. */
  event: (id: string) => Promise<SourceEvent | null>
  /** Whether a URL is an image uploaded through the portal. */
  isUpload: (url: string) => boolean
  /** Promotion credits (backend#280): the cost, the submit check, the debit at approval and the reversal. */
  credits?: Pick<CreditService, "cost" | "checkSubmit" | "prepareDebit" | "planRelease">
  /** The switch `association-promotions-bot`; without it, off. */
  bot?: () => boolean
}

export function createPromotionService(deps: PromotionDependencies, seed: StoredPromotion[] = []) {
  const promotions = new Map(seed.map((p) => [p.id, p]))
  const reviewer = (v: Viewer) => !!v.promotionReviewer
  const byId = async () => new Map((await deps.registry.list()).map((r) => [r.id, r]))
  const nameOf = (associations: Map<string, Record>) => (id: string) => associations.get(id)?.profile.name ?? ""

  const found = (query: string) => {
    const q = query.trim().toLocaleLowerCase("it")
    return deps.groups.filter((group) =>
      [group.title, group.tag ?? "", ...group.labels].some((text) => text.toLocaleLowerCase("it").includes(q))
    )
  }
  const directory = new Map(deps.groups.map((group) => [groupKey(group), group]))

  /** The chosen groups that nothing ties to their target, or that no longer exist: for the reviewer to look at. */
  async function unlinkedGroups(c: PromotionContent): Promise<Promotion["unlinkedGroups"]> {
    const catalogue = await deps.catalogue()
    return c.targets.flatMap((target, targetIndex) =>
      chosenGroups(target).flatMap(({ platform, id }) => {
        const group = directory.get(groupKey({ platform, id }))
        return group && isLinkedToTarget(group, target, catalogue, deps.exams) ? [] : [{ targetIndex, platform, id }]
      })
    )
  }

  /** Why the bot cannot post it, whatever the switch says. */
  function botRefusal(p: StoredPromotion) {
    if (!botGroups(p).length) return "The bot posts only in Telegram groups, and none is confirmed"
    if (!fitsTelegram(p.content)) return TOO_LONG
    if (p.content.poster && !deps.isUpload(p.content.poster))
      return "The bot can only post a poster uploaded through the portal"
    return null
  }

  function present(p: StoredPromotion, r: Record, v: Viewer, unlinked: Promotion["unlinkedGroups"] = []): Promotion {
    const member = represents(r, v.sub)
    const responsible = member?.role === "responsible"
    const open = EDITABLE.includes(p.status)
    const canEdit = !!member && r.status === "active" && open
    const titles = new Map(p.resolution?.groups.map((group) => [group.telegramId, group.title]))
    const deliveries = p.deliveries.map(({ askedAt: _, postAt: __, ...d }) => ({
      ...d,
      title: titles.get(d.telegramId) ?? String(d.telegramId),
    }))
    const inState = (state: PromotionDelivery["state"]) => p.deliveries.filter((d) => d.state === state).length
    return {
      id: p.id,
      associationId: p.associationId,
      associationName: r.profile.name,
      eventId: p.eventId,
      status: p.status,
      revision: p.revision,
      content: structuredClone(p.content),
      authorName: p.authorName,
      resolution: structuredClone(p.resolution),
      scheduledAt: p.scheduledAt,
      published: structuredClone(p.published),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      // Internal notes never leave the backend for anyone but a reviewer.
      transitions: p.transitions
        .filter((t) => reviewer(v) || !t.internal)
        .map(({ actorSub: _actor, ...t }) => structuredClone(t)),
      associationCourses: [...(r.published?.courses ?? [])],
      cost: deps.credits?.cost(p, r, [...promotions.values()]) ?? null,
      unlinkedGroups: unlinked,
      delivery: p.delivery,
      posts: deliveries.map((d) => {
        // Once published, also what a reviewer posted by hand where the bot could not. One in doubt is not posted yet.
        const links = p.published?.links.filter((link) => link.telegramId === d.telegramId) ?? []
        const posted = d.state === "sent" || (links.length > 0 && !inDoubt(d))
        const link = links.find(({ url }) => url)?.url ?? d.link
        return { telegramId: d.telegramId, title: d.title, posted, link: posted ? link : null }
      }),
      deliveries: reviewer(v) ? deliveries : [],
      // Once published, a group it was not posted in needs nothing more.
      deliveryIssues: {
        failed: reviewer(v) && p.status === "scheduled" ? inState("failed") : 0,
        unknown: reviewer(v) ? inState("unknown") : 0,
      },
      canUseBot:
        reviewer(v) &&
        !!deps.bot?.() &&
        r.status === "active" &&
        (p.status === "approved" || p.status === "scheduled") &&
        !deliveryStarted(p) &&
        !botRefusal(p),
      reviewer: reviewer(v),
      canEdit,
      canSubmit: canEdit && responsible,
      canWithdraw:
        !!member &&
        BEFORE_PUBLICATION.includes(p.status) &&
        !deliveryStarted(p) &&
        (responsible || (p.status === "draft" && p.authorSub === v.sub)),
      canComment: !!member || reviewer(v),
    }
  }
  /** Representatives, `associations:review` operators (read only) and reviewers see an association's promotions. */
  const sees = (r: Record, v: Viewer) => !!represents(r, v.sub) || v.operator || reviewer(v)

  /** The representatives of an active association ask for promotions, and choose the groups to ask for. */
  async function requireRequester(v: Viewer, associationId: string) {
    const r = await deps.registry.get(associationId)
    const allowed = !!r && !r.deletedAt && r.registered && r.status === "active" && !!represents(r, v.sub)
    if (!reviewer(v) && !allowed)
      fail("FORBIDDEN", "Only the representatives of an active association can request a promotion")
  }

  /**
   * The checks every saved content passes; `submit` adds the notice the backend asks at submission. Returns the content
   * as saved, with the groups' titles from the directory.
   */
  async function check(
    c: PromotionContent,
    stored: PromotionContent | null,
    eventPoster: string | null
  ): Promise<PromotionContent> {
    if (c.poster && c.poster !== stored?.poster && c.poster !== eventPoster && !deps.isUpload(c.poster))
      fail("BAD_REQUEST", "Upload the poster through the portal")
    if (c.poster && c.text.length > PROMOTION_CAPTION_MAX)
      fail("BAD_REQUEST", "A message with a poster is at most 1024 characters")
    // Two of the same target are one, whichever groups each names.
    const keys = c.targets.map((target) => JSON.stringify("groups" in target ? { ...target, groups: [] } : target))
    if (new Set(keys).size !== keys.length) fail("BAD_REQUEST", "List each target once")
    const catalogue = await deps.catalogue()
    for (const target of c.targets) {
      const code = "courseCode" in target ? target.courseCode : null
      if (code !== null) {
        const course = catalogue.find((candidate) => candidate.code === code)
        if (!course) fail("BAD_REQUEST", `Unknown course ${code}`)
        if (!course.active) fail("BAD_REQUEST", `Course ${code} is no longer offered`)
      }
      if (target.kind === "examGroup" && !deps.exams.some((exam) => exam.examCode === target.examCode))
        fail("BAD_REQUEST", `Unknown exam ${target.examCode}`)
    }
    if (c.deadlineAt && Date.parse(c.deadlineAt) < Date.parse(c.desiredAt))
      fail("BAD_REQUEST", "The deadline cannot be before the desired date")
    const chosen = c.targets.flatMap(chosenGroups)
    if (chosen.length > MAX_PROMOTION_GROUPS)
      fail("BAD_REQUEST", `Choose at most ${MAX_PROMOTION_GROUPS} groups in one request`)
    if (new Set(chosen.map(groupKey)).size !== chosen.length) fail("BAD_REQUEST", "Choose each group once in a request")
    const saved = structuredClone(c)
    for (const target of saved.targets) {
      if (!("groups" in target)) continue
      target.groups = target.groups.map(({ platform, id, title }) => {
        const group = directory.get(groupKey({ platform, id }))
        // One answer for both: whether a hidden group exists is not theirs to know.
        if (!group || group.hide) fail("BAD_REQUEST", `The group "${title}" is not available: choose another one`)
        return { platform, id, title: group.title }
      })
    }
    return saved
  }

  /** From an event: the association's own, or one it co-organizes and confirmed; published and not cancelled. */
  async function sourceEvent(eventId: string, associationId: string) {
    const e = await deps.event(eventId)
    if (!e) fail("NOT_FOUND", "Event not found")
    const confirmed = ["confirmed", "legacy", "polinetwork"].includes(
      e.published?.collaborationDecisions[associationId] ?? ""
    )
    const coOrganizer = !!e.published?.content.coOrganizerIds.includes(associationId) && confirmed
    if (e.associationId !== associationId && !coOrganizer)
      fail("FORBIDDEN", "Promote an event of the association or one it confirmed as co-organizer")
    // The Direttivo's event names its organizer on the website only with its consent: one that declined (in the version
    // online) can't promote it as its own.
    if (
      e.managedBy === "polinetwork" &&
      e.associationId === associationId &&
      e.published?.collaborationDecisions[associationId] === "declined"
    )
      fail("FORBIDDEN", "Promote an event of the association or one it confirmed as co-organizer")
    if (!e.published) fail("BAD_REQUEST", "Only a published event can be promoted")
    if (e.status === "cancelled") fail("BAD_REQUEST", "A cancelled event cannot be promoted")
    return e
  }
  const eventPosterOf = async (p: Pick<StoredPromotion, "eventId">) => {
    const e = p.eventId ? await deps.event(p.eventId) : null
    return e?.published?.content.poster ?? e?.content.poster ?? null
  }

  function notify(p: StoredPromotion, what: string) {
    console.info("[agent] Mail promozioni:", what, p.content.title)
  }

  return {
    async list(v: Viewer, associationId: string) {
      const r = await deps.registry.get(associationId)
      if (!r || r.deletedAt || !sees(r, v)) fail("NOT_FOUND", "Association not found")
      return [...promotions.values()]
        .filter((p) => p.associationId === associationId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((p) => ({ ...present(p, r, v), transitions: [] }))
    },
    async get(v: Viewer, id: string) {
      const p = promotions.get(id)
      const r = p && (await deps.registry.get(p.associationId))
      if (!p || !r || r.deletedAt || !sees(r, v)) fail("NOT_FOUND", "Promotion not found")
      return present(p, r, v, reviewer(v) ? await unlinkedGroups(p.content) : [])
    },
    /** Every association's promotions for reviewers: submitted first, then by desired date. */
    async queue(v: Viewer, filter: PromotionQueueFilter) {
      if (!reviewer(v)) fail("FORBIDDEN", "Promotion review permission is required")
      const associations = await byId()
      const from = filter.from ? Date.parse(filter.from) : Number.NEGATIVE_INFINITY
      const to = filter.to ? Date.parse(filter.to) : Number.POSITIVE_INFINITY
      return [...promotions.values()]
        .filter((p) => {
          const desired = Date.parse(p.content.desiredAt)
          const r = associations.get(p.associationId)
          return (
            !!r && !r.deletedAt && (!filter.status || p.status === filter.status) && desired >= from && desired <= to
          )
        })
        .sort(
          (a, b) =>
            Number(b.status === "submitted") - Number(a.status === "submitted") ||
            a.content.desiredAt.localeCompare(b.content.desiredAt)
        )
        .flatMap((p) => {
          const r = associations.get(p.associationId)
          return r ? [{ ...present(p, r, v), transitions: [] }] : []
        })
    },
    async create(
      v: Viewer,
      input: { id: string; associationId: string; content: PromotionContent; eventId?: string | undefined }
    ) {
      const r = await deps.registry.get(input.associationId)
      if (!r || r.deletedAt) fail("NOT_FOUND", "Association not found")
      if (r.status !== "active" || !r.registered || !represents(r, v.sub))
        fail("FORBIDDEN", "Only the representatives of an active association can request a promotion")
      const existing = promotions.get(input.id)
      if (existing) {
        if (
          existing.associationId !== input.associationId ||
          existing.authorSub !== v.sub ||
          existing.eventId !== (input.eventId ?? null)
        )
          fail("CONFLICT", "This promotion ID is already in use. Reload and try again.")
        // A retry that carries other content would lose it silently: the promotion was saved, but not like this.
        if (contentKey(existing.content) !== contentKey(input.content))
          fail("CONFLICT", "The promotion was already saved. Reload it before changing it.")
        return { id: existing.id }
      }
      const e = input.eventId ? await sourceEvent(input.eventId, input.associationId) : null
      const saved = await check(input.content, null, e ? (e.published?.content.poster ?? e.content.poster) : null)
      const now = new Date().toISOString()
      promotions.set(input.id, {
        id: input.id,
        associationId: input.associationId,
        eventId: input.eventId ?? null,
        authorSub: v.sub,
        authorName: v.name,
        submittedBySub: null,
        status: "draft",
        revision: 0,
        content: saved,
        resolution: null,
        scheduledAt: null,
        delivery: "manual",
        deliveries: [],
        published: null,
        createdAt: now,
        updatedAt: now,
        transitions: [
          {
            id: randomUUID(),
            kind: "transition",
            from: null,
            to: "draft",
            at: now,
            actorSub: v.sub,
            actorName: v.name,
            body: "",
            internal: false,
            data: null,
          },
        ],
      })
      return { id: input.id }
    },
    async command(v: Viewer, c: PromotionCommand) {
      const stored = promotions.get(c.id)
      const r = stored && (await deps.registry.get(stored.associationId))
      if (!stored || !r || r.deletedAt || !sees(r, v)) fail("NOT_FOUND", "Promotion not found")
      if (stored.revision !== c.revision) fail("CONFLICT", "The promotion changed, reload it")
      const p = structuredClone(stored)
      const member = represents(r, v.sub)
      const responsible = member?.role === "responsible"
      const now = new Date().toISOString()
      // What the credits write once nothing else can refuse the command: the debit, or the reversal.
      let commitCredits = () => {}
      const record = (
        to: PromotionStatus | null,
        body = "",
        internal = false,
        data: PromotionTransition["data"] = null,
        by = { actorSub: v.sub, actorName: v.name }
      ) => {
        p.transitions.push({
          id: randomUUID(),
          kind: to ? "transition" : "comment",
          from: to ? p.status : null,
          to,
          at: now,
          ...by,
          body,
          internal,
          data,
        })
        if (to) p.status = to
        // Every transition and every non-internal comment emails the author and the submitter.
        if (!internal) notify(p, to ?? "comment")
      }
      const representative = () => {
        if (!member) fail("FORBIDDEN", "Only the association's representatives can do this")
      }
      const active = () => {
        if (r.status !== "active")
          fail("FORBIDDEN", "The association is not active: its representatives can only withdraw and comment")
      }
      const review = () => {
        if (!reviewer(v)) fail("FORBIDDEN", "Promotion review permission is required")
      }
      const from = (statuses: PromotionStatus[], message: string) => {
        if (!statuses.includes(p.status)) fail("CONFLICT", message)
      }
      /** The 15-day rule, under the backend's advisory lock per group: refused if any group would clash. */
      const free = async (groups: readonly PromotionGroupChoice[], at: string) => {
        const associations = await byId()
        const rows = groupRows(
          [...promotions.values()].filter((other) => other.id !== p.id),
          nameOf(associations)
        )
        if (groupConflicts(rows, p.content.targets, groups, at, p.id).length)
          fail("CONFLICT", "A group already has a promotion within 15 days")
      }
      // Or a group with the message would look free under the 15-day rule, and the credits would come back.
      const notStarted = () => {
        if (deliveryStarted(p))
          fail("CONFLICT", "The bot has already posted in a group, or may have: mark the promotion published instead")
      }
      switch (c.action) {
        case "save":
          representative()
          active()
          from(EDITABLE, "This promotion can no longer be changed")
          p.content = await check(c.content, p.content, await eventPosterOf(p))
          break
        case "submit":
          representative()
          active()
          if (!responsible) fail("FORBIDDEN", "Only a responsible can send a promotion to PoliNetwork")
          from(EDITABLE, "This promotion can no longer be sent")
          p.content = await check(p.content, p.content, await eventPosterOf(p))
          if (Date.parse(p.content.desiredAt) < Date.now() + PROMOTION_MIN_NOTICE_DAYS * DAY)
            fail("BAD_REQUEST", "Choose a desired date at least 3 days ahead")
          // Not when it is saved: a draft may be too long for now.
          if (!fitsTelegram(p.content)) fail("BAD_REQUEST", TOO_LONG)
          deps.credits?.checkSubmit(p, r, [...promotions.values()])
          p.submittedBySub = v.sub
          record("submitted")
          break
        case "withdraw":
          representative()
          from(BEFORE_PUBLICATION, "This promotion can no longer be withdrawn")
          if (!responsible && !(p.status === "draft" && p.authorSub === v.sub))
            fail("FORBIDDEN", "Only a responsible can withdraw this promotion")
          notStarted()
          p.deliveries = []
          {
            // Its groups are free again: the rows go with the status. Credits debited at approval may come back.
            const release = deps.credits?.planRelease(v, p) ?? null
            if (release) commitCredits = release.commit
            record("withdrawn", "", false, release ? { credits: release.outcome } : null)
          }
          break
        case "comment":
          if (c.internal && !reviewer(v)) fail("FORBIDDEN", "Only reviewers can write internal notes")
          if (!member && !reviewer(v))
            fail("FORBIDDEN", "Only the association's representatives and the reviewers can comment")
          record(null, c.body, c.internal)
          break
        case "requestChanges":
          review()
          from(["submitted"], "The promotion is not waiting for a decision")
          record("changes_requested", c.reason)
          break
        case "approve": {
          review()
          from(["submitted"], "The promotion is not waiting for a decision")
          // A suspended or archived association's promotions can still be rejected, sent back or marked published.
          if (r.status !== "active") fail("CONFLICT", "Reactivate the association before approving")
          for (const choice of c.groups) {
            const target = p.content.targets[choice.targetIndex]
            if (!target) fail("BAD_REQUEST", "Confirm the groups of the promotion's own targets")
            const group = confirmedGroup(choice)
            if (isGroupTarget(target) && !group)
              fail("BAD_REQUEST", "Choose a Telegram group the bot knows for each group target")
            if (choice.telegramId !== null && choice.whatsappId !== undefined)
              fail("BAD_REQUEST", "Confirm a Telegram group and a WhatsApp one separately")
            if (group && mayHoldGroup(target) && !directory.has(groupKey(group)))
              fail(
                "BAD_REQUEST",
                group.platform === "tg"
                  ? "Choose a Telegram group the bot knows for each group target"
                  : "Choose a WhatsApp group of the directory"
              )
          }
          // Each confirmed group is published to, and charged, once.
          const chosen = c.groups.flatMap((choice) => {
            const group = confirmedGroup(choice)
            return group ? [`${choice.targetIndex}:${groupKey(group)}`] : []
          })
          if (new Set(chosen).size !== chosen.length) fail("BAD_REQUEST", "Choose each group once for a target")
          if (p.content.targets.some((_, index) => !c.groups.some((choice) => choice.targetIndex === index)))
            fail("BAD_REQUEST", "Confirm at least one group or channel for each target")
          await free(c.groups, effectiveAt(p))
          commitCredits = deps.credits?.prepareDebit(v, p, r, c.groups, c.otherPrices) ?? commitCredits
          p.resolution = { groups: structuredClone(c.groups) }
          record("approved")
          break
        }
        case "reject":
          review()
          from(["submitted", "approved", "scheduled"], "This promotion can no longer be rejected")
          notStarted()
          p.deliveries = []
          {
            const release = deps.credits?.planRelease(v, p) ?? null
            if (release) commitCredits = release.commit
            record("rejected", c.reason, false, release ? { credits: release.outcome } : null)
          }
          break
        case "schedule":
          review()
          from(["approved", "scheduled"], "Approve the promotion before scheduling it")
          if (r.status !== "active") fail("CONFLICT", "Reactivate the association before approving")
          notStarted()
          if (c.delivery === "bot") {
            if (!deps.bot?.()) fail("CONFLICT", BOT_OFF)
            const refusal = botRefusal(p)
            if (refusal) fail("BAD_REQUEST", refusal)
          }
          if (Date.parse(c.at) < Date.now() - 60_000) fail("BAD_REQUEST", "Choose a time in the future")
          if (p.content.deadlineAt) {
            const left = Date.parse(p.content.deadlineAt) - Date.parse(c.at)
            // At the very deadline no time is left for the bot, though someone may still post by hand.
            if (left < 0 || (left === 0 && c.delivery === "bot")) fail("BAD_REQUEST", DEADLINE)
          }
          await free(p.resolution?.groups ?? [], c.at)
          p.scheduledAt = c.at
          p.delivery = c.delivery ?? "manual"
          p.deliveries =
            p.delivery === "bot" ? botGroups(p).map((id) => pendingDelivery(id, c.at, p.content.deadlineAt, now)) : []
          record("scheduled", "", false, { at: c.at })
          break
        case "retryDelivery": {
          review()
          if (r.status !== "active") fail("CONFLICT", "Reactivate the association before approving")
          from(["scheduled"], "The promotion is not scheduled")
          const wanted = new Set(c.telegramIds)
          const retried = p.deliveries.filter((d) => wanted.has(d.telegramId))
          if (retried.length !== wanted.size || retried.some((d) => d.state !== "failed"))
            fail("CONFLICT", "Only a group the bot did not post in can be tried again")
          if (!deps.bot?.()) fail("CONFLICT", BOT_OFF)
          if (p.content.deadlineAt && Date.parse(now) >= Date.parse(p.content.deadlineAt))
            fail("BAD_REQUEST", "The promotion's deadline has passed")
          await free(
            (p.resolution?.groups ?? []).filter((group) => group.telegramId !== null && wanted.has(group.telegramId)),
            now
          )
          for (const d of retried)
            Object.assign(d, {
              state: "pending",
              reason: null,
              ...postWindow(now, p.content.deadlineAt),
              updatedAt: now,
            })
          break
        }
        case "settleDelivery": {
          review()
          const d = p.deliveries.find(({ telegramId }) => telegramId === c.telegramId)
          if (d?.state !== "unknown") fail("CONFLICT", "Only a group in doubt can be settled")
          Object.assign(
            d,
            c.posted
              ? { state: "sent", reason: null, link: c.url ?? null, updatedAt: now }
              : { state: "failed", reason: "not_posted", updatedAt: now }
          )
          const published = publishedByBot(p)
          if (p.status === "published") {
            // The association ended while the bot was posting: with no group left it was never published.
            p.published = published
            if (published) break
            const release = deps.credits?.planRelease(v, p) ?? null
            if (release) commitCredits = release.commit
            const body = p.transitions.findLast((t) => t.to === "published")?.body ?? ""
            record("withdrawn", body, false, release ? { credits: release.outcome } : null, {
              actorSub: SYSTEM,
              actorName: SYSTEM_NAME,
            })
          } else if (p.status === "scheduled" && published && destinations(p).every(isPosted)) {
            // The last destination: nothing is left to post by hand.
            p.published = published
            record("published", "", false, { at: published.at })
          }
          break
        }
        case "markPublished": {
          review()
          from(["approved", "scheduled"], "Approve the promotion before marking it published")
          if (Date.parse(c.at) > Date.now() + 60_000)
            fail("BAD_REQUEST", "The publication time cannot be in the future")
          // The approval is the last transition into `approved`: nothing was posted before it, to the minute the
          // dashboard records.
          const approvedAt = p.transitions.findLast((t) => t.kind === "transition" && t.to === "approved")?.at
          if (approvedAt && Date.parse(c.at) < Date.parse(approvedAt) - 60_000)
            fail("BAD_REQUEST", "The publication can't be before the approval")
          if (p.deliveries.some(inDoubt))
            fail("CONFLICT", "The bot is still posting, or a group has to be checked first")
          const urls = new Map(c.links.map((link) => [link.resolutionIndex, link.url]))
          const left = new Set(c.notPosted)
          const groups = destinations(p)
          // Only what the bot was to post and did not: the rest is posted by hand, or the promotion isn't published.
          if (
            [...left].some((index) => !groups[index]?.delivery || isPosted(groups[index]) || urls.has(index)) ||
            left.size === groups.length
          )
            fail("BAD_REQUEST", "Leave out only groups the bot did not post in, and not every destination")
          if (
            c.links.length !== urls.size ||
            [...urls.keys()].some((index) => !groups[index]) ||
            !groups.every((group, index) => urls.has(index) || left.has(index) || isPosted(group))
          )
            fail("BAD_REQUEST", "Give one link for each confirmed group")
          cancelPending(p, now)
          // In the resolution's order, whatever order the links came in.
          p.published = {
            at: c.at,
            links: groups.flatMap(({ targetIndex: _, delivery, ...group }, index) =>
              left.has(index) ? [] : [{ ...group, url: urls.get(index) ?? delivery?.link ?? null }]
            ),
          }
          record("published", "", false, { at: c.at })
          break
        }
      }
      // Representatives must not notice an internal note, nor have to reload for a change they cannot see.
      if (c.action !== "comment" || !c.internal) {
        p.revision++
        p.updatedAt = now
      }
      if (promotions.get(p.id) !== stored) fail("CONFLICT", "The promotion changed, reload it")
      commitCredits()
      promotions.set(p.id, p)
      return { id: p.id }
    },
    /** What `approve` and `schedule` would refuse, changing nothing. */
    async checkGroups(v: Viewer, input: { promotionId: string; groups: PromotionGroupChoice[]; at: string }) {
      if (!reviewer(v)) fail("FORBIDDEN", "Promotion review permission is required")
      const p = promotions.get(input.promotionId)
      if (!p) fail("NOT_FOUND", "Promotion not found")
      const rows = groupRows(
        [...promotions.values()].filter((other) => other.id !== p.id),
        nameOf(await byId())
      )
      const clashes = groupConflicts(rows, p.content.targets, input.groups, input.at, p.id)
      const on = (platform: GroupRef["platform"]) =>
        clashes.flatMap(({ platform: where, id, ...conflict }) => (where === platform ? [{ id, conflict }] : []))
      return {
        conflicts: on("tg").map(({ id, conflict }) => ({ ...conflict, telegramId: id })),
        whatsappConflicts: on("wa").map(({ id, conflict }) => ({ ...conflict, whatsappId: id })),
      }
    },
    /** The groups a representative chooses among, or a reviewer correcting the choice: never a hidden one. */
    async searchTargetGroups(
      v: Viewer,
      { associationId, query }: { associationId: string; query: string }
    ): Promise<PromotionFoundGroup[]> {
      await requireRequester(v, associationId)
      return found(query)
        .filter((group) => !group.hide)
        .slice(0, 20)
        .map(({ platform, id, title, labels }) => ({ platform, id, title, labels: [...labels] }))
    },
    /** When the 15-day rule leaves these groups free, at or after `at`; never which association holds them. */
    async firstFreeDate(
      v: Viewer,
      input: { associationId: string; groups: readonly GroupRef[]; at: string }
    ): Promise<PromotionFreeDate> {
      await requireRequester(v, input.associationId)
      const groups = new Map(input.groups.map((group) => [groupKey(group), group]))
      if ([...groups.keys()].some((key) => directory.get(key)?.hide !== false))
        fail("BAD_REQUEST", "One of the groups is not available: choose another one")
      const rows = groupRows([...promotions.values()], () => "").filter((row) => groups.has(groupKey(row)))
      return {
        at: freeAt(rows, input.at),
        groups: [...groups].map(([key, { platform, id }]) => ({
          platform,
          id,
          freeAt: freeAt(
            rows.filter((row) => groupKey(row) === key),
            input.at
          ),
        })),
      }
    },
    /** Telegram groups by title, tag or label, as the dashboard's group search finds them. */
    async searchGroups(v: Viewer, query: string) {
      if (!reviewer(v)) fail("FORBIDDEN", "Promotion review permission is required")
      return found(query)
        .filter((group) => group.platform === "tg")
        .slice(0, 20)
        .map(({ id, title, tag, labels }) => ({ telegramId: id, title, tag, labels: [...labels] }))
    },
    /** This academic year's exams by name or code, optionally only those of a course's tracks: at most 20. */
    async searchExams(query: string, courseCode?: number) {
      const q = query.trim().toLocaleLowerCase("it")
      return deps.exams
        .filter(
          (exam) =>
            (courseCode === undefined || exam.courses.includes(courseCode)) &&
            (exam.examCode.startsWith(q) ||
              exam.nameIt.toLocaleLowerCase("it").includes(q) ||
              exam.nameEn.toLocaleLowerCase("it").includes(q))
        )
        .slice(0, 20)
        .map(({ examCode, nameIt, nameEn, courses }) => ({ examCode, nameIt, nameEn, courses: [...courses] }))
    },
    /**
     * Archiving or deleting an association, in the same transaction: the system withdraws every open promotion, which
     * frees its groups. Restoring the association reopens none of them. One the bot had begun to post is published
     * where it is, or may be.
     */
    retireAssociation(associationId: string, reason: string) {
      const now = new Date().toISOString()
      for (const stored of promotions.values()) {
        if (stored.associationId !== associationId || !BEFORE_PUBLICATION.includes(stored.status)) continue
        // A copy replaces the stored promotion, so that a command that read it before is refused as stale.
        const p = structuredClone(stored)
        const published = publishedByBot(p)
        if (published) cancelPending(p, now)
        else p.deliveries = []
        p.published = published
        const to = published ? "published" : "withdrawn"
        p.transitions.push({
          id: randomUUID(),
          kind: "transition",
          from: p.status,
          to,
          at: now,
          actorSub: SYSTEM,
          actorName: SYSTEM_NAME,
          body: reason,
          internal: false,
          data: published ? { at: published.at } : null,
        })
        p.status = to
        p.revision++
        p.updatedAt = now
        promotions.set(p.id, p)
      }
    },
    /** An association merge, in the same transaction: the source's promotions move to the destination as they are. */
    moveAssociation(from: string, into: string) {
      for (const stored of promotions.values()) {
        if (stored.associationId !== from) continue
        const p = structuredClone(stored)
        p.associationId = into
        p.revision++
        promotions.set(p.id, p)
      }
    },
    /** For "Da fare": every stored promotion, as the backend's home query reads them. */
    async all() {
      return structuredClone([...promotions.values()])
    },
  }
}
export type PromotionService = ReturnType<typeof createPromotionService>
