// Agent mode only: a copy of the backend's promotion credits (backend#280, `associationCredits`), so the fake portal
// applies the same rules, buckets, semesters, sanctions and refusals. The cost is `promotionCost` in
// `portal-credits.ts`, the function the request form estimates with. Keep it in sync with the backend, like the
// promotion copy in `portal.fake-promotions.server.ts`. Emails are only logged.

import { randomUUID } from "node:crypto"
import { isDeepStrictEqual } from "node:util"

import { TRPCError } from "@trpc/server"

import { degreeCodes } from "./portal-courses.ts"
import {
  affordability,
  bonusLeft,
  bucketTotals,
  currentPeriod,
  followingPeriod,
  isPeriodStart,
  periodsFrom,
  promotionCost,
  romeToday,
  runningPeriod,
  startsAnother,
} from "./portal-credits.ts"
import type {
  CatalogueCourse,
  CreditAccount,
  CreditBucket,
  CreditEntry,
  CreditOpenPeriodResult,
  CreditOverview,
  CreditRules,
  PromotionCost,
  PromotionGroupChoice,
} from "./portal.contract.ts"
import type { SampleExam, StoredPromotion } from "./portal.fake-promotions.server.ts"
import type { Record, Viewer } from "./portal.fake-service.server.ts"

/** A row of `web_association_credit_entry`: append-only, a bucket's balance is the sum of its amounts. */
export type StoredCreditEntry = CreditEntry & { associationId: string; actorSub: string }
/** A row of `web_association_credit_period`: the semester's grant has run. */
export type StoredPeriod = { period: string; openedAt: string; openedBySub: string; openedByName: string }
/** A row of `web_association_credit_sanction`: the grants of `periods` semesters from `fromPeriod` on are skipped. */
export type StoredSanction = {
  id: string
  associationId: string
  fromPeriod: string
  periods: number
  reason: string
  actorSub: string
  at: string
}
export type FinalCost = NonNullable<PromotionCost["final"]>
export type CreditSeed = {
  rules: CreditRules
  periods?: StoredPeriod[]
  entries?: StoredCreditEntry[]
  sanctions?: StoredSanction[]
  /** What approval charged each promotion. */
  finals?: [string, FinalCost][]
}

function fail(code: "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST", message: string): never {
  throw new TRPCError({ code, message })
}

/** An association with an approved registration that is neither archived nor deleted: the ones a semester grants. */
const granted = (r: Record) => r.registered && r.status !== "archived" && !r.deletedAt
const publishedCourses = (r: Record) => r.published?.courses ?? []
/** An approved representation of an association that is neither archived nor deleted. */
const represents = (r: Record, sub: string) =>
  r.status !== "archived" && !r.deletedAt && r.members.some((m) => m.sub === sub && m.active)

export type CreditDependencies = {
  registry: { get(id: string): Promise<Record | null>; list(): Promise<Record[]> }
  catalogue: readonly CatalogueCourse[]
  exams: readonly SampleExam[]
  /** Every stored promotion, for what submitted requests are expected to use. */
  promotions: () => Promise<StoredPromotion[]>
  /** The switch `association-credits`, read at every call: the rules only report it. */
  enabled: () => boolean
}

export function createCreditService(deps: CreditDependencies, seed: CreditSeed) {
  // `web_association_credit_rules` is append-only and the latest row wins: only the latest is needed here.
  // Its `enabled` is the switch as it is at each read, whatever the row says.
  const withSwitch = (row: CreditRules): CreditRules => ({
    ...structuredClone(row),
    get enabled() {
      return deps.enabled()
    },
  })
  let rules = withSwitch(seed.rules)
  const periods = structuredClone(seed.periods ?? [])
  const entries = structuredClone(seed.entries ?? [])
  const sanctions = structuredClone(seed.sanctions ?? [])
  const finals = new Map(structuredClone(seed.finals ?? []))
  const manager = (v: Viewer) => {
    if (!v.creditsManager) fail("FORBIDDEN", "Credit management permission is required")
  }
  const examCourses = (code: string) => deps.exams.find((exam) => exam.examCode === code)?.courses ?? []
  const balanceOf = (associationId: string) => {
    const balance = { general: 0, bonus: 0 }
    for (const e of entries) if (e.associationId === associationId) balance[e.bucket] += e.amount
    return balance
  }
  /** The last semester opened: debits and adjustments belong to it, and it's the one reversals check. */
  const lastOpened = () =>
    periods
      .map((p) => p.period)
      .sort()
      .at(-1) ?? null
  const ledgerPeriod = () => lastOpened() ?? currentPeriod(rules)
  const openedPeriods = () => [...periods].sort((a, b) => a.period.localeCompare(b.period))
  const sanctionsOf = (associationId: string) => sanctions.filter((s) => s.associationId === associationId)
  /**
   * The semesters opened since a sanction, which skips the first `periods` of them. It counts openings, not dates: the
   * rules may move the semesters' starts while it lasts.
   */
  const openedSince = (s: StoredSanction) =>
    openedPeriods()
      .filter((o) => o.period >= s.fromPeriod || Date.parse(o.openedAt) > Date.parse(s.at))
      .map((o) => o.period)
  /** Whether a sanction skips `period`, the last semester opened or the one being opened; the one it came in, too. */
  const sanctionedIn = (associationId: string, period: string) =>
    sanctionsOf(associationId).some((s) => {
      const since = openedSince(s)
      return (periods.some((o) => o.period === period) ? since.indexOf(period) : since.length) < s.periods
    })
  /** The sanction still skipping a semester from today's on, the one that ends last if more than one, and its last. */
  function sanctionInForce(associationId: string) {
    const last = lastOpened()
    const current = runningPeriod(rules, last)
    const next = last ? followingPeriod(rules, last) : current
    return (
      sanctionsOf(associationId)
        .flatMap((s) => {
          const since = openedSince(s)
          // Those still to open are expected at the rules' dates.
          const until = [
            ...since,
            ...periodsFrom(rules, next > current ? next : current, Math.max(0, s.periods - since.length)),
          ][s.periods - 1]
          return until && until >= current ? [{ s, until }] : []
        })
        .sort((a, b) => a.until.localeCompare(b.until) || Date.parse(a.s.at) - Date.parse(b.s.at))
        .at(-1) ?? null
    )
  }
  const eligibleForBonus = (r: Record) =>
    rules.bonus.amount > 0 &&
    publishedCourses(r).some((code) => degreeCodes(rules.bonus.courseCodes, deps.catalogue).has(code))
  function post(
    associationId: string,
    entry: Omit<StoredCreditEntry, "id" | "associationId" | "at" | "promotionId" | "promotionTitle" | "reversesId"> &
      Partial<Pick<StoredCreditEntry, "id" | "promotionId" | "promotionTitle" | "reversesId">>
  ) {
    entries.push({
      id: randomUUID(),
      associationId,
      at: new Date().toISOString(),
      promotionId: null,
      promotionTitle: null,
      reversesId: null,
      ...entry,
    })
  }
  type Owed = Pick<StoredCreditEntry, "period" | "kind" | "bucket" | "amount">
  /**
   * What opening `period` writes for an association: what is left of the semesters before it expires, then its grant
   * and, for a bonus course, the bonus, which a sanction skips. Only what it still lacks, so a second run adds nothing.
   */
  function semesterEntries(r: Record, period: string) {
    const own = entries.filter((e) => e.associationId === r.id)
    const has = (kind: CreditEntry["kind"], bucket: CreditBucket) =>
      own.some((e) => e.period === period && e.kind === kind && e.bucket === bucket)
    const sanctioned = sanctionedIn(r.id, period)
    const owed: Owed[] = []
    for (const bucket of ["general", "bonus"] as const) {
      const sum = (list: StoredCreditEntry[]) => list.reduce((n, e) => n + (e.bucket === bucket ? e.amount : 0), 0)
      const left = Math.min(sum(own), sum(own.filter((e) => e.period < period)))
      if (left > 0 && !has("expiry", bucket)) owed.push({ period, kind: "expiry", bucket, amount: -left })
    }
    if (!sanctioned && rules.semesterGrant > 0 && !has("grant", "general"))
      owed.push({ period, kind: "grant", bucket: "general", amount: rules.semesterGrant })
    if (!sanctioned && !has("bonus", "bonus") && eligibleForBonus(r))
      owed.push({ period, kind: "bonus", bucket: "bonus", amount: rules.bonus.amount })
    return { owed, sanctioned }
  }
  /** `bonusBalance`: what is left of the bonus for these targets, all of it unless said. */
  function estimate(targets: StoredPromotion["content"]["targets"], r: Record, bonusBalance = balanceOf(r.id).bonus) {
    return promotionCost(targets, {
      rules,
      courses: publishedCourses(r),
      catalogue: deps.catalogue,
      examCourses,
      bonusBalance,
    })
  }
  /** What submitted requests are expected to take from each bucket: priced together, as they share one bonus. */
  const expectedUsage = (submitted: readonly StoredPromotion[], r: Record) =>
    bucketTotals(
      estimate(
        submitted.flatMap((p) => p.content.targets),
        r
      ).breakdown
    )
  /** What one promotion is weighed against: the balance, and what the association's other submitted ones expect to use. */
  const accountFor = (p: StoredPromotion, r: Record, others: readonly StoredPromotion[]) => ({
    balance: balanceOf(r.id),
    expected: expectedUsage(
      others.filter((o) => o.id !== p.id && o.associationId === p.associationId && o.status === "submitted"),
      r
    ),
  })
  const present = ({ associationId: _a, actorSub: _s, ...e }: StoredCreditEntry): CreditEntry => structuredClone(e)

  return {
    async rules() {
      return structuredClone(rules)
    },
    /**
     * `from`: the rules the change was made on. Only the switch changes `enabled`: asking for another one is refused,
     * unless it only moved since `from` was read.
     */
    async saveRules(v: Viewer, { rules: next, from }: { rules: CreditRules; from: CreditRules }) {
      manager(v)
      for (const code of next.bonus.courseCodes)
        if (!deps.catalogue.some((course) => course.code === code)) fail("BAD_REQUEST", `Unknown course ${code}`)
      if (next.enabled !== from.enabled) fail("BAD_REQUEST", "Turn credits on and off in Switches")
      const before = structuredClone(rules)
      const saved = { ...next, enabled: before.enabled }
      if (!isDeepStrictEqual(saved, before) && !isDeepStrictEqual({ ...from, enabled: before.enabled }, before))
        fail("CONFLICT", "The credit rules changed in the meantime")
      // A new row: past entries keep what they were.
      rules = withSwitch(saved)
      return structuredClone(rules)
    },
    /** That association's representatives, approvers, promotion reviewers and credit managers. */
    async account(v: Viewer, associationId: string): Promise<CreditAccount> {
      const r = await deps.registry.get(associationId)
      if (!r || r.deletedAt || !(represents(r, v.sub) || v.operator || v.promotionReviewer || v.creditsManager))
        fail("NOT_FOUND", "Association not found")
      if (!r.registered) fail("BAD_REQUEST", "Only registered associations have credits")
      const submitted = (await deps.promotions()).filter(
        (p) => p.associationId === associationId && p.status === "submitted"
      )
      const sanction = sanctionInForce(associationId)
      return {
        associationId,
        period: lastOpened(),
        balance: balanceOf(associationId),
        expected: rules.enabled ? expectedUsage(submitted, r) : { general: 0, bonus: 0 },
        courses: [...publishedCourses(r)],
        sanction: sanction && {
          fromPeriod: sanction.s.fromPeriod,
          periods: sanction.s.periods,
          reason: sanction.s.reason,
          at: sanction.s.at,
        },
        entries: entries
          .filter((e) => e.associationId === associationId)
          .sort((a, b) => b.at.localeCompare(a.at))
          .map(present),
      }
    },
    async overview(v: Viewer): Promise<CreditOverview> {
      manager(v)
      const current = runningPeriod(rules, lastOpened())
      return {
        current,
        open: periods.some((p) => p.period === current),
        periods: [...periods]
          .sort((a, b) => b.period.localeCompare(a.period))
          .map(({ period, openedAt, openedByName }) => ({ period, openedAt, openedByName })),
        associations: (await deps.registry.list())
          .filter((r) => r.registered && !r.deletedAt)
          .sort((a, b) => a.profile.name.localeCompare(b.profile.name, "it"))
          .map((r) => ({
            associationId: r.id,
            name: r.profile.name,
            ...balanceOf(r.id),
            lastGrant:
              entries
                .filter((e) => e.associationId === r.id && e.kind === "grant")
                .map((e) => e.period)
                .sort()
                .at(-1) ?? null,
            sanctionedUntil: sanctionInForce(r.id)?.until ?? null,
          })),
      }
    },
    /**
     * The semester's grant: for every association with an approved registration, neither archived nor deleted, the
     * leftovers expire (credits don't accumulate), then the grant and, for a bonus course, the bonus. A sanction skips
     * the grant. Running it again grants only who still lacks it; `dryRun` counts and changes nothing.
     */
    async openPeriod(v: Viewer, input: { period: string; dryRun: boolean }): Promise<CreditOpenPeriodResult> {
      manager(v)
      if (!rules.enabled) fail("BAD_REQUEST", "Turn credits on before opening a semester")
      const alreadyOpen = periods.some((p) => p.period === input.period)
      // One already open can be opened again, for those still without their credits, wherever its start moved.
      if (!alreadyOpen && !isPeriodStart(rules, input.period))
        fail("BAD_REQUEST", "Choose the first day of a semester in the rules")
      if (input.period > romeToday()) fail("BAD_REQUEST", "This semester has not started yet")
      const last = lastOpened()
      if (last && input.period < last) fail("BAD_REQUEST", "A later semester is already open")
      if (last && input.period !== last && !startsAnother(rules, last, input.period))
        fail("BAD_REQUEST", "This semester is already open, from its start before the rules changed")
      const result = { period: input.period, dryRun: input.dryRun, alreadyOpen, granted: 0, bonus: 0, sanctioned: 0 }
      const associations = (await deps.registry.list()).filter(granted)
      const owed = associations.map((r) => {
        const semester = semesterEntries(r, input.period)
        if (semester.sanctioned) result.sanctioned++
        if (semester.owed.some((e) => e.kind === "grant")) result.granted++
        if (semester.owed.some((e) => e.kind === "bonus")) result.bonus++
        return [r.id, semester.owed] as const
      })
      if (input.dryRun) return result
      if (!alreadyOpen)
        periods.push({
          period: input.period,
          openedAt: new Date().toISOString(),
          openedBySub: v.sub,
          openedByName: v.name,
        })
      for (const [id, list] of owed) for (const e of list) post(id, { ...e, reason: null, actorSub: v.sub })
      return result
    },
    /** ± hundredths in one bucket, with a reason; never below zero. Sent again with its `id`, it writes nothing. */
    async adjust(
      v: Viewer,
      input: { id: string; associationId: string; bucket: CreditBucket; amount: number; reason: string }
    ) {
      manager(v)
      const r = await deps.registry.get(input.associationId)
      if (!r || r.deletedAt) fail("NOT_FOUND", "Association not found")
      if (!r.registered) fail("BAD_REQUEST", "Only registered associations have credits")
      const written = entries.find((e) => e.id === input.id && e.associationId === r.id)
      if (written) {
        if (written.bucket !== input.bucket || written.amount !== input.amount || written.reason !== input.reason)
          fail("CONFLICT", "This adjustment was already recorded with other values")
        return { associationId: r.id }
      }
      if (balanceOf(r.id)[input.bucket] + input.amount < 0) fail("BAD_REQUEST", "A balance cannot go below zero")
      post(r.id, {
        id: input.id,
        period: ledgerPeriod(),
        kind: "adjustment",
        bucket: input.bucket,
        amount: input.amount,
        reason: input.reason,
        actorSub: v.sub,
      })
      return { associationId: r.id }
    },
    /** c. 10: both buckets to zero now, and the next `sanctionSemesters` grants skipped, once per `id`. Emails the responsibles. */
    async sanction(v: Viewer, input: { id: string; associationId: string; reason: string }) {
      manager(v)
      const r = await deps.registry.get(input.associationId)
      if (!r || r.deletedAt) fail("NOT_FOUND", "Association not found")
      if (!r.registered) fail("BAD_REQUEST", "Only registered associations have credits")
      const written = sanctionsOf(r.id).find((s) => s.id === input.id)
      if (written) {
        if (written.reason !== input.reason) fail("CONFLICT", "This sanction was already recorded with another reason")
        return { associationId: r.id }
      }
      const balance = balanceOf(r.id)
      const last = lastOpened()
      for (const bucket of ["general", "bonus"] as const)
        if (balance[bucket] > 0)
          post(r.id, {
            period: ledgerPeriod(),
            kind: "sanction",
            bucket,
            amount: -balance[bucket],
            reason: input.reason,
            actorSub: v.sub,
          })
      sanctions.push({
        id: input.id,
        associationId: r.id,
        fromPeriod: last ? followingPeriod(rules, last) : currentPeriod(rules),
        periods: rules.sanctionSemesters,
        reason: input.reason,
        actorSub: v.sub,
        at: new Date().toISOString(),
      })
      console.info("[agent] Mail crediti: sanzione a", r.profile.name)
      return { associationId: r.id }
    },

    // What the promotions copy calls (backend#280's integration with backend#279).

    /**
     * `cost` of `get` and the lists: the estimate and the final cost, only while credits are on. One still to send gets
     * only the bonus the submitted ones leave, as when it is submitted.
     */
    cost(p: StoredPromotion, r: Record, others: readonly StoredPromotion[]): PromotionCost | null {
      if (!rules.enabled) return null
      const bonus =
        p.status === "draft" || p.status === "changes_requested" ? bonusLeft(accountFor(p, r, others)) : undefined
      return { ...estimate(p.content.targets, r, bonus), final: structuredClone(finals.get(p.id) ?? null) }
    },
    /** `submit`: the priced estimate against the balance less what the other submitted requests expect to use. */
    checkSubmit(p: StoredPromotion, r: Record, others: readonly StoredPromotion[]) {
      if (!rules.enabled) return
      const account = accountFor(p, r, others)
      if (affordability(estimate(p.content.targets, r, bonusLeft(account)).breakdown, account).over)
        fail("BAD_REQUEST", "Not enough credits for this request")
    },
    /**
     * `approve`: the final cost from the confirmed groups and the reviewer's prices, refused when the balance doesn't
     * cover it. Returns what writes the debits, which the command runs once nothing else can refuse it.
     */
    prepareDebit(
      v: Viewer,
      p: StoredPromotion,
      r: Record,
      groups: readonly PromotionGroupChoice[],
      otherPrices: readonly { targetIndex: number; amount: number }[]
    ) {
      if (!rules.enabled) return () => {}
      const targets = p.content.targets
      const prices = new Map<number, number>()
      for (const price of otherPrices) {
        if (targets[price.targetIndex]?.kind !== "other") fail("BAD_REQUEST", 'Only "other" targets take a price')
        prices.set(price.targetIndex, price.amount)
      }
      if (targets.some((target, index) => target.kind === "other" && !prices.has(index)))
        fail("BAD_REQUEST", 'Give a price for every "other" target')
      const cost = promotionCost(targets, {
        rules,
        courses: publishedCourses(r),
        catalogue: deps.catalogue,
        examCourses,
        bonusBalance: balanceOf(r.id).bonus,
        groupCount: (index) => groups.filter((group) => group.targetIndex === index).length,
        otherPrices: prices,
      })
      const needs = bucketTotals(cost.breakdown)
      const balance = balanceOf(r.id)
      if (needs.general > balance.general || needs.bonus > balance.bonus) fail("CONFLICT", "Not enough credits")
      const period = ledgerPeriod()
      return () => {
        for (const bucket of ["general", "bonus"] as const)
          if (needs[bucket] > 0)
            post(r.id, {
              period,
              kind: "debit",
              bucket,
              amount: -needs[bucket],
              reason: null,
              actorSub: v.sub,
              promotionId: p.id,
              promotionTitle: p.content.title,
            })
        finals.set(p.id, { amount: cost.estimate, period, breakdown: cost.breakdown })
      }
    },
    /**
     * `reject` or `withdraw` after approval: the debits come back unless a later semester was opened, when they would
     * have expired, or the association was sanctioned since, which took all it had. After a merge they stay with the
     * association that was charged. Null when nothing was debited; otherwise what the
     * transition records and what writes the reversals, which the command runs once nothing else can refuse it.
     */
    planRelease(v: Viewer, p: StoredPromotion) {
      if (!finals.get(p.id)?.amount) return null
      const debits = entries.filter(
        (e) => e.associationId === p.associationId && e.promotionId === p.id && e.kind === "debit"
      )
      const opened = lastOpened()
      const kept = (d: StoredCreditEntry) =>
        (!opened || d.period >= opened) &&
        !sanctionsOf(d.associationId).some((s) => Date.parse(s.at) >= Date.parse(d.at))
      if (!debits.length || !debits.every(kept)) return { outcome: "notReturned" as const, commit: () => {} }
      return {
        outcome: "returned" as const,
        commit: () => {
          for (const debit of debits)
            post(debit.associationId, {
              period: debit.period,
              kind: "reversal",
              bucket: debit.bucket,
              amount: -debit.amount,
              reason: null,
              actorSub: v.sub,
              promotionId: p.id,
              promotionTitle: p.content.title,
              reversesId: debit.id,
            })
        },
      }
    },
    /**
     * An association just registered or restored, or whose published courses changed: what it lacks of the last semester
     * opened, or only the expiry of what it had left if that semester is over.
     */
    async settle(associationId: string, before: Record | null, actorSub: string) {
      const r = await deps.registry.get(associationId)
      const period = lastOpened()
      if (!r || !granted(r) || !period || !rules.enabled) return
      if (before && granted(before) && isDeepStrictEqual(before.published?.courses, r.published?.courses)) return
      const over = period !== runningPeriod(rules, period)
      for (const e of semesterEntries(r, period).owed)
        if (!over || e.kind === "expiry") post(r.id, { ...e, reason: null, actorSub })
    },
  }
}
export type CreditService = ReturnType<typeof createCreditService>
