// Agent mode only: a copy of the backend's promotion credits (backend#245, `associationCredits`), so the fake portal
// applies the same rules, buckets, semesters, sanctions and refusals. The cost is `promotionCost` in
// `portal-credits.ts`, the function the request form estimates with. Keep it in sync with the backend, like the
// promotion copy in `portal.fake-promotions.server.ts`. Emails are only logged.

import { randomUUID } from "node:crypto"

import { TRPCError } from "@trpc/server"

import { degreeCodes } from "./portal-courses.ts"
import {
  affordability,
  bucketTotals,
  currentPeriod,
  isPeriodStart,
  nextPeriod,
  periodsFrom,
  promotionCost,
  romeToday,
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
/** A row of `web_association_credit_sanction`: the grants of `periods` semesters from `fromPeriod` are skipped. */
export type StoredSanction = {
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
}

export function createCreditService(deps: CreditDependencies, seed: CreditSeed) {
  // `web_association_credit_rules` is append-only and the latest row wins: only the latest is needed here.
  let rules = structuredClone(seed.rules)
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
  /** The semesters a sanction skips, from the one after the last opened. */
  const sanctionedIn = (associationId: string, period: string) =>
    sanctions.some(
      (s) => s.associationId === associationId && periodsFrom(rules, s.fromPeriod, s.periods).includes(period)
    )
  /** The sanction still skipping a grant, the latest if more than one. */
  function sanctionInForce(associationId: string) {
    const now = currentPeriod(rules)
    return (
      sanctions
        .filter((s) => s.associationId === associationId && s.periods > 0)
        .map((s) => ({ s, until: periodsFrom(rules, s.fromPeriod, s.periods).at(-1) ?? s.fromPeriod }))
        .filter(({ until }) => until >= now)
        .sort((a, b) => a.s.at.localeCompare(b.s.at))
        .at(-1) ?? null
    )
  }
  const eligibleForBonus = (r: Record) =>
    rules.bonus.amount > 0 &&
    publishedCourses(r).some((code) => degreeCodes(rules.bonus.courseCodes, deps.catalogue).has(code))
  function post(
    associationId: string,
    entry: Omit<StoredCreditEntry, "id" | "associationId" | "at" | "promotionId" | "promotionTitle" | "reversesId"> &
      Partial<Pick<StoredCreditEntry, "promotionId" | "promotionTitle" | "reversesId">>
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
  /** Writes a semester's grant (and bonus) unless the association already has it: the unique indexes' guarantee. */
  function grant(r: Record, period: string, actorSub: string) {
    if (sanctionedIn(r.id, period)) return { granted: false, bonus: false }
    const has = (kind: "grant" | "bonus") =>
      entries.some((e) => e.associationId === r.id && e.period === period && e.kind === kind)
    const result = { granted: false, bonus: false }
    if (!has("grant") && rules.semesterGrant > 0) {
      post(r.id, { period, kind: "grant", bucket: "general", amount: rules.semesterGrant, reason: null, actorSub })
      result.granted = true
    }
    if (!has("bonus") && eligibleForBonus(r)) {
      post(r.id, { period, kind: "bonus", bucket: "bonus", amount: rules.bonus.amount, reason: null, actorSub })
      result.bonus = true
    }
    return result
  }
  function estimate(targets: StoredPromotion["content"]["targets"], r: Record) {
    return promotionCost(targets, {
      rules,
      courses: publishedCourses(r),
      catalogue: deps.catalogue,
      examCourses,
      bonusBalance: balanceOf(r.id).bonus,
    })
  }
  const present = ({ associationId: _a, actorSub: _s, ...e }: StoredCreditEntry): CreditEntry => structuredClone(e)

  return {
    async rules() {
      return structuredClone(rules)
    },
    async saveRules(v: Viewer, next: CreditRules) {
      manager(v)
      for (const code of next.bonus.courseCodes)
        if (!deps.catalogue.some((course) => course.code === code)) fail("BAD_REQUEST", `Unknown course ${code}`)
      // A new row: past entries keep what they were.
      rules = structuredClone(next)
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
        expected: submitted.reduce((sum, p) => sum + estimate(p.content.targets, r).estimate, 0),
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
      const current = currentPeriod(rules)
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
      if (!isPeriodStart(rules, input.period)) fail("BAD_REQUEST", "Choose the first day of a semester in the rules")
      if (input.period > romeToday()) fail("BAD_REQUEST", "This semester has not started yet")
      const last = lastOpened()
      if (last && input.period < last) fail("BAD_REQUEST", "A later semester is already open")
      const alreadyOpen = periods.some((p) => p.period === input.period)
      const result = { period: input.period, dryRun: input.dryRun, alreadyOpen, granted: 0, bonus: 0, sanctioned: 0 }
      const associations = (await deps.registry.list()).filter(granted)
      for (const r of associations) {
        if (sanctionedIn(r.id, input.period)) {
          result.sanctioned++
          continue
        }
        const has = (kind: "grant" | "bonus") =>
          entries.some((e) => e.associationId === r.id && e.period === input.period && e.kind === kind)
        if (!has("grant") && rules.semesterGrant > 0) result.granted++
        if (!has("bonus") && eligibleForBonus(r)) result.bonus++
      }
      if (input.dryRun) return result
      if (!alreadyOpen)
        periods.push({
          period: input.period,
          openedAt: new Date().toISOString(),
          openedBySub: v.sub,
          openedByName: v.name,
        })
      for (const r of associations) {
        // Expiry once per association and semester, before its grant: what's left of the previous one.
        if (!entries.some((e) => e.associationId === r.id && e.period === input.period)) {
          const balance = balanceOf(r.id)
          for (const bucket of ["general", "bonus"] as const)
            if (balance[bucket] > 0)
              post(r.id, {
                period: input.period,
                kind: "expiry",
                bucket,
                amount: -balance[bucket],
                reason: null,
                actorSub: v.sub,
              })
        }
        grant(r, input.period, v.sub)
      }
      return result
    },
    /** ± hundredths in one bucket, with a reason; never below zero. */
    async adjust(v: Viewer, input: { associationId: string; bucket: CreditBucket; amount: number; reason: string }) {
      manager(v)
      const r = await deps.registry.get(input.associationId)
      if (!r || r.deletedAt) fail("NOT_FOUND", "Association not found")
      if (!r.registered) fail("BAD_REQUEST", "Only registered associations have credits")
      if (balanceOf(r.id)[input.bucket] + input.amount < 0) fail("BAD_REQUEST", "A balance cannot go below zero")
      post(r.id, {
        period: ledgerPeriod(),
        kind: "adjustment",
        bucket: input.bucket,
        amount: input.amount,
        reason: input.reason,
        actorSub: v.sub,
      })
      return { associationId: r.id }
    },
    /** c. 10: both buckets to zero now, and the next `sanctionSemesters` grants skipped. Emails the responsibles. */
    async sanction(v: Viewer, input: { associationId: string; reason: string }) {
      manager(v)
      const r = await deps.registry.get(input.associationId)
      if (!r || r.deletedAt) fail("NOT_FOUND", "Association not found")
      if (!r.registered) fail("BAD_REQUEST", "Only registered associations have credits")
      const balance = balanceOf(r.id)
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
        associationId: r.id,
        fromPeriod: nextPeriod(rules, ledgerPeriod()),
        periods: rules.sanctionSemesters,
        reason: input.reason,
        actorSub: v.sub,
        at: new Date().toISOString(),
      })
      console.info("[agent] Mail crediti: sanzione a", r.profile.name)
      return { associationId: r.id }
    },

    // What the promotions copy calls (backend#245's integration with backend#243).

    /** `cost` of `get` and the lists: the estimate and the final cost, only while credits are on. */
    cost(p: StoredPromotion, r: Record): PromotionCost | null {
      if (!rules.enabled) return null
      return { ...estimate(p.content.targets, r), final: structuredClone(finals.get(p.id) ?? null) }
    },
    /** `submit`: the priced estimate against the balance less what the other submitted requests expect to use. */
    checkSubmit(p: StoredPromotion, r: Record, others: readonly StoredPromotion[]) {
      if (!rules.enabled) return
      const expected = others
        .filter((o) => o.id !== p.id && o.associationId === p.associationId && o.status === "submitted")
        .reduce((sum, o) => sum + estimate(o.content.targets, r).estimate, 0)
      const cost = estimate(p.content.targets, r)
      if (affordability(cost.breakdown, { balance: balanceOf(r.id), expected }).over)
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
     * `reject` or `withdraw` after approval: the debits come back while their semester is still the last opened;
     * after it, nothing does, since they would have expired anyway. Null when nothing was debited; otherwise what the
     * transition records and what writes the reversals, which the command runs once nothing else can refuse it.
     */
    planRelease(v: Viewer, p: StoredPromotion) {
      const debits = entries.filter(
        (e) => e.promotionId === p.id && e.kind === "debit" && !entries.some((other) => other.reversesId === e.id)
      )
      if (!debits.length) return null
      if (debits.some((e) => e.period !== lastOpened())) return { outcome: "notReturned" as const, commit: () => {} }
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
    /** A registration approved mid-semester, with credits on and the current semester open: its grant now. */
    async afterRegistration(associationId: string, actorSub: string) {
      const r = await deps.registry.get(associationId)
      const current = currentPeriod(rules)
      if (!r || !granted(r) || !rules.enabled || !periods.some((p) => p.period === current)) return
      if (entries.some((e) => e.associationId === r.id && e.period === current && e.kind === "grant")) return
      grant(r, current, actorSub)
    },
  }
}
export type CreditService = ReturnType<typeof createCreditService>
