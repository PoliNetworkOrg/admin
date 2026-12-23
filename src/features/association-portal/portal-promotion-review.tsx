import { useServerFn } from "@tanstack/react-start"
import { Plus, Search, X } from "lucide-react"
import { useId, useState } from "react"

import { FormDialog, FormField, InlineAlert, sensitive } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { useCourseCatalogue } from "./portal-course-fields"
import { courseName } from "./portal-courses"
import {
  bucketTotals,
  costProvisional,
  creditsText,
  formatCredits,
  parseCredits,
  promotionCost,
} from "./portal-credits"
import { PromotionCostPanel, useExamCourses } from "./portal-credits-ui"
import { formatMoment, romeMoment, romeParts } from "./portal-dates"
import { MomentFields, momentError } from "./portal-moment-fields"
import { conflictText, describeTarget, groupsComplete, jointFreeAt, namesGroups } from "./portal-promotions"
import { TextField, useSubmission } from "./portal-ui"
import {
  type CreditAccount,
  type CreditRules,
  httpUrl,
  type Promotion,
  type PromotionConflict,
  type PromotionGroup,
  type PromotionGroupChoice,
  type PromotionTarget,
  CREDIT_MAX,
} from "./portal.contract"
import { checkPromotionGroups, searchPromotionGroups } from "./promotion-review.functions"

/** A channel's name the reviewer can start from: PoliAssociazioni, the course's broadcast channel, "other"'s words. */
function suggestedTitle(target: PromotionTarget, course: (code: number) => string) {
  switch (target.kind) {
    case "poliassociazioni":
      return "PoliAssociazioni"
    case "courseBroadcast":
      return `Canale di ${course(target.courseCode)}`
    case "other":
      return target.description.slice(0, 200)
    default:
      return null
  }
}

/** The conflicts the 15-day rule finds, each in a sentence. */
function Conflicts({ conflicts }: { conflicts: PromotionConflict[] }) {
  return (
    <InlineAlert tone="warning">
      <span className="block font-medium">
        {conflicts.length === 1 ? "Un gruppo ha" : "Alcuni gruppi hanno"} già una promozione a meno di 15 giorni:
      </span>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {conflicts.map((conflict) => (
          <li key={`${conflict.telegramId}:${conflict.promotionId}`}>{conflictText(conflict, formatMoment)}</li>
        ))}
      </ul>
    </InlineAlert>
  )
}

/** Telegram groups by title or tag (`searchPromotionGroups`); choosing one adds it. */
function GroupSearch({ label, onPick }: { label: string; onPick: (group: PromotionGroup) => void }) {
  const id = useId()
  const search = useServerFn(searchPromotionGroups)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<PromotionGroup[] | null>(null)
  const [error, setError] = useState("")
  const [searching, setSearching] = useState(false)
  async function run() {
    if (query.trim().length < 2) {
      setError("Scrivi almeno 2 caratteri del nome o del tag.")
      return
    }
    setError("")
    setSearching(true)
    try {
      setResults(await search({ data: { query: query.trim() } }))
    } catch (caught) {
      console.error(caught)
      setError(caught instanceof Error ? caught.message : "Impossibile cercare i gruppi.")
    } finally {
      setSearching(false)
    }
  }
  return (
    <FormField htmlFor={id} label={label} error={error}>
      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            id={id}
            type="search"
            value={query}
            maxLength={100}
            placeholder="Nome o tag del gruppo"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              void run()
            }}
          />
          <Button variant="outline" disabled={searching} onClick={() => void run()}>
            <Search data-icon="inline-start" aria-hidden />
            {searching ? "Ricerca…" : "Cerca gruppo"}
          </Button>
        </div>
        {results && (
          <ul
            aria-label="Gruppi trovati"
            className="max-h-44 space-y-0.5 overflow-y-auto rounded-lg border border-(--pn-line) p-1"
          >
            {results.length === 0 && (
              <li className="px-2 py-1.5 text-sm text-(--pn-fg-muted)">Nessun gruppo trovato.</li>
            )}
            {results.map((group) => (
              <li key={group.telegramId}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-(--pn-hover)"
                  onClick={() => {
                    onPick(group)
                    setResults(null)
                    setQuery("")
                  }}
                >
                  <span className="wrap-anywhere">{group.title}</span>
                  <span className="text-xs text-(--pn-fg-muted)">
                    {[group.tag, ...group.labels].filter(Boolean).join(" · ")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </FormField>
  )
}

/** A channel the bot may not know, by its name. */
function ChannelName({ onAdd }: { onAdd: (title: string) => void }) {
  const id = useId()
  const [name, setName] = useState("")
  return (
    <FormField htmlFor={id} label="Oppure scrivi il nome del canale">
      <div className="flex gap-2">
        <Input id={id} value={name} maxLength={200} onChange={(e) => setName(e.target.value)} />
        <Button
          variant="outline"
          disabled={!name.trim()}
          onClick={() => {
            onAdd(name.trim())
            setName("")
          }}
        >
          <Plus data-icon="inline-start" aria-hidden />
          Aggiungi
        </Button>
      </div>
    </FormField>
  )
}

/**
 * Approva: for each target, the groups or channels it goes to. Before approving, `checkPromotionGroups` shows each
 * 15-day conflict at the desired date; then the dialog offers "Chiedi modifiche", with the first free date, instead.
 * While credits are on (`credits`), each "other" target needs a price, and the dialog shows the final cost from the
 * confirmed groups against the association's balance: the backend refuses an approval the balance doesn't cover.
 */
export function ApproveDialog({
  promotion: p,
  credits,
  onClose,
  onApprove,
  onRequestChanges,
}: {
  promotion: Promotion
  /**
   * The rules and the association's account while credits are on, null when off; the account is null when it could not
   * be read, and then only the backend checks the balance.
   */
  credits: { rules: CreditRules; account: CreditAccount | null } | null
  onClose: () => void
  onApprove: (groups: PromotionGroupChoice[], otherPrices: { targetIndex: number; amount: number }[]) => Promise<void>
  /** Opens "Chiedi modifiche" with this reason. */
  onRequestChanges: (reason: string) => void
}) {
  const catalogue = useCourseCatalogue()
  const check = useServerFn(checkPromotionGroups)
  const course = (code: number) => courseName(catalogue, code)
  const [groups, setGroups] = useState<PromotionGroupChoice[]>(() =>
    p.content.targets.flatMap((target, targetIndex) => {
      const title = suggestedTitle(target, course)
      return title ? [{ targetIndex, telegramId: null, title }] : []
    })
  )
  const [conflicts, setConflicts] = useState<PromotionConflict[] | null>(null)
  const [prices, setPrices] = useState<Record<number, string>>({})
  const exams = useExamCourses(p.content.targets, !!credits)
  const otherPrices = p.content.targets.flatMap((target, targetIndex) => {
    const amount = target.kind === "other" ? parseCredits(prices[targetIndex] ?? "") : null
    return amount !== null && amount >= 0 && amount <= CREDIT_MAX ? [{ targetIndex, amount }] : []
  })
  const unpriced =
    !!credits &&
    p.content.targets.some(
      (target, index) => target.kind === "other" && !otherPrices.some((price) => price.targetIndex === index)
    )
  const courses = credits?.account?.courses ?? p.associationCourses
  const final = credits
    ? promotionCost(p.content.targets, {
        rules: credits.rules,
        courses,
        catalogue: catalogue?.courses,
        examCourses: exams.examCourses,
        bonusBalance: credits.account?.balance.bonus ?? 0,
        groupCount: (index) => groups.filter((group) => group.targetIndex === index).length,
        otherPrices: new Map(otherPrices.map((price) => [price.targetIndex, price.amount])),
      })
    : null
  const needs = final && bucketTotals(final.breakdown)
  const account = credits?.account ?? null
  const provisional = !!credits && costProvisional(p.content.targets, courses, exams.examKnown)
  const short =
    !provisional &&
    !!account &&
    !!needs &&
    (needs.general > account.balance.general || needs.bonus > account.balance.bonus)
  // The first date free in every chosen group together, for "Chiedi modifiche"; null when it couldn't be found.
  const [free, setFree] = useState<string | null>(null)
  const change = (next: PromotionGroupChoice[]) => {
    setGroups(next)
    setConflicts(null)
    setFree(null)
  }
  const add = (choice: PromotionGroupChoice) => {
    if (
      groups.some(
        (group) =>
          group.targetIndex === choice.targetIndex &&
          (choice.telegramId === null ? group.title === choice.title : group.telegramId === choice.telegramId)
      )
    )
      return
    change([...groups, choice])
  }
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Approva la promozione"
      description={`Conferma i gruppi e i canali di ogni destinatario. La data desiderata è ${formatMoment(p.content.desiredAt)}: prima di approvare controlliamo che nessun gruppo abbia un’altra promozione a meno di 15 giorni.`}
      noun="approvazione"
      locale="it"
      size="lg"
      dirty={!!groups.length}
      submitLabel={conflicts?.length ? "Approva" : "Controlla e approva"}
      canSubmit={groupsComplete(p.content.targets, groups) && !conflicts?.length && !unpriced && !short}
      submitOnEnter={false}
      notice={conflicts?.length ? <Conflicts conflicts={conflicts} /> : undefined}
      footerStart={
        conflicts?.length ? (
          <Button
            variant="outline"
            disabled={submitting}
            onClick={() =>
              onRequestChanges(
                `Nei gruppi scelti c’è già una promozione a meno di 15 giorni dalla data desiderata. ${free ? `La prima data libera in tutti i gruppi è ${formatMoment(free)}: spostate` : "Spostate"} la data desiderata e inviate di nuovo la richiesta.`
              )
            }
          >
            Chiedi modifiche
          </Button>
        ) : undefined
      }
      onSubmit={() =>
        submission(async () => {
          const found = await check({ data: { promotionId: p.id, groups, at: p.content.desiredAt } })
          if (found.conflicts.length) {
            let joint: string | null = null
            try {
              joint = await jointFreeAt(
                found.conflicts,
                async (at) => (await check({ data: { promotionId: p.id, groups, at } })).conflicts
              )
            } catch (error) {
              // Only the suggestion is lost: the conflicts are shown all the same.
              console.error(error)
            }
            setFree(joint)
            setConflicts(found.conflicts)
            return
          }
          await onApprove(groups, credits ? otherPrices : [])
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <ol className="space-y-4">
          {p.content.targets.map((target, targetIndex) => {
            const chosen = groups.filter((group) => group.targetIndex === targetIndex)
            const group = namesGroups(target.kind)
            return (
              // Targets are positions in the request: they never move while it is reviewed.
              // oxlint-disable-next-line react/no-array-index-key
              <li key={targetIndex} className="space-y-3 rounded-lg border border-(--pn-line) p-3">
                <div>
                  <p className="text-sm font-medium">{describeTarget(target, catalogue)}</p>
                  <p className="text-xs text-(--pn-fg-muted)">
                    {group
                      ? "Scegli almeno un gruppo Telegram: vale la regola dei 15 giorni."
                      : "Un canale: cercalo tra i gruppi o scrivine il nome. La regola dei 15 giorni non vale."}
                  </p>
                </div>
                {chosen.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label="Destinazioni confermate">
                    {chosen.map((choice) => (
                      <li
                        key={`${choice.telegramId ?? ""}:${choice.title}`}
                        className="flex items-center gap-1 rounded-full border border-(--pn-line) py-0.5 pr-0.5 pl-2.5 text-[13px]"
                      >
                        <span className="wrap-anywhere">{choice.title}</span>
                        <button
                          type="button"
                          aria-label={`Togli ${choice.title}`}
                          className="grid size-6 place-items-center rounded-full text-(--pn-fg-muted) hover:bg-(--pn-hover)"
                          onClick={() => change(groups.filter((other) => other !== choice))}
                        >
                          <X aria-hidden className="size-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <GroupSearch
                  label="Cerca gruppo"
                  onPick={({ telegramId, title }) => add({ targetIndex, telegramId, title })}
                />
                {!group && <ChannelName onAdd={(title) => add({ targetIndex, telegramId: null, title })} />}
                {credits && target.kind === "other" && (
                  <TextField
                    label="Costo in crediti"
                    value={prices[targetIndex] ?? ""}
                    onChange={(value) => setPrices({ ...prices, [targetIndex]: value })}
                    maxLength={10}
                    hint="Obbligatorio con i crediti attivi: ad esempio 1 o 0,5. Zero se non costa nulla."
                    error={
                      prices[targetIndex]?.trim() && !otherPrices.some((price) => price.targetIndex === targetIndex)
                        ? "Scrivi un numero di crediti, ad esempio 1 o 0,5."
                        : undefined
                    }
                  />
                )}
              </li>
            )
          })}
        </ol>
        {credits && final && needs && (
          <div className="space-y-2">
            <PromotionCostPanel
              cost={{ ...final, final: null }}
              targets={p.content.targets}
              percent={credits.rules.ownCourseMultiplierPercent}
              title={`${provisional ? "Costo provvisorio" : "Costo finale"}: ${creditsText(final.estimate)}${unpriced ? " più «Altro», da indicare" : ""}`}
            />
            <p className="text-sm text-(--pn-fg-muted)">
              {account ? (
                <>
                  Dai gruppi confermati. Saldo di {p.associationName}:{" "}
                  {sensitive`${creditsText(account.balance.general)} disponibili e ${formatCredits(account.balance.bonus)} bonus.`}
                </>
              ) : (
                "Dai gruppi confermati. Non è stato possibile leggere il saldo dell’associazione: lo controlla il backend all’approvazione."
              )}
            </p>
            {provisional && (
              <p className="text-sm text-(--pn-fg-muted)">
                Non sappiamo ancora se un esame è di un corso dell’associazione, quindi è contato a prezzo pieno: il
                costo può essere più basso. Lo controlla il backend all’approvazione.
              </p>
            )}
            {short && (
              <InlineAlert tone="danger">
                L’associazione non ha abbastanza crediti per questa promozione: il backend rifiuterebbe l’approvazione.
                Togli qualche gruppo, chiedi modifiche o rifiuta la richiesta.
              </InlineAlert>
            )}
          </div>
        )}
      </fieldset>
    </FormDialog>
  )
}

/** Programma: date and time, checked again against the 15-day rule before sending. */
export function ScheduleDialog({
  promotion: p,
  onClose,
  onSchedule,
}: {
  promotion: Promotion
  onClose: () => void
  onSchedule: (at: string) => Promise<void>
}) {
  const check = useServerFn(checkPromotionGroups)
  const start = p.scheduledAt ?? (Date.parse(p.content.desiredAt) > Date.now() ? p.content.desiredAt : null)
  const [moment, setMoment] = useState(() => romeParts(start))
  const [conflicts, setConflicts] = useState<PromotionConflict[] | null>(null)
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={p.status === "scheduled" ? "Cambia la programmazione" : "Programma la promozione"}
      description={[
        `Data desiderata: ${formatMoment(p.content.desiredAt)}.`,
        p.content.deadlineAt ? `Scadenza: ${formatMoment(p.content.deadlineAt)}.` : "",
        "Ora italiana. Prima di salvare controlliamo di nuovo la regola dei 15 giorni.",
      ]
        .filter(Boolean)
        .join(" ")}
      noun="programmazione"
      locale="it"
      dirty={JSON.stringify(moment) !== JSON.stringify(romeParts(start))}
      submitLabel="Programma"
      canSubmit={!!moment.day && !!moment.time}
      notice={conflicts?.length ? <Conflicts conflicts={conflicts} /> : undefined}
      onSubmit={() =>
        submission(async () => {
          const invalid = momentError("pubblicazione", moment)
          if (invalid) throw new Error(invalid)
          const at = romeMoment(moment.day, moment.time)
          if (!at) throw new Error("Scegli giorno e ora.")
          if (Date.parse(at) < Date.now()) throw new Error("Scegli una data e un’ora future.")
          if (p.content.deadlineAt && at > p.content.deadlineAt)
            throw new Error("Programma la promozione entro la scadenza indicata.")
          const found = await check({ data: { promotionId: p.id, groups: p.resolution?.groups ?? [], at } })
          setConflicts(found.conflicts)
          if (found.conflicts.length) return
          await onSchedule(at)
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <MomentFields
          label="Giorno"
          timeLabel="Ora (Italia)"
          value={moment}
          onChange={(next) => {
            setMoment(next)
            setConflicts(null)
          }}
        />
      </fieldset>
    </FormDialog>
  )
}

/** Segna come pubblicata: when it was posted (default now) and, for each confirmed group, the message's link. */
export function PublishedDialog({
  promotion: p,
  onClose,
  onPublished,
}: {
  promotion: Promotion
  onClose: () => void
  onPublished: (at: string, links: { resolutionIndex: number; url: string | null }[]) => Promise<void>
}) {
  const groups = p.resolution?.groups ?? []
  const [moment, setMoment] = useState(() => romeParts(new Date().toISOString()))
  const [links, setLinks] = useState(() => groups.map(() => ""))
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Segna come pubblicata"
      description="Pubblica tu il messaggio nei gruppi confermati, poi registra quando e, se c’è, il link a ogni messaggio. I referenti lo vedono nella richiesta."
      noun="pubblicazione"
      locale="it"
      size="lg"
      dirty={links.some(Boolean)}
      submitLabel="Segna come pubblicata"
      canSubmit={!!moment.day && !!moment.time}
      onSubmit={() =>
        submission(async () => {
          const invalid = momentError("pubblicazione", moment)
          if (invalid) throw new Error(invalid)
          const at = romeMoment(moment.day, moment.time)
          if (!at) throw new Error("Scegli giorno e ora.")
          if (Date.parse(at) > Date.now() + 60_000)
            throw new Error("La data di pubblicazione non può essere nel futuro.")
          const parsed = links.map((link, resolutionIndex) => {
            const url = link.trim()
            if (url && !httpUrl.safeParse(url).success)
              throw new Error(`Il link per ${groups[resolutionIndex]?.title ?? "il gruppo"} non è un indirizzo valido.`)
            return { resolutionIndex, url: url || null }
          })
          await onPublished(at, parsed)
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <MomentFields label="Pubblicata il" timeLabel="Ora (Italia)" value={moment} onChange={setMoment} />
        {groups.map((group, index) => (
          <TextField
            // The confirmed groups are positions in the resolution: the links answer them in order.
            // oxlint-disable-next-line react/no-array-index-key
            key={index}
            label={`Link al messaggio in ${group.title} (facoltativo)`}
            type="url"
            value={links[index] ?? ""}
            onChange={(value) => setLinks(links.map((link, at) => (at === index ? value : link)))}
            maxLength={2048}
            hint="Ad esempio https://t.me/… Lascialo vuoto se il gruppo non ha un link pubblico."
          />
        ))}
      </fieldset>
    </FormDialog>
  )
}
