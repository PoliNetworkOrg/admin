import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Coins, Gavel, List, SlidersHorizontal } from "lucide-react"
import { useEffect, useId, useState } from "react"

import {
  checkboxControl,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FormDialog,
  FormField,
  IconButton,
  InlineAlert,
  inlineLink,
  SelectField,
  Sensitive,
  sensitive,
  SensitiveDetails,
  Spinner,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

import {
  adjustCredits,
  getCreditAccount,
  getCreditOverview,
  openCreditPeriod,
  sanctionCredits,
  saveCreditRules,
} from "./credit.functions"
import { CoursePicker, useCourseCatalogue } from "./portal-course-fields"
import {
  CREDIT_BUCKET_LABEL,
  CREDIT_RULES_CITATION,
  CREDIT_UNCERTAIN,
  creditsText,
  formatCredits,
  formatDay,
  MONTH_NAMES,
  openedText,
  openSummary,
  parseCredits,
  periodLabel,
  rulesChanges,
} from "./portal-credits"
import { CreditMovements } from "./portal-credits-ui"
import { formatMoment } from "./portal-dates"
import { portalSubmissionError } from "./portal-errors"
import { PROMOTION_RULES_URL } from "./portal-promotions"
import { panelClass, PortalBadge, ReasonDialog, TextField } from "./portal-ui"
import {
  CREDIT_MAX,
  CREDIT_REASON_MAX,
  type CreditAccount,
  type CreditBucket,
  creditBuckets,
  type CreditOpenPeriodResult,
  type CreditOverview,
  type CreditRules,
  creditRulesSchema,
} from "./portal.contract"

type Association = CreditOverview["associations"][number]
type Router = ReturnType<typeof useRouter>

/** After a change: every loader again, then the toast; a failed reload is not a failed change. */
async function reload(router: Router, done: string) {
  try {
    await router.invalidate({ sync: true })
  } catch (error) {
    console.error(error)
    appToast.warning(`${done} La pagina non si è aggiornata: ricaricala senza ripetere l’operazione.`)
    return
  }
  appToast.success(done)
}

/**
 * A command whose outcome a failure may leave unknown: the backend's refusals as they are, any other failure as
 * `uncertain`. `refresh` first, so that the balances behind the message are the ones after it.
 */
async function settled(command: Promise<unknown>, uncertain: string, refresh: () => Promise<void>) {
  try {
    await command
  } catch (error) {
    console.error(error)
    await refresh()
    throw new Error(portalSubmissionError(error instanceof Error ? error.message : "", uncertain))
  }
}

const COST_LABEL = {
  levelGeneral: "Gruppo generale di livello",
  courseAll: "Tutti i gruppi di un corso",
  examGroup: "Gruppo di un esame o scaglione",
  courseBroadcast: "Canale broadcast di un corso",
  poliassociazioni: "Canale PoliAssociazioni",
} satisfies Record<keyof CreditRules["costs"], string>
const COST_FIELDS = [
  ["levelGeneral", "Per ogni gruppo confermato."],
  ["courseAll", "Una volta, quanti che siano i gruppi."],
  ["examGroup", "Per ogni gruppo confermato."],
  ["courseBroadcast", undefined],
  ["poliassociazioni", undefined],
] as const satisfies readonly [keyof CreditRules["costs"], string | undefined][]

type RulesForm = {
  semesterGrant: string
  starts: { month: number; day: string }[]
  costs: Record<keyof CreditRules["costs"], string>
  percent: string
  bonusAmount: string
  bonusCourses: number[]
  sanctionSemesters: string
}
const formOf = (rules: CreditRules): RulesForm => ({
  semesterGrant: formatCredits(rules.semesterGrant),
  starts: rules.semesterStarts.map((s) => ({ month: s.month, day: String(s.day) })),
  costs: {
    levelGeneral: formatCredits(rules.costs.levelGeneral),
    courseAll: formatCredits(rules.costs.courseAll),
    examGroup: formatCredits(rules.costs.examGroup),
    courseBroadcast: formatCredits(rules.costs.courseBroadcast),
    poliassociazioni: formatCredits(rules.costs.poliassociazioni),
  },
  percent: String(rules.ownCourseMultiplierPercent),
  bonusAmount: formatCredits(rules.bonus.amount),
  bonusCourses: [...rules.bonus.courseCodes],
  sanctionSemesters: String(rules.sanctionSemesters),
})

/** The rules the form names, or an Italian sentence saying what to fix. */
function rulesFrom(form: RulesForm, enabled: boolean): CreditRules {
  const amount = (label: string, text: string) => {
    const value = parseCredits(text)
    if (value === null || value < 0 || value > CREDIT_MAX)
      throw new Error(`${label}: scrivi un numero di crediti, ad esempio 3 o 0,5.`)
    return value
  }
  const whole = (label: string, text: string, max: number) => {
    const value = Number(text.trim())
    if (!/^\d+$/.test(text.trim()) || value > max) throw new Error(`${label}: scrivi un numero intero da 0 a ${max}.`)
    return value
  }
  const rules = {
    enabled,
    semesterGrant: amount("Crediti a semestre", form.semesterGrant),
    semesterStarts: form.starts.map((s, index) => ({
      month: s.month,
      day: whole(`Inizio del semestre ${index + 1}`, s.day, 31),
    })),
    costs: {
      levelGeneral: amount(COST_LABEL.levelGeneral, form.costs.levelGeneral),
      courseAll: amount(COST_LABEL.courseAll, form.costs.courseAll),
      examGroup: amount(COST_LABEL.examGroup, form.costs.examGroup),
      courseBroadcast: amount(COST_LABEL.courseBroadcast, form.costs.courseBroadcast),
      poliassociazioni: amount(COST_LABEL.poliassociazioni, form.costs.poliassociazioni),
    },
    ownCourseMultiplierPercent: whole("Costo nel corso dell’associazione", form.percent, 100),
    bonus: { amount: amount("Bonus a semestre", form.bonusAmount), courseCodes: form.bonusCourses },
    sanctionSemesters: whole("Semestri di sanzione", form.sanctionSemesters, 10),
  }
  const parsed = creditRulesSchema.safeParse(rules)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    throw new Error(
      issue?.message === "Semester starts must be different"
        ? "Le date di inizio dei semestri devono essere diverse."
        : issue?.message === "Choose a day every year has"
          ? "Scegli per ogni semestre un giorno che esiste in ogni anno (non il 29 febbraio)."
          : "Controlla le regole: un valore non è valido."
    )
  }
  return parsed.data
}

const monthOptions = MONTH_NAMES.map((name, index) => ({ value: String(index + 1), label: name }))

/** Regole: the switch, then every rule, saved together after a diff of what changes. */
function RulesSection({ rules }: { rules: CreditRules }) {
  const id = useId()
  const router = useRouter()
  const catalogue = useCourseCatalogue()
  const save = useServerFn(saveCreditRules)
  const [form, setForm] = useState(() => formOf(rules))
  const [toggling, setToggling] = useState(false)
  const [diff, setDiff] = useState<{ next: CreditRules; changes: ReturnType<typeof rulesChanges> } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const set = <K extends keyof RulesForm>(key: K, value: RulesForm[K]) => setForm({ ...form, [key]: value })
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(rules))
  return (
    <section className={panelClass} aria-labelledby={`${id}-title`}>
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-[17px] leading-6 font-semibold">
          Regole
        </h2>
        <p className="text-sm text-(--pn-fg-muted)">
          I valori iniziali sono quelli del{" "}
          <a href={PROMOTION_RULES_URL} target="_blank" rel="noreferrer" className={inlineLink}>
            {CREDIT_RULES_CITATION}
          </a>
          . Gli importi sono in crediti (0,5 è mezzo credito); cambiarli non tocca i movimenti già registrati.
        </p>
      </div>
      <label className="flex items-start gap-2.5 rounded-lg border border-(--pn-line) p-3 text-[14px]">
        <Checkbox checked={rules.enabled} onCheckedChange={() => setToggling(true)} className={checkboxControl} />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">Attiva i crediti</span>
          <span className="text-[13px] text-(--pn-fg-muted)">
            {rules.enabled
              ? "Attivi: le richieste mostrano il costo, l’invio si ferma oltre il saldo e l’approvazione addebita i crediti."
              : "Spenti: nessun costo, nessun controllo e nessun addebito; i referenti non vedono la scheda Crediti."}
          </span>
        </span>
      </label>
      <ConfirmDialog
        open={toggling}
        onOpenChange={setToggling}
        title={rules.enabled ? "Disattivare i crediti?" : "Attivare i crediti?"}
        description={`${
          rules.enabled
            ? "Da subito le promozioni non costano nulla e non si controlla il saldo. I movimenti registrati restano, e le richieste già approvate non vengono ricalcolate."
            : "Da subito i referenti vedono il saldo e il costo stimato, non possono inviare richieste oltre il saldo, e ogni approvazione addebita i crediti. Le richieste già approvate non vengono addebitate. Poi apri il semestre per assegnare i crediti."
        }${dirty ? " Vale con le regole salvate: le modifiche non ancora salvate restano nel modulo, da salvare a parte." : ""}`}
        confirmLabel={rules.enabled ? "Disattiva" : "Attiva i crediti"}
        cancelLabel="Annulla"
        tone={rules.enabled ? "danger" : "primary"}
        onConfirm={async () => {
          await save({ data: { rules: { ...rules, enabled: !rules.enabled }, from: rules } })
          await reload(router, rules.enabled ? "Crediti disattivati." : "Crediti attivati.")
        }}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Crediti a semestre"
          value={form.semesterGrant}
          onChange={(value) => set("semesterGrant", value)}
          maxLength={10}
          hint="Per ogni associazione registrata (c. 4). Non si accumulano."
        />
        <TextField
          label="Semestri di sanzione"
          value={form.sanctionSemesters}
          onChange={(value) => set("sanctionSemesters", value)}
          maxLength={2}
          hint="Le assegnazioni che una sanzione salta (c. 10)."
        />
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Inizio dei semestri</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {form.starts.map((start, index) => (
            // The starts are the rules' positions: they never move while edited.
            // oxlint-disable-next-line react/no-array-index-key
            <div key={index} className="flex items-end gap-2">
              <FormField htmlFor={`${id}-day-${index}`} label={`Semestre ${index + 1} · giorno`} className="w-36">
                <Input
                  id={`${id}-day-${index}`}
                  inputMode="numeric"
                  value={start.day}
                  maxLength={2}
                  onChange={(e) =>
                    set(
                      "starts",
                      form.starts.map((s, at) => (at === index ? { ...s, day: e.target.value } : s))
                    )
                  }
                />
              </FormField>
              <FormField htmlFor={`${id}-month-${index}`} label="Mese" className="min-w-0 flex-1">
                <SelectField
                  id={`${id}-month-${index}`}
                  value={String(start.month)}
                  options={monthOptions}
                  onChange={(month) =>
                    set(
                      "starts",
                      form.starts.map((s, at) => (at === index ? { ...s, month: Number(month) } : s))
                    )
                  }
                />
              </FormField>
            </div>
          ))}
        </div>
        <p className="text-xs text-(--pn-fg-muted)">Date italiane. Ogni semestre si apre a mano, da Semestri.</p>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Costo di un invio (c. 5)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {COST_FIELDS.map(([key, hint]) => (
            <TextField
              key={key}
              label={COST_LABEL[key]}
              value={form.costs[key]}
              onChange={(value) => set("costs", { ...form.costs, [key]: value })}
              maxLength={10}
              hint={hint}
            />
          ))}
        </div>
        <p className="text-xs text-(--pn-fg-muted)">«Altro» lo prezza chi approva la richiesta.</p>
      </fieldset>
      <TextField
        label="Costo nel corso dell’associazione (%)"
        value={form.percent}
        onChange={(value) => set("percent", value)}
        maxLength={3}
        hint="Nei gruppi e nei canali di un corso che la scheda pubblica indica (c. 6): 50 è metà prezzo."
      />
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">Bonus dei corsi piccoli (c. 7)</legend>
        <TextField
          label="Bonus a semestre"
          value={form.bonusAmount}
          onChange={(value) => set("bonusAmount", value)}
          maxLength={10}
          hint="In più, per le associazioni che indicano uno dei corsi qui sotto; si spende solo nei gruppi di quei corsi."
        />
        {catalogue ? (
          <FormField htmlFor={`${id}-bonus`} label="Corsi con il bonus">
            <CoursePicker
              id={`${id}-bonus`}
              catalogue={catalogue}
              value={form.bonusCourses}
              onChange={(codes) => set("bonusCourses", codes)}
              max={500}
              label="Corsi con il bonus"
            />
          </FormField>
        ) : (
          <InlineAlert tone="warning">
            Non è stato possibile caricare l’elenco dei corsi: i corsi con il bonus restano come sono. Ricarica la
            pagina per cambiarli.
          </InlineAlert>
        )}
      </fieldset>
      {error && <InlineAlert tone="danger">{error}</InlineAlert>}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          disabled={!dirty}
          onClick={() => {
            setError(null)
            try {
              const next = rulesFrom(form, rules.enabled)
              setDiff({ next, changes: rulesChanges(rules, next, catalogue) })
            } catch (caught) {
              console.error(caught)
              setError(caught instanceof Error ? caught.message : "Controlla le regole.")
            }
          }}
        >
          Salva regole
        </Button>
        {dirty && (
          <Button variant="outline" onClick={() => setForm(formOf(rules))}>
            Annulla le modifiche
          </Button>
        )}
      </div>
      {diff && (
        <FormDialog
          open
          onOpenChange={(open) => {
            if (!open) setDiff(null)
          }}
          title="Salvare le nuove regole?"
          description="Valgono da subito per le richieste e le approvazioni; i movimenti già registrati restano come sono."
          noun="regole"
          locale="it"
          dirty={false}
          submitLabel="Salva regole"
          canSubmit={diff.changes.length > 0}
          onSubmit={async () => {
            await save({ data: { rules: diff.next, from: rules } })
            await reload(router, "Regole salvate.")
            setDiff(null)
          }}
        >
          {diff.changes.length === 0 ? (
            <p className="text-sm">Nessuna modifica.</p>
          ) : (
            <dl className="divide-y divide-(--pn-line) text-sm">
              {diff.changes.map((change) => (
                <div key={change.label} className="grid gap-1 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <dt className="font-medium">{change.label}</dt>
                  <dd className="wrap-anywhere">
                    <span className="text-(--pn-fg-muted) line-through">{change.before}</span> → {change.after}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </FormDialog>
      )}
    </section>
  )
}

/** Semestri: the current semester, whether its grant has run, and "Apri il semestre" with a dry run first. */
function SemesterSection({ overview, rules }: { overview: CreditOverview; rules: CreditRules }) {
  const id = useId()
  const router = useRouter()
  const open = useServerFn(openCreditPeriod)
  const [checking, setChecking] = useState(false)
  const [preview, setPreview] = useState<CreditOpenPeriodResult | null>(null)
  const opened = overview.periods.find((p) => p.period === overview.current)
  const nothingToDo = !!preview && preview.alreadyOpen && preview.granted === 0 && preview.bonus === 0
  return (
    <section className={panelClass} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="text-[17px] leading-6 font-semibold">
        Semestri
      </h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {periodLabel(overview.current)}
            <PortalBadge tone={overview.open ? "success" : "warning"}>
              {overview.open ? "Aperto" : "Non ancora aperto"}
            </PortalBadge>
          </p>
          <p className="text-sm text-(--pn-fg-muted)">
            {opened ? (
              <>
                Aperto il {formatMoment(opened.openedAt)} da <Sensitive>{opened.openedByName}</Sensitive>.
              </>
            ) : (
              "Aprendolo, i crediti rimasti del semestre precedente scadono e ogni associazione registrata riceve quelli nuovi."
            )}
          </p>
        </div>
        <Button
          variant={overview.open ? "outline" : "default"}
          disabled={!rules.enabled || checking}
          onClick={async () => {
            setChecking(true)
            try {
              setPreview(await open({ data: { period: overview.current, dryRun: true } }))
            } catch (error) {
              console.error(error)
              appToast.error(error instanceof Error ? error.message : "Impossibile controllare il semestre.")
            } finally {
              setChecking(false)
            }
          }}
        >
          {checking ? "Controllo…" : "Apri il semestre"}
        </Button>
      </div>
      {!rules.enabled && (
        <p className="text-sm text-(--pn-fg-muted)">Attiva i crediti, in Regole, per aprire il semestre.</p>
      )}
      {overview.periods.length > 0 && (
        <details className="border-t border-(--pn-line) pt-3">
          <summary className="cursor-pointer text-sm font-medium">Semestri aperti</summary>
          <ul className="mt-2 space-y-1 text-sm">
            {overview.periods.map((p) => (
              <li key={p.period}>
                {periodLabel(p.period)}{" "}
                <span className="text-(--pn-fg-muted)">
                  · aperto il {formatMoment(p.openedAt)} da <Sensitive>{p.openedByName}</Sensitive>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {preview && (
        <ConfirmDialog
          open
          onOpenChange={(next) => {
            if (!next) setPreview(null)
          }}
          title={
            preview.alreadyOpen
              ? `Il ${periodLabel(preview.period).toLowerCase()} è già aperto`
              : `Aprire il ${periodLabel(preview.period).toLowerCase()}?`
          }
          description={
            nothingToDo ? (
              "Ogni associazione ha già ricevuto i crediti di questo semestre: non c’è niente da assegnare."
            ) : preview.alreadyOpen ? (
              <SensitiveDetails>{`Alcune associazioni non hanno ancora i crediti di questo semestre: ${openSummary(preview, rules)}.`}</SensitiveDetails>
            ) : (
              <SensitiveDetails>{`${openSummary(preview, rules)}. I crediti rimasti del semestre precedente scadono. Non si può annullare.`}</SensitiveDetails>
            )
          }
          confirmLabel={nothingToDo ? "Chiudi" : preview.alreadyOpen ? "Assegna" : "Apri il semestre"}
          cancelLabel="Annulla"
          tone="primary"
          onConfirm={async () => {
            if (nothingToDo) return
            const result = await open({ data: { period: preview.period, dryRun: false } })
            await reload(router, openedText(result))
          }}
        />
      )}
    </section>
  )
}

const bucketOptions = creditBuckets.map((value) => ({ value, label: CREDIT_BUCKET_LABEL[value] }))

/** An association's balance and movements, for a credit manager who may not open its page. */
function MovementsDialog({ association, onClose }: { association: Association; onClose: () => void }) {
  const load = useServerFn(getCreditAccount)
  const [account, setAccount] = useState<CreditAccount | "loading" | "unavailable">("loading")
  const canOpenAssociation = useCan("associations:review")
  const canReviewPromotions = useCan("associations:promotions:review")
  const { associationId } = association
  useEffect(() => {
    let current = true
    load({ data: { associationId } }).then(
      (loaded) => {
        if (current) setAccount(loaded)
      },
      (error: unknown) => {
        console.error(error)
        if (current) setAccount("unavailable")
      }
    )
    return () => {
      current = false
    }
  }, [associationId, load])
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      size="lg"
      title={`Movimenti di ${association.name}`}
      description={
        account !== "loading" && account !== "unavailable"
          ? sensitive`Saldo: ${formatCredits(account.balance.general)} disponibili e ${formatCredits(account.balance.bonus)} bonus.`
          : undefined
      }
      noun="movimenti"
      locale="it"
      dirty={false}
      onSubmit={onClose}
      footer={
        <Button variant="outline" onClick={onClose}>
          Chiudi
        </Button>
      }
    >
      {account === "loading" ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : account === "unavailable" ? (
        <InlineAlert tone="danger">Impossibile caricare i movimenti. Chiudi e riprova tra poco.</InlineAlert>
      ) : (
        <CreditMovements entries={account.entries} linkRequests={canOpenAssociation || canReviewPromotions} />
      )}
    </FormDialog>
  )
}

/**
 * Rettifica: one bucket, ± an amount, and the reason the association's representatives read. `refresh` reads the
 * balances again after a failure.
 */
function AdjustDialog({
  association,
  refresh,
  onClose,
}: {
  association: Association
  refresh: () => Promise<void>
  onClose: () => void
}) {
  const id = useId()
  // The adjustment's own name: sent again from this dialog, the backend records it once.
  const [command] = useState(() => crypto.randomUUID())
  const [sent, setSent] = useState(false)
  const router = useRouter()
  const adjust = useServerFn(adjustCredits)
  const [bucket, setBucket] = useState<CreditBucket>("general")
  const [amount, setAmount] = useState("")
  const [reason, setReason] = useState("")
  const parsed = parseCredits(amount)
  const balance = association[bucket]
  const after = parsed === null ? null : balance + parsed
  const tooMuch = parsed !== null && Math.abs(parsed) > CREDIT_MAX
  // Once sent, the balance may already count it: then only the backend knows whether it goes below zero.
  const below = after !== null && after < 0 && !sent
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Rettifica i crediti di ${association.name}`}
      description="Positiva aggiunge, negativa toglie. Il movimento resta nel registro con la motivazione, che i referenti dell’associazione leggono."
      noun="rettifica"
      locale="it"
      dirty={!!amount || !!reason}
      submitLabel="Registra la rettifica"
      canSubmit={parsed !== null && parsed !== 0 && !tooMuch && !below && !!reason.trim()}
      onSubmit={async () => {
        if (parsed === null || parsed === 0) throw new Error("Scrivi un importo diverso da zero, ad esempio +1 o -0,5.")
        setSent(true)
        await settled(
          adjust({ data: { id: command, associationId: association.associationId, bucket, amount: parsed, reason } }),
          CREDIT_UNCERTAIN.adjust,
          refresh
        )
        await reload(router, "Rettifica registrata.")
        onClose()
      }}
    >
      <FormField htmlFor={`${id}-bucket`} label="Crediti">
        <SelectField id={`${id}-bucket`} value={bucket} options={bucketOptions} onChange={setBucket} />
      </FormField>
      <TextField
        label="Importo"
        value={amount}
        onChange={setAmount}
        maxLength={10}
        hint={
          <>
            Ad esempio +1 o -0,5. {sensitive`Saldo attuale: ${formatCredits(balance)}`}
            {after !== null && parsed !== 0 && !sent && sensitive`, dopo: ${formatCredits(after)}`}.
          </>
        }
        error={
          amount.trim() && parsed === null
            ? "Scrivi un numero di crediti, ad esempio +1 o -0,5."
            : tooMuch
              ? `Al massimo ${creditsText(CREDIT_MAX)} per volta.`
              : below
                ? "Il saldo non può scendere sotto zero."
                : undefined
        }
      />
      <TextField label="Motivazione" value={reason} onChange={setReason} multiline maxLength={CREDIT_REASON_MAX} />
    </FormDialog>
  )
}

/** Associazioni: every registered association's balance, with Movimenti, Rettifica and Sanziona. */
function AssociationsSection({ overview, rules }: { overview: CreditOverview; rules: CreditRules }) {
  const router = useRouter()
  const sanction = useServerFn(sanctionCredits)
  const loadOverview = useServerFn(getCreditOverview)
  const canOpenAssociation = useCan("associations:review")
  const [dialog, setDialog] = useState<{
    kind: "movements" | "adjust" | "sanction"
    id: string
    command: string
  } | null>(null)
  // `command` names the sanction this dialog sends, so that sent again it counts once.
  const openDialog = (kind: "movements" | "adjust" | "sanction", a: Association) =>
    setDialog({ kind, id: a.associationId, command: crypto.randomUUID() })
  // From the overview as it is now: its balances change under an open dialog.
  const chosen = dialog && overview.associations.find((a) => a.associationId === dialog.id)
  const closeDialog = () => setDialog(null)
  /** After a failure: the balances again, only if they can be read, so that the dialog and its message stay. */
  const refresh = async () => {
    try {
      await loadOverview()
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
  }
  const columns: DataTableColumn<Association>[] = [
    {
      id: "name",
      label: "Associazione",
      fill: true,
      mobile: "main",
      cell: (a) => (
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {/* The association's page is the approvers': the other managers read the same movements from Movimenti. */}
          {canOpenAssociation ? (
            <Link
              to="/dashboard/associations/$id"
              params={{ id: a.associationId }}
              search={{ tab: "crediti" }}
              className="truncate font-medium hover:underline"
            >
              {a.name}
            </Link>
          ) : (
            <span className="truncate font-medium">{a.name}</span>
          )}
          {a.sanctionedUntil && <PortalBadge tone="danger">Sanzionata</PortalBadge>}
        </span>
      ),
    },
    {
      id: "general",
      label: "Disponibili",
      align: "end",
      minWidth: 110,
      className: "w-px whitespace-nowrap tabular-nums",
      cell: (a) => <Sensitive>{formatCredits(a.general)}</Sensitive>,
    },
    {
      id: "bonus",
      label: "Bonus",
      align: "end",
      minWidth: 90,
      className: "w-px whitespace-nowrap tabular-nums",
      cell: (a) => <Sensitive>{formatCredits(a.bonus)}</Sensitive>,
    },
    {
      id: "lastGrant",
      label: "Ultima assegnazione",
      priority: 1,
      minWidth: 200,
      className: "w-px whitespace-nowrap",
      cell: (a) =>
        a.sanctionedUntil ? (
          <span className="text-(--pn-fg-muted)">Sospesa fino al semestre del {formatDay(a.sanctionedUntil)}</span>
        ) : a.lastGrant ? (
          formatDay(a.lastGrant)
        ) : (
          <span className="text-(--pn-fg-muted)">—</span>
        ),
    },
  ]
  return (
    <section className="space-y-3" aria-labelledby="credits-associations">
      <h2 id="credits-associations" className="text-[17px] leading-6 font-semibold">
        Associazioni
      </h2>
      <DataTable
        label="Crediti delle associazioni"
        locale="it"
        columns={columns}
        rows={overview.associations}
        getRowId={(a) => a.associationId}
        actions={(a) => (
          <>
            <IconButton label="Movimenti" icon={List} onClick={() => openDialog("movements", a)} />
            <IconButton label="Rettifica" icon={SlidersHorizontal} onClick={() => openDialog("adjust", a)} />
            <IconButton label="Sanziona" icon={Gavel} tone="danger" onClick={() => openDialog("sanction", a)} />
          </>
        )}
        actionsWidth={140}
        empty={
          <EmptyState
            icon={Coins}
            title="Nessuna associazione registrata"
            text="Le associazioni con la registrazione approvata compaiono qui con i loro crediti."
          />
        }
      />
      {chosen && dialog.kind === "movements" && <MovementsDialog association={chosen} onClose={closeDialog} />}
      {chosen && dialog.kind === "adjust" && (
        <AdjustDialog association={chosen} refresh={refresh} onClose={closeDialog} />
      )}
      {chosen && dialog.kind === "sanction" && (
        <ReasonDialog
          title={`Sanzionare ${chosen.name}?`}
          description={`I crediti dell’associazione vanno a zero e per ${rules.sanctionSemesters} ${
            rules.sanctionSemesters === 1 ? "semestre" : "semestri"
          } non riceve l’assegnazione (RRI, reg. 4 art. 7 c. 10). I responsabili ricevono un’email con la motivazione, che vedono anche nella scheda Crediti. Non si può annullare.`}
          label="Sanziona"
          danger
          confirmName={chosen.name}
          maxLength={CREDIT_REASON_MAX}
          onClose={closeDialog}
          onSubmit={async (reason) => {
            await settled(
              sanction({ data: { id: dialog.command, associationId: chosen.associationId, reason } }),
              CREDIT_UNCERTAIN.sanction,
              refresh
            )
            await reload(router, `${chosen.name} sanzionata.`)
          }}
        />
      )}
    </section>
  )
}

/**
 * Associazioni › Crediti, for the credit managers (`associations:credits:manage`): the rules, the semesters' grants
 * and every association's balance and movements, with adjustments and sanctions.
 */
export function CreditsPage({ overview, rules }: { overview: CreditOverview; rules: CreditRules }) {
  return (
    <>
      <PageBar
        width="wide"
        description="Le regole dei crediti per le promozioni, l’apertura dei semestri e il saldo di ogni associazione."
      />
      <PageContent width="wide">
        <div className="space-y-6">
          {!rules.enabled && (
            <InlineAlert tone="info">
              I crediti sono spenti: le promozioni non costano nulla e i referenti non li vedono. Controlla le regole,
              attivale e apri il semestre.
            </InlineAlert>
          )}
          {/* New rules reset the form to them; turning credits on or off keeps the edits not yet saved. */}
          <RulesSection key={JSON.stringify({ ...rules, enabled: null })} rules={rules} />
          <SemesterSection overview={overview} rules={rules} />
          <AssociationsSection overview={overview} rules={rules} />
        </div>
      </PageContent>
    </>
  )
}
