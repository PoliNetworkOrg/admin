import { useServerFn } from "@tanstack/react-start"
import { Plus } from "lucide-react"
import { useEffect, useId, useState } from "react"

import { FormDialog, FormField, InlineAlert, RadioCard, RadioCardGroup, sensitive } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { getCreditAccount, getCreditRules } from "./credit.functions"
import { useCourseCatalogue } from "./portal-course-fields"
import { courseName } from "./portal-courses"
import {
  bucketTotals,
  costProvisional,
  creditsText,
  formatCredits,
  isSamePrice,
  parseCredits,
  promotionCost,
} from "./portal-credits"
import { PromotionCostPanel, useExamCourses } from "./portal-credits-ui"
import { formatMoment, romeMoment, romeParts } from "./portal-dates"
import { MomentFields, momentError } from "./portal-moment-fields"
import { listNames, MessageLink, startedReason } from "./portal-promotion-delivery"
import { ChosenGroups, GroupSearch, type SearchedGroup, UnlinkedNote } from "./portal-promotion-groups"
import {
  allConflicts,
  type AnyConflict,
  approvedAt,
  chosenGroups,
  confirmedGroup,
  confirmGroup,
  conflictText,
  cutText,
  describeTarget,
  earliestDesiredAt,
  groupKey,
  groupsComplete,
  jointFreeAt,
  namesGroups,
  postedByBot,
  splitByBot,
} from "./portal-promotions"
import { TextField, useSubmission } from "./portal-ui"
import {
  MAX_CONFIRMED_GROUPS,
  type CreditAccount,
  type CreditRules,
  httpUrl,
  type Promotion,
  type PromotionDeliveryMode,
  type PromotionGroupChoice,
  type PromotionTarget,
  CREDIT_MAX,
} from "./portal.contract"
import { checkPromotionGroups, searchPromotionGroups } from "./promotion-review.functions"
import { searchPromotionTargetGroups } from "./promotion.functions"

/**
 * A channel's name the reviewer can start from: PoliAssociazioni, the course's broadcast channel. None for "other":
 * it may be a Telegram group, and a name confirmed for it would skip the 15-day rule.
 */
function suggestedTitle(target: PromotionTarget, course: (code: number) => string) {
  switch (target.kind) {
    case "poliassociazioni":
      return "PoliAssociazioni"
    case "courseBroadcast":
      return `Canale di ${course(target.courseCode)}`
    default:
      return null
  }
}

/** One confirmed destination: its group, or its name for a channel. */
const choiceKey = (choice: Pick<PromotionGroupChoice, "telegramId" | "whatsappId" | "title">) => {
  const group = confirmedGroup(choice)
  return group ? groupKey(group) : `title:${choice.title}`
}

/** The conflicts the 15-day rule finds, each in a sentence. */
function Conflicts({ conflicts }: { conflicts: AnyConflict[] }) {
  return (
    <InlineAlert tone="warning">
      <span className="block font-medium">
        {conflicts.length === 1 ? "Un gruppo ha" : "Alcuni gruppi hanno"} già una promozione a meno di 15 giorni:
      </span>
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {conflicts.map((conflict) => (
          <li key={`${choiceKey({ telegramId: null, ...conflict })}:${conflict.promotionId}`}>
            {conflictText(conflict, formatMoment)}
          </li>
        ))}
      </ul>
    </InlineAlert>
  )
}

/**
 * Both platforms' groups for a reviewer: Telegram's also by tag and with those kept out of the public list, which the
 * representatives' search leaves out, then WhatsApp's.
 */
function useReviewerGroupSearch(associationId: string) {
  const telegram = useServerFn(searchPromotionGroups)
  const directory = useServerFn(searchPromotionTargetGroups)
  return async (query: string): Promise<SearchedGroup[]> => {
    const [bot, all] = await Promise.all([telegram({ data: { query } }), directory({ data: { associationId, query } })])
    return [
      ...bot.map(({ telegramId, ...group }) => ({ platform: "tg" as const, id: telegramId, ...group })),
      ...all.filter((group) => group.platform === "wa"),
    ]
  }
}

/** A channel the bot may not know, or an "other" that is no Telegram group, by its name. */
function ChannelName({
  label,
  initial = "",
  onAdd,
}: {
  label: string
  /** Written in the field to start from: it counts only once added. */
  initial?: string
  onAdd: (title: string) => void
}) {
  const id = useId()
  const [name, setName] = useState(initial)
  const add = () => {
    if (!name.trim()) return
    onAdd(name.trim())
    setName("")
  }
  return (
    <FormField htmlFor={id} label={label}>
      <div className="flex gap-2">
        <Input
          id={id}
          value={name}
          maxLength={200}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return
            e.preventDefault()
            add()
          }}
        />
        <Button variant="outline" disabled={!name.trim()} onClick={add}>
          <Plus data-icon="inline-start" aria-hidden />
          Aggiungi
        </Button>
      </div>
    </FormField>
  )
}

/** The rules and an association's account while credits are on, null when off; the account null when unreadable. */
type Credits = { rules: CreditRules; account: CreditAccount | null } | null

/**
 * Approva: for each target, the groups or channels it goes to, starting from those the association chose, which the
 * reviewer may remove or replace. Before approving, `checkPromotionGroups` shows each
 * 15-day conflict at the desired date; then the dialog offers "Chiedi modifiche", with the first free date, instead.
 * While credits are on (`credits`), each "other" target needs a price, and the dialog shows the final cost from the
 * confirmed groups against the association's balance: the backend refuses an approval the balance doesn't cover. The
 * page may have been open for a while, and the backend charges with the rules and the balance of that moment: both are
 * read again when the dialog opens and right before approving, which stops to show a cost that changed.
 */
export function ApproveDialog({
  promotion: p,
  credits: loadedCredits,
  onClose,
  onApprove,
  onRequestChanges,
  exams: examNames = new Map(),
}: {
  promotion: Promotion
  /** As the page loaded them; without the account only the backend checks the balance. */
  credits: Credits
  /** The names of the exam codes the targets use. */
  exams?: ReadonlyMap<string, string>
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
      const asked = chosenGroups(target).map((group) => confirmGroup(targetIndex, group))
      const title = suggestedTitle(target, course)
      return asked.length ? asked : title ? [{ targetIndex, telegramId: null, title }] : []
    })
  )
  const [conflicts, setConflicts] = useState<AnyConflict[] | null>(null)
  const [prices, setPrices] = useState<Record<number, string>>({})
  const [credits, setCredits] = useState(loadedCredits)
  const [costChanged, setCostChanged] = useState(false)
  const loadRules = useServerFn(getCreditRules)
  const loadAccount = useServerFn(getCreditAccount)
  /** The credits as they are now; those already shown when they can't be read. */
  const readCredits = async (shown: Credits): Promise<Credits> => {
    try {
      const rules = await loadRules()
      if (!rules.enabled) return null
      return { rules, account: await loadAccount({ data: { associationId: p.associationId } }) }
    } catch (error) {
      console.error(error)
      return shown
    }
  }
  useEffect(() => {
    let current = true
    void readCredits(loadedCredits).then((now) => {
      if (current) setCredits(now)
    })
    return () => {
      current = false
    }
    // Once, when the dialog opens.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const examLookup = useExamCourses(p.content.targets, !!credits)
  const otherPrices = p.content.targets.flatMap((target, targetIndex) => {
    const amount = target.kind === "other" ? parseCredits(prices[targetIndex] ?? "") : null
    return amount !== null && amount >= 0 && amount <= CREDIT_MAX ? [{ targetIndex, amount }] : []
  })
  const unpricedOther = p.content.targets.some(
    (target, index) => target.kind === "other" && !otherPrices.some((price) => price.targetIndex === index)
  )
  /** The cost of the confirmed groups under `credits`, and whether the balance falls short of it. */
  const priceWith = ({ rules, account }: NonNullable<Credits>) => {
    const input = {
      rules,
      courses: account?.courses ?? p.associationCourses,
      catalogue: catalogue?.courses,
      examCourses: examLookup.examCourses,
      bonusBalance: account?.balance.bonus ?? 0,
      groupCount: (index: number) => groups.filter((group) => group.targetIndex === index).length,
      otherPrices: new Map(otherPrices.map((price) => [price.targetIndex, price.amount])),
    }
    const final = promotionCost(p.content.targets, input)
    const needs = bucketTotals(final.breakdown)
    const provisional = costProvisional(p.content.targets, input, examLookup.examKnown)
    const short =
      !provisional && !!account && (needs.general > account.balance.general || needs.bonus > account.balance.bonus)
    return { final, needs, provisional, short }
  }
  const price = credits && priceWith(credits)
  const unpriced = !!credits && unpricedOther
  const account = credits?.account ?? null
  // The first date free in every chosen group together, for "Chiedi modifiche"; null when it couldn't be found.
  const [free, setFree] = useState<string | null>(null)
  const change = (next: PromotionGroupChoice[]) => {
    setGroups(next)
    setConflicts(null)
    setFree(null)
    setCostChanged(false)
  }
  const same = (a: PromotionGroupChoice) => (b: PromotionGroupChoice) =>
    a.targetIndex === b.targetIndex && choiceKey(a) === choiceKey(b)
  const add = (choice: PromotionGroupChoice) => {
    if (!groups.some(same(choice))) change([...groups, choice])
  }
  const toggle = (choice: PromotionGroupChoice) =>
    change(groups.some(same(choice)) ? groups.filter((group) => !same(choice)(group)) : [...groups, choice])
  const searchGroups = useReviewerGroupSearch(p.associationId)
  const unlinked = new Set(p.unlinkedGroups.map((group) => `${group.targetIndex}:${groupKey(group)}`))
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
      canSubmit={groupsComplete(p.content.targets, groups) && !conflicts?.length && !unpriced && !price?.short}
      submitOnEnter={false}
      notice={conflicts?.length ? <Conflicts conflicts={conflicts} /> : undefined}
      footerStart={
        conflicts?.length ? (
          <Button
            variant="outline"
            disabled={submitting}
            onClick={() =>
              onRequestChanges(
                `Nei gruppi scelti c’è già una promozione a meno di 15 giorni dalla data desiderata. ${
                  free
                    ? p.content.deadlineAt && Date.parse(free) > Date.parse(p.content.deadlineAt)
                      ? `La prima data libera in tutti i gruppi è ${formatMoment(free)}, dopo la scadenza (${formatMoment(p.content.deadlineAt)}): spostate la data desiderata e la scadenza`
                      : `La prima data libera in tutti i gruppi è ${formatMoment(free)}: spostate la data desiderata`
                    : "Spostate la data desiderata"
                } e inviate di nuovo la richiesta.`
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
          const taken = allConflicts(found)
          if (taken.length) {
            let joint: string | null = null
            try {
              joint = await jointFreeAt(
                taken,
                async (at) => allConflicts(await check({ data: { promotionId: p.id, groups, at } })),
                10,
                // Whoever follows the date must be able to send it: three days' notice, with room for the answer.
                earliestDesiredAt()
              )
            } catch (error) {
              // Only the suggestion is lost: the conflicts are shown all the same.
              console.error(error)
            }
            setFree(joint)
            setConflicts(taken)
            return
          }
          const now = await readCredits(credits)
          const fresh = now && priceWith(now)
          setCredits(now)
          // What the reviewer hasn't seen yet is shown first: another cost, a balance too low, credits turned on or off.
          if (!isSamePrice(price, fresh) || fresh?.short || (now && unpricedOther)) {
            setCostChanged(true)
            return
          }
          await onApprove(groups, now ? otherPrices : [])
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
                  <p className="text-sm font-medium">{describeTarget(target, catalogue, examNames)}</p>
                  <p className="text-xs text-(--pn-fg-muted)">
                    {group
                      ? chosenGroups(target).length
                        ? "I gruppi scelti dall’associazione: puoi toglierli o cambiarli. Vale la regola dei 15 giorni."
                        : "Scegli almeno un gruppo: vale la regola dei 15 giorni."
                      : target.kind === "other"
                        ? "Se è un gruppo cercalo e sceglilo: vale la regola dei 15 giorni. Altrimenti controlla il nome e premi “Aggiungi”."
                        : "Un canale: cercalo tra i gruppi o scrivine il nome. La regola dei 15 giorni non vale."}
                  </p>
                </div>
                <ChosenGroups
                  label="Destinazioni confermate"
                  items={chosen}
                  refOf={confirmedGroup}
                  note={(choice) => unlinked.has(`${targetIndex}:${choiceKey(choice)}`) && <UnlinkedNote />}
                  onRemove={(choice) => change(groups.filter((other) => other !== choice))}
                />
                <GroupSearch
                  label="Cerca gruppo"
                  placeholder="Nome o tag del gruppo"
                  search={searchGroups}
                  chosen={new Set(chosen.map(choiceKey))}
                  full={groups.length >= MAX_CONFIRMED_GROUPS}
                  onToggle={(found) => toggle(confirmGroup(targetIndex, found))}
                />
                {!group && (
                  <ChannelName
                    label={target.kind === "other" ? "Oppure scrivi il nome" : "Oppure scrivi il nome del canale"}
                    initial={target.kind === "other" ? cutText(target.description, 200).text : undefined}
                    onAdd={(title) => add({ targetIndex, telegramId: null, title })}
                  />
                )}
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
        {costChanged && (
          <InlineAlert tone="warning">
            {credits
              ? "Nel frattempo sono cambiati le regole dei crediti o il saldo dell’associazione, e con loro il costo: ricontrollalo qui sotto prima di approvare."
              : "Nel frattempo i crediti sono stati disattivati: l’approvazione non ne addebita. Premi di nuovo per approvare."}
          </InlineAlert>
        )}
        {credits && price && (
          <div className="space-y-2">
            <PromotionCostPanel
              cost={{ ...price.final, final: null }}
              targets={p.content.targets}
              confirmed={groups}
              exams={examNames}
              percent={credits.rules.ownCourseMultiplierPercent}
              title={`${price.provisional ? "Costo provvisorio" : "Costo finale"}: ${creditsText(price.final.estimate)}${unpriced ? " più «Altro», da indicare" : ""}`}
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
            {price.provisional && (
              <p className="text-sm text-(--pn-fg-muted)">
                Non sappiamo ancora se un corso o un esame è tra quelli dell’associazione, quindi è contato a prezzo
                pieno: il costo può essere più basso. Lo controlla il backend all’approvazione.
              </p>
            )}
            {price.short && (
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

/**
 * Programma: date and time, checked again against the 15-day rule before sending, and who posts it where the bot can
 * (`canUseBot`: its switch is on and a Telegram group is confirmed).
 */
export function ScheduleDialog({
  promotion: p,
  onClose,
  onSchedule,
}: {
  promotion: Promotion
  onClose: () => void
  onSchedule: (at: string, delivery: PromotionDeliveryMode) => Promise<void>
}) {
  const check = useServerFn(checkPromotionGroups)
  const start = p.scheduledAt ?? (Date.parse(p.content.desiredAt) > Date.now() ? p.content.desiredAt : null)
  const [moment, setMoment] = useState(() => romeParts(start))
  const planned: PromotionDeliveryMode = p.canUseBot ? p.delivery : "manual"
  const [delivery, setDelivery] = useState(planned)
  const destinations = splitByBot(p)
  const [conflicts, setConflicts] = useState<AnyConflict[] | null>(null)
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
      dirty={delivery !== planned || JSON.stringify(moment) !== JSON.stringify(romeParts(start))}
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
          if (p.content.deadlineAt && Date.parse(at) > Date.parse(p.content.deadlineAt))
            throw new Error("Programma la promozione entro la scadenza indicata.")
          if (delivery === "bot" && p.content.deadlineAt && Date.parse(at) === Date.parse(p.content.deadlineAt))
            throw new Error("Alla scadenza il bot si ferma: scegli un orario precedente.")
          const found = await check({ data: { promotionId: p.id, groups: p.resolution?.groups ?? [], at } })
          const taken = allConflicts(found)
          setConflicts(taken)
          if (taken.length) return
          await onSchedule(at, delivery)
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
        {p.canUseBot && (
          <RadioCardGroup label="Pubblicazione" value={delivery} onValueChange={setDelivery} disabled={submitting}>
            <RadioCard
              value="manual"
              label="A mano"
              description="Pubblichi tu il messaggio in tutti i gruppi e canali, poi lo segni come pubblicato."
            />
            <RadioCard
              value="bot"
              label="Con il bot"
              description={
                <>
                  All’orario scelto il bot pubblica in {listNames(destinations.bot)}. Se non ci riesce entro un’ora
                  {p.content.deadlineAt ? ", o entro la scadenza," : ""} si ferma e te lo segnala qui.
                  {destinations.byHand.length > 0 && (
                    <span className="mt-1 block">Restano da pubblicare a mano: {listNames(destinations.byHand)}.</span>
                  )}
                </>
              }
            />
          </RadioCardGroup>
        )}
        {!p.canUseBot && p.delivery === "bot" && (
          <InlineAlert tone="warning">
            Ora il bot non può pubblicare questa promozione: se la riprogrammi, va pubblicata a mano.
          </InlineAlert>
        )}
      </fieldset>
    </FormDialog>
  )
}

/** One distinct destination of a publication: where the bot has a row, its state decides what is asked. */
type Destination = {
  key: string
  title: string
  whatsapp: boolean
  indexes: number[]
  /** `posted` by the bot, `missed` where it did not post (or was still to), `byHand` everywhere else. */
  kind: "posted" | "missed" | "byHand"
  /** Still in the bot's hands: marking the promotion published stops it. */
  waiting: boolean
  link: string | null
}
function publishedDestinations(p: Promotion): Destination[] {
  const found = new Map<string, Destination>()
  for (const [index, group] of (p.resolution?.groups ?? []).entries()) {
    const row = postedByBot(p.content.targets, group)
      ? p.deliveries.find((d) => d.telegramId === group.telegramId)
      : undefined
    const kind = !row ? "byHand" : row.state === "sent" ? "posted" : "missed"
    const key = `${kind}:${choiceKey(group)}`
    const known = found.get(key)
    if (known) known.indexes.push(index)
    else
      found.set(key, {
        key,
        title: group.title,
        whatsapp: group.whatsappId !== undefined,
        indexes: [index],
        kind,
        waiting: row?.state === "pending",
        link: row?.link ?? null,
      })
  }
  return [...found.values()]
}

/**
 * Segna come pubblicata: when it was posted (default now) and, for each confirmed group, the message's link (one per
 * distinct group, though the same group may serve two targets). What the bot posted is there already; where it did not,
 * the reviewer says whether they posted it by hand or nobody did, which leaves the group free. It records
 * what has already happened, so a time less than 15 days from another promotion is only pointed out.
 */
export function PublishedDialog({
  promotion: p,
  onClose,
  onPublished,
}: {
  promotion: Promotion
  onClose: () => void
  onPublished: (
    at: string,
    links: { resolutionIndex: number; url: string | null }[],
    notPosted: number[]
  ) => Promise<void>
}) {
  const groups = p.resolution?.groups ?? []
  const destinations = publishedDestinations(p)
  const of = (kind: Destination["kind"]) => destinations.filter((d) => d.kind === kind)
  const posted = of("posted")
  const missed = of("missed")
  const approved = approvedAt(p)
  // With nothing by hand, it went out when the bot last posted.
  const [moment, setMoment] = useState(() => {
    const sent = of("byHand").length ? [] : p.deliveries.flatMap((d) => (d.state === "sent" ? [d.updatedAt] : []))
    return romeParts(sent.sort().at(-1) ?? new Date().toISOString())
  })
  const [links, setLinks] = useState<Record<string, string>>({})
  const [answers, setAnswers] = useState<Record<string, "byHand" | "no">>({})
  const left = missed.filter((d) => answers[d.key] === "no")
  const nowhere = left.length === destinations.length
  const check = useServerFn(checkPromotionGroups)
  // Null until the time chosen has been checked.
  const [conflicts, setConflicts] = useState<AnyConflict[] | null>(null)
  const [submitting, submission] = useSubmission()
  const linkField = (d: Destination) => (
    <TextField
      key={d.key}
      label={`Link al messaggio in ${d.title} (facoltativo)`}
      type="url"
      value={links[d.key] ?? ""}
      onChange={(value) => setLinks({ ...links, [d.key]: value })}
      maxLength={2048}
      hint={`${d.whatsapp ? "" : "Ad esempio https://t.me/… "}Lascialo vuoto se il gruppo non ha un link pubblico.`}
    />
  )
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Segna come pubblicata"
      description={`${
        posted.length || missed.length
          ? "Pubblica tu il messaggio dove il bot non arriva"
          : "Pubblica tu il messaggio nei gruppi confermati"
      }, poi registra quando e, se c’è, il link a ogni messaggio. I referenti lo vedono nella richiesta.${approved ? ` Non può essere prima dell’approvazione (${formatMoment(approved)}).` : ""}`}
      noun="pubblicazione"
      locale="it"
      size="lg"
      dirty={Object.values(links).some(Boolean) || Object.keys(answers).length > 0}
      submitLabel={conflicts?.length ? "Segna comunque come pubblicata" : "Segna come pubblicata"}
      canSubmit={!!moment.day && !!moment.time && missed.every((d) => answers[d.key]) && !nowhere}
      notice={
        conflicts?.length ? (
          <>
            <Conflicts conflicts={conflicts} />
            <p className="mt-2 text-sm text-(--pn-fg-muted)">
              Controlla che giorno e ora siano giusti. Se il messaggio è uscito davvero allora, puoi registrarlo lo
              stesso.
            </p>
          </>
        ) : undefined
      }
      // A link left out can't be added later: only the button sends.
      submitOnEnter={false}
      onSubmit={() =>
        submission(async () => {
          const invalid = momentError("pubblicazione", moment)
          if (invalid) throw new Error(invalid)
          const at = romeMoment(moment.day, moment.time)
          if (!at) throw new Error("Scegli giorno e ora.")
          if (Date.parse(at) > Date.now() + 60_000)
            throw new Error("La data di pubblicazione non può essere nel futuro.")
          // The time chosen has no seconds: right after an approval, now is a moment before it.
          if (approved && Date.parse(at) < Date.parse(approved) - 60_000)
            throw new Error("La pubblicazione non può essere prima dell’approvazione.")
          // The bot's own links are the backend's already: only what was posted by hand is sent.
          const parsed = destinations
            .filter((d) => d.kind !== "posted" && !left.includes(d))
            .flatMap(({ key, title, indexes }) => {
              const url = (links[key] ?? "").trim()
              if (url && !httpUrl.safeParse(url).success)
                throw new Error(`Il link per ${title} non è un indirizzo valido.`)
              return indexes.map((resolutionIndex) => ({ resolutionIndex, url: url || null }))
            })
          const notPosted = left.flatMap((d) => d.indexes)
          if (!conflicts) {
            const found = await check({
              data: { promotionId: p.id, groups: groups.filter((_, index) => !notPosted.includes(index)), at },
            }).catch((error) => {
              // Only the warning is lost: what has been posted can be recorded all the same.
              console.error(error)
              return { conflicts: [], whatsappConflicts: [] }
            })
            const taken = allConflicts(found)
            setConflicts(taken)
            if (taken.length) return
          }
          await onPublished(at, parsed, notPosted)
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        {/* The past year too: a post from December is recorded in January. */}
        <MomentFields
          label="Pubblicata il"
          timeLabel="Ora (Italia)"
          value={moment}
          onChange={(next) => {
            setMoment(next)
            setConflicts(null)
          }}
          pastYears={1}
        />
        {posted.length > 0 && (
          <div className="space-y-1 text-sm">
            <p className="text-[13px] font-medium">Già pubblicato dal bot</p>
            <ul className="space-y-1 text-(--pn-fg-muted)">
              {posted.map((d) => (
                <li key={d.key} className="wrap-anywhere">
                  {d.title}
                  {d.link && (
                    <>
                      {" · "}
                      <MessageLink url={d.link} />
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {missed.map((d) => (
          <div key={d.key} className="space-y-3">
            <RadioCardGroup
              label={`${d.title}: il bot non ha ${d.waiting ? "ancora " : ""}pubblicato`}
              value={answers[d.key] ?? null}
              onValueChange={(answer) => {
                setAnswers({ ...answers, [d.key]: answer })
                // Another set of groups: the 15-day rule is checked again.
                setConflicts(null)
              }}
              disabled={submitting}
            >
              <RadioCard value="byHand" label="L’ho pubblicato a mano" />
              <RadioCard
                value="no"
                label="Non è stato pubblicato"
                description="Il gruppo resta fuori dalla pubblicazione e torna libero per altre promozioni."
              />
            </RadioCardGroup>
            {answers[d.key] === "byHand" && linkField(d)}
          </div>
        ))}
        {of("byHand").map(linkField)}
        {missed.some((d) => d.waiting) && (
          <InlineAlert tone="warning">
            Finché non la segni come pubblicata, il bot può ancora pubblicare nei gruppi in attesa: se ci pubblichi
            anche tu, il messaggio può uscire due volte.
            {!startedReason(p) && " Per pubblicare tu, prima riprogrammala «A mano»."}
          </InlineAlert>
        )}
        {nowhere && (
          <InlineAlert tone="warning">
            Se il messaggio non è uscito da nessuna parte la promozione non è pubblicata: fai riprovare il bot,
            riprogrammala o rifiutala.
          </InlineAlert>
        )}
      </fieldset>
    </FormDialog>
  )
}
