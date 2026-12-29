import { Link } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Coins } from "lucide-react"
import { type ReactNode, useEffect, useId, useState } from "react"

import {
  DataTable,
  type DataTableColumn,
  EmptyState,
  InlineAlert,
  inlineLink,
  PlatformGlyph,
  Sensitive,
  sensitive,
} from "@/components/primitives"
import { cn } from "@/lib/utils"

import { getCreditAccount, getCreditRules } from "./credit.functions"
import { useCourseCatalogue } from "./portal-course-fields"
import {
  affordability,
  bonusCourses,
  bonusLeft,
  breakdownNotes,
  CREDIT_ENTRY_LABEL,
  CREDIT_RULES_CITATION,
  type CreditContext,
  costPerGroup,
  costProvisional,
  creditsText,
  formatCredits,
  formatDay,
  formatSignedCredits,
  loadCreditContext,
  periodLabel,
  periodsFrom,
  pricedPerGroup,
  promotionCost,
  semesterStartLabel,
} from "./portal-credits"
import { formatMoment } from "./portal-dates"
import { chosenGroups, confirmedGroup, describeTarget, groupKey, PROMOTION_RULES_URL } from "./portal-promotions"
import { panelClass } from "./portal-ui"
import type {
  CourseCatalogue,
  CreditAccount,
  CreditBreakdown,
  CreditEntry,
  CreditRules,
  PromotionCost,
  PromotionGroupChoice,
  PromotionTarget,
  PromotionTargetGroup,
} from "./portal.contract"
import { searchPromotionExams } from "./promotion.functions"

const tile = "flex min-w-0 flex-col gap-1 rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface) p-4"

/** One figure of the balance, as Home's counters. */
function StatTile({ value, label, description }: { value: string; label: string; description?: ReactNode }) {
  return (
    <li className={tile}>
      <span className="text-[28px] leading-8.5 font-semibold tabular-nums max-shell:text-[22px] max-shell:leading-7">
        <Sensitive>{value}</Sensitive>
      </span>
      <span className="text-sm font-medium">{label}</span>
      {description && <span className="text-xs text-(--pn-fg-muted)">{description}</span>}
    </li>
  )
}

/** "Come funzionano i crediti", from the rules as they are now, citing the RRI. */
export function CreditRulesNote({ rules }: { rules: CreditRules }) {
  const { costs } = rules
  const starts = rules.semesterStarts.map(semesterStartLabel).join(" e il ")
  return (
    <section className={panelClass} aria-labelledby="credits-rules">
      <h2 id="credits-rules" className="font-medium">
        Come funzionano i crediti
      </h2>
      <div className="space-y-2 text-sm text-(--pn-fg-muted)">
        <p>
          Ogni semestre (dal {starts}) l’associazione riceve {creditsText(rules.semesterGrant)}, che non si accumulano:
          quelli non usati scadono quando PoliNetwork apre il semestre successivo. I crediti si scalano quando
          PoliNetwork approva una richiesta di promozione e tornano se la rifiuta o la ritirate prima della
          pubblicazione, finché il semestre è lo stesso.
        </p>
        <p>
          Un invio costa {formatCredits(costs.levelGeneral)} per gruppo generale di livello,{" "}
          {formatCredits(costs.courseAll)} per tutti i gruppi di un corso, {formatCredits(costs.examGroup)} per gruppo
          di esame o scaglione, {formatCredits(costs.courseBroadcast)} per il canale broadcast di un corso e{" "}
          {formatCredits(costs.poliassociazioni)} sul canale PoliAssociazioni; «Altro» lo valuta PoliNetwork. Nei corsi
          indicati nella scheda pubblica il costo è il {rules.ownCourseMultiplierPercent}%.
        </p>
        {rules.bonus.amount > 0 && (
          <p>
            Le associazioni dei corsi più piccoli scelti da PoliNetwork ricevono anche {creditsText(rules.bonus.amount)}{" "}
            bonus a semestre, da usare solo nei gruppi di quei corsi.
          </p>
        )}
        <p>
          Chi non rispetta le regole perde i crediti per {rules.sanctionSemesters}{" "}
          {rules.sanctionSemesters === 1 ? "semestre" : "semestri"}.{" "}
          <a href={PROMOTION_RULES_URL} target="_blank" rel="noreferrer" className={inlineLink}>
            {CREDIT_RULES_CITATION}
          </a>
        </p>
      </div>
    </section>
  )
}

/**
 * An association's movements, newest first. `linkRequests`: whether the viewer can open the promotions they come from
 * (a credit manager alone can't).
 */
export function CreditMovements({
  entries,
  linkRequests,
}: {
  entries: CreditAccount["entries"]
  linkRequests: boolean
}) {
  const columns: DataTableColumn<CreditEntry>[] = [
    {
      id: "at",
      label: "Data",
      minWidth: 150,
      className: "w-px whitespace-nowrap",
      cell: (e) => formatMoment(e.at),
    },
    {
      id: "kind",
      label: "Tipo",
      mobile: "main",
      minWidth: 170,
      cell: (e) => (
        <span className="flex flex-col">
          <span className="font-medium">{CREDIT_ENTRY_LABEL[e.kind]}</span>
          {e.bucket === "bonus" && e.kind !== "bonus" && (
            <span className="text-xs text-(--pn-fg-muted)">Crediti bonus</span>
          )}
        </span>
      ),
    },
    {
      id: "amount",
      label: "Importo",
      align: "end",
      mobile: "end",
      minWidth: 90,
      className: "w-px whitespace-nowrap tabular-nums",
      cell: (e) => (
        <span className={cn(e.amount < 0 && "text-(--pn-danger-fg)")}>
          <Sensitive>{formatSignedCredits(e.amount)}</Sensitive>
        </span>
      ),
    },
    {
      id: "reason",
      label: "Motivazione",
      fill: true,
      priority: 2,
      mobile: "text",
      cell: (e) =>
        e.reason ? (
          <span className="whitespace-pre-wrap">
            <Sensitive>{e.reason}</Sensitive>
          </span>
        ) : (
          <span className="text-(--pn-fg-muted)">—</span>
        ),
    },
    {
      id: "promotion",
      label: "Richiesta",
      priority: 1,
      minWidth: 180,
      cell: (e) =>
        e.promotionId && !linkRequests ? (
          <span className="truncate">{e.promotionTitle ?? "Promozione"}</span>
        ) : e.promotionId ? (
          <Link
            to="/dashboard/associations/promotions/$promotionId"
            params={{ promotionId: e.promotionId }}
            className={cn(inlineLink, "truncate")}
          >
            {e.promotionTitle ?? "Apri la richiesta"}
          </Link>
        ) : (
          <span className="text-(--pn-fg-muted)">—</span>
        ),
    },
  ]
  return (
    <DataTable
      label="Movimenti dei crediti"
      locale="it"
      columns={columns}
      rows={entries}
      getRowId={(e) => e.id}
      empty={
        <EmptyState
          icon={Coins}
          title="Nessun movimento"
          text="Le assegnazioni del semestre e gli addebiti delle promozioni approvate compaiono qui."
        />
      }
    />
  )
}

/**
 * The association's Crediti tab, shown only while credits are on: the balance per bucket and what its submitted
 * requests are expected to use, the semester, any sanction, the movements, and how the credits work.
 */
export function CreditsTab({ account, rules }: { account: CreditAccount | "unavailable"; rules: CreditRules }) {
  const catalogue = useCourseCatalogue()
  if (account === "unavailable")
    return (
      <div className="space-y-5">
        <InlineAlert tone="danger">Impossibile caricare i crediti. Ricarica la pagina tra poco.</InlineAlert>
        <CreditRulesNote rules={rules} />
      </div>
    )
  const bonus = bonusCourses(rules, account.courses, catalogue)
  return (
    <div className="space-y-5">
      <section className="space-y-3" aria-labelledby="credits-balance">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="credits-balance" className="text-[17px] leading-6 font-semibold">
            Crediti
          </h2>
          <p className="text-sm text-(--pn-fg-muted)">
            {account.period ? periodLabel(account.period) : "Nessun semestre ancora aperto"}
          </p>
        </div>
        <ul aria-label="Saldo dei crediti" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile
            value={formatCredits(account.balance.general)}
            label="Crediti disponibili"
            description="Per tutti i canali e i gruppi."
          />
          <StatTile
            value={formatCredits(account.balance.bonus)}
            label={
              bonus.length ? `Crediti bonus (solo ${bonus.join(", ")})` : "Crediti bonus (solo nei corsi con il bonus)"
            }
            description="Si usano prima dei crediti disponibili, nei gruppi di quei corsi."
          />
          <StatTile
            value={formatCredits(account.expected.general + account.expected.bonus)}
            label="Uso previsto"
            description={
              account.expected.bonus > 0
                ? sensitive`Il costo stimato delle richieste inviate e non ancora approvate, di cui ${formatCredits(account.expected.bonus)} dal bonus.`
                : "Il costo stimato delle richieste inviate e non ancora approvate."
            }
          />
        </ul>
        {account.sanction && (
          <InlineAlert tone="warning">
            <span className="block font-medium">
              {account.sanction.periods === 1
                ? "Sanzione: nessuna assegnazione nel semestre che inizia il "
                : "Sanzione: nessuna assegnazione nei semestri che iniziano il "}
              {periodsFrom(rules, account.sanction.fromPeriod, account.sanction.periods).map(formatDay).join(" e il ")}.
            </span>
            <span className="whitespace-pre-wrap">
              <Sensitive>{account.sanction.reason}</Sensitive>
            </span>
          </InlineAlert>
        )}
      </section>
      <section className="space-y-3" aria-labelledby="credits-movements">
        <h2 id="credits-movements" className="text-[17px] leading-6 font-semibold">
          Movimenti
        </h2>
        <CreditMovements entries={account.entries} linkRequests />
      </section>
      <CreditRulesNote rules={rules} />
    </div>
  )
}

/** The rules and the account of `associationId`, read when the form opens or the association changes. */
export function useCreditContext(associationId: string): CreditContext {
  const loadRules = useServerFn(getCreditRules)
  const loadAccount = useServerFn(getCreditAccount)
  const [context, setContext] = useState<CreditContext>({ state: "loading" })
  useEffect(() => {
    let current = true
    setContext({ state: "loading" })
    void loadCreditContext(loadRules, () => loadAccount({ data: { associationId } })).then((loaded) => {
      if (current) setContext(loaded)
    })
    return () => {
      current = false
    }
  }, [associationId, loadRules, loadAccount])
  return context
}

/**
 * The courses whose tracks list each exam of an exam target without a course, from the exam search: the discount and
 * the bonus read them. `remember` adds those the form already found; `examKnown` is false while an exam's lookup runs and
 * after it fails, when its cost is only provisional (`costProvisional`).
 */
export function useExamCourses(targets: readonly (PromotionTarget | null)[], enabled: boolean) {
  const search = useServerFn(searchPromotionExams)
  const [found, setFound] = useState<ReadonlyMap<string, readonly number[] | null>>(new Map())
  const missing = [
    ...new Set(
      targets.flatMap((target) =>
        target?.kind === "examGroup" && target.courseCode === null && !found.has(target.examCode)
          ? [target.examCode]
          : []
      )
    ),
  ]
  const key = missing.join(",")
  useEffect(() => {
    if (!enabled || !key) return
    let current = true
    void Promise.all(
      key.split(",").map(async (examCode) => {
        try {
          const exams = await search({ data: { query: examCode } })
          return [examCode, exams.find((exam) => exam.examCode === examCode)?.courses ?? []] as const
        } catch (error) {
          console.error(error)
          return [examCode, null] as const
        }
      })
    ).then((entries) => {
      if (current) setFound((before) => new Map([...before, ...entries]))
    })
    return () => {
      current = false
    }
  }, [enabled, key, search])
  return {
    examCourses: (examCode: string) => found.get(examCode) ?? [],
    examKnown: (examCode: string) => !!found.get(examCode),
    remember: (examCode: string, courses: readonly number[]) =>
      setFound((before) => new Map([...before, [examCode, courses]])),
  }
}

type ExamLookup = Pick<ReturnType<typeof useExamCourses>, "examCourses" | "examKnown">

/** One target's line: its name, its cost and why, then its groups, each with its part of the cost. */
function BreakdownLine({
  label,
  target,
  groups = target ? chosenGroups(target) : [],
  item,
  percent,
}: {
  label: string
  target: PromotionTarget | null
  /** The groups the cost counts: those chosen in the request, unless an approval confirmed others. */
  groups?: readonly PromotionTargetGroup[]
  item: CreditBreakdown | null
  percent: number
}) {
  const notes = item ? breakdownNotes(item, percent) : []
  const amounts = target && item ? costPerGroup(target, item.amount, groups.length) : null
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-1.5">
      <span className="min-w-0 wrap-anywhere">{label}</span>
      <span className="ml-auto text-right">
        <span className="font-medium tabular-nums">
          {item === null ? "—" : item.amount === null ? "Altro: lo valuta PoliNetwork" : creditsText(item.amount)}
        </span>
        {notes.length > 0 && <span className="block text-xs text-(--pn-fg-muted)">{notes.join(" · ")}</span>}
      </span>
      {item && groups.length > 0 && (
        <ul className="w-full space-y-0.5 pl-3 text-xs text-(--pn-fg-muted)">
          {groups.map((group, index) => (
            <li key={groupKey(group)} className="flex items-center gap-2">
              <PlatformGlyph platform={group.platform} className="size-3" />
              <span className="min-w-0 flex-1 wrap-anywhere">{group.title}</span>
              <span className="tabular-nums">{amounts ? creditsText(amounts[index]) : "compreso"}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/** What the estimate counts for a target that costs per confirmed group. */
const PER_GROUP =
  "I gruppi di livello e di esame costano per gruppo: dove non ne è stato scelto nessuno la stima ne conta uno, con più gruppi il costo sale."

/**
 * Under Destinatari, while credits are on: "Costo stimato: 1,5 crediti", each target's cost, and the balance after.
 * Targets not complete yet show no cost. `over`: the estimate exceeds what the association can spend now.
 */
export function CostEstimate({
  context,
  rows,
  exams,
}: {
  context: CreditContext
  /** The form's targets in order, null for one still incomplete. */
  rows: readonly { target: PromotionTarget | null; label: string }[]
  exams: ExamLookup
}) {
  const catalogue = useCourseCatalogue()
  // Nothing until the rules say credits are on, so a form with credits off never shows a line about them.
  if (context.state === "off" || context.state === "loading") return null
  if (context.state === "unavailable")
    return (
      <InlineAlert tone="neutral">
        Non è stato possibile leggere i crediti dell’associazione: PoliNetwork controlla il costo all’invio.
      </InlineAlert>
    )
  const estimate = creditEstimate(context, rows, exams, catalogue)
  const { cost, items, fit, provisional, over } = estimate
  const expected = context.account.expected.general + context.account.expected.bonus
  return (
    <div className="space-y-2 rounded-lg border border-(--pn-line) p-3 text-sm" aria-live="polite">
      <p className="font-medium">
        {provisional ? "Costo provvisorio" : "Costo stimato"}: {creditsText(cost.estimate)}
        {cost.unpriced && (
          <span className="font-normal text-(--pn-fg-muted)">, più «Altro», che valuta PoliNetwork</span>
        )}
      </p>
      {rows.length > 0 && (
        <ul className="divide-y divide-(--pn-line)">
          {rows.map((row, index) => (
            <BreakdownLine
              // Rows are the form's targets in order: the breakdown follows them.
              // oxlint-disable-next-line react/no-array-index-key
              key={index}
              label={row.label}
              target={row.target}
              item={items[index]}
              percent={context.rules.ownCourseMultiplierPercent}
            />
          ))}
        </ul>
      )}
      <p className="text-(--pn-fg-muted)">
        {fit.after.general >= 0
          ? sensitive`Dopo l’approvazione restano ${creditsText(fit.after.general)} disponibili`
          : sensitive`Disponibili ora: ${creditsText(Math.max(0, fit.available))}`}
        {context.account.balance.bonus > 0 ? sensitive` e ${formatCredits(Math.max(0, fit.after.bonus))} bonus` : null}
        {expected > 0 ? sensitive`, contando ${creditsText(expected)} già previsti per le richieste inviate.` : "."}
      </p>
      {pricedPerGroup(rows.map((row) => row.target)) && <p className="text-(--pn-fg-muted)">{PER_GROUP}</p>}
      {provisional && (
        <p className="text-(--pn-fg-muted)">
          Non sappiamo ancora se un corso o un esame scelto è dei vostri, quindi è contato a prezzo pieno: il costo può
          essere più basso. PoliNetwork lo controlla all’invio.
        </p>
      )}
      {over && (
        <InlineAlert tone="danger">
          Il costo stimato supera i crediti disponibili: «Invia a PoliNetwork» resta disattivato. Togli qualche
          destinatario, scegli gruppi dei vostri corsi, oppure salva la bozza e inviala nel prossimo semestre.
        </InlineAlert>
      )}
    </div>
  )
}

/**
 * The estimate of the form's complete targets, each back on its row, and whether the association can't afford it
 * (`over`, never while `provisional`: the backend decides then).
 */
export function creditEstimate(
  context: Extract<CreditContext, { state: "ready" }>,
  rows: readonly { target: PromotionTarget | null }[],
  exams: ExamLookup,
  catalogue: CourseCatalogue | null
) {
  const complete = rows.flatMap((row, index) => (row.target ? [{ target: row.target, index }] : []))
  const targets = complete.map((c) => c.target)
  const input = {
    rules: context.rules,
    courses: context.account.courses,
    catalogue: catalogue?.courses,
    examCourses: exams.examCourses,
    bonusBalance: bonusLeft(context.account),
  }
  const cost = promotionCost(targets, input)
  const items: (CreditBreakdown | null)[] = rows.map(() => null)
  cost.breakdown.forEach((item, i) => {
    items[complete[i].index] = item
  })
  const fit = affordability(cost.breakdown, context.account)
  const provisional = costProvisional(targets, input, exams.examKnown)
  return { cost, items, fit, provisional, over: fit.over && !provisional }
}

/** The groups an approval confirmed for a target, without the channels known only by name. */
const confirmedFor = (confirmed: readonly PromotionGroupChoice[], targetIndex: number): PromotionTargetGroup[] =>
  confirmed.flatMap((choice) => {
    const group = choice.targetIndex === targetIndex ? confirmedGroup(choice) : null
    return group ? [{ ...group, title: choice.title }] : []
  })

/**
 * The request page's cost, from the backend: what approval debited (and in which semester), or the estimate. Shown
 * only while credits are on, when the backend sends it.
 */
export function PromotionCostPanel({
  cost,
  targets,
  exams,
  percent,
  title,
  confirmed,
}: {
  cost: PromotionCost
  targets: readonly PromotionTarget[]
  /** The approval's groups, once there are any: the cost counts these, not those the association chose. */
  confirmed?: readonly PromotionGroupChoice[]
  /** The names of the exam codes the targets use. */
  exams?: ReadonlyMap<string, string>
  percent: number | null
  /** In place of the heading the cost gives itself, as the approval dialog words it. */
  title?: string
}) {
  const id = useId()
  const catalogue = useCourseCatalogue()
  const shown = cost.final ?? cost
  return (
    <section className={panelClass} aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={id} className="font-medium">
          {title ??
            (cost.final
              ? `Crediti addebitati: ${creditsText(cost.final.amount)}`
              : `Costo stimato: ${creditsText(cost.estimate)}`)}
        </h2>
        {cost.final && <span className="text-sm text-(--pn-fg-muted)">{periodLabel(cost.final.period)}</span>}
      </div>
      {!cost.final && cost.unpriced && !title && (
        <p className="text-sm text-(--pn-fg-muted)">
          I destinatari «Altro» li valuta PoliNetwork quando approva: il costo finale può essere più alto.
        </p>
      )}
      {!cost.final && pricedPerGroup(targets) && !title && <p className="text-sm text-(--pn-fg-muted)">{PER_GROUP}</p>}
      <ul className="divide-y divide-(--pn-line) text-sm">
        {shown.breakdown.map((item) => {
          const target = targets[item.targetIndex]
          return (
            <BreakdownLine
              key={item.targetIndex}
              label={target ? describeTarget(target, catalogue, exams) : `Destinatario ${item.targetIndex + 1}`}
              target={target ?? null}
              groups={confirmed && confirmedFor(confirmed, item.targetIndex)}
              item={item}
              percent={percent ?? 50}
            />
          )
        })}
      </ul>
    </section>
  )
}
