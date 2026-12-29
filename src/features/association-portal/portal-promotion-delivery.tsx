import { ExternalLink } from "lucide-react"
import { useState } from "react"

import { ConfirmDialog, FormDialog, inlineLink, InlineAlert, RadioCard, RadioCardGroup } from "@/components/primitives"
import { Button } from "@/components/ui/button"

import { formatMoment } from "./portal-dates"
import {
  DELIVERY_STATE_LABEL,
  DELIVERY_STATE_TONE,
  deliveryInDoubt,
  deliveryNote,
  deliveryStarted,
  splitByBot,
} from "./portal-promotions"
import { PortalBadge, TextField, useSubmission } from "./portal-ui"
import { httpUrl, type Promotion, type PromotionDelivery } from "./portal.contract"

const names = new Intl.ListFormat("it", { type: "conjunction" })
/** «A, B e C», for the destinations a sentence names. */
export const listNames = (titles: readonly string[]) => names.format(titles)

/** Whether the bot may still post it: the promotion's deadline ends every attempt. */
export const canRetry = (p: Promotion) =>
  p.status === "scheduled" && (!p.content.deadlineAt || Date.now() < Date.parse(p.content.deadlineAt))

/** "Riprova": the bot posts again in the groups where it did not, within minutes. */
function RetryButton({
  groups,
  label,
  onRetry,
}: {
  groups: readonly PromotionDelivery[]
  label: string
  onRetry: (telegramIds: number[]) => Promise<void>
}) {
  return (
    <ConfirmDialog
      title="Far riprovare il bot?"
      description={`Il bot pubblica il messaggio in ${listNames(groups.map((d) => d.title))} entro pochi minuti.`}
      confirmLabel="Riprova"
      cancelLabel="Annulla"
      tone="primary"
      onConfirm={() => onRetry(groups.map((d) => d.telegramId))}
      trigger={
        <Button variant="outline" size="sm">
          {label}
        </Button>
      }
    />
  )
}

/**
 * What happened in one Telegram group, for a reviewer: its state, the message once posted, why it isn't there and what
 * to do. A group in doubt offers only the check: trying again before could post the message twice.
 */
export function DeliveryState({
  promotion: p,
  delivery: d,
  actions,
  onRetry,
  onSettle,
}: {
  promotion: Promotion
  delivery: PromotionDelivery
  /** False where the same group is listed again, for another destination. */
  actions: boolean
  onRetry: (telegramIds: number[]) => Promise<void>
  onSettle: (delivery: PromotionDelivery) => void
}) {
  const note = deliveryNote(d)
  return (
    <>
      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
        <PortalBadge tone={DELIVERY_STATE_TONE[d.state]}>{DELIVERY_STATE_LABEL[d.state]}</PortalBadge>
        {d.link && <MessageLink url={d.link} />}
        {actions && d.state === "failed" && canRetry(p) && (
          <RetryButton groups={[d]} label="Riprova" onRetry={onRetry} />
        )}
        {actions && d.state === "unknown" && (
          <Button variant="outline" size="sm" onClick={() => onSettle(d)}>
            Verifica
          </Button>
        )}
      </span>
      {note && <span className="mt-1 block">{note}</span>}
    </>
  )
}

export function MessageLink({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className={inlineLink}>
      messaggio <ExternalLink className="inline size-3" aria-hidden />
    </a>
  )
}

/** Above the destinations of a promotion left to the bot: what it does, what waits, and what stays by hand. */
export function DeliverySummary({
  promotion: p,
  onRetry,
  onRefresh,
}: {
  promotion: Promotion
  onRetry: (telegramIds: number[]) => Promise<void>
  onRefresh: () => Promise<void>
}) {
  const [refreshing, setRefreshing] = useState(false)
  if (p.status !== "scheduled" || p.delivery !== "bot") return null
  const { byHand } = splitByBot(p)
  const failed = p.deliveries.filter((d) => d.state === "failed")
  const unknown = p.deliveries.some((d) => d.state === "unknown")
  const working = p.deliveries.some((d) => d.state === "pending" || d.state === "sending")
  const due = !!p.scheduledAt && Date.parse(p.scheduledAt) <= Date.now()
  const manual = byHand.length ? `Da pubblicare a mano: ${listNames(byHand)}.` : ""
  const bot = !working
    ? failed.length || unknown
      ? "Il bot non ha pubblicato in tutti i suoi gruppi: guarda qui sotto cosa manca."
      : "Il bot ha pubblicato in tutti i suoi gruppi."
    : due
      ? "L’orario è arrivato: il bot pubblica nei gruppi Telegram appena può."
      : `Il bot pubblica nei gruppi Telegram ${p.scheduledAt ? `il ${formatMoment(p.scheduledAt)}` : "all’orario previsto"}.`
  return (
    <InlineAlert tone={failed.length || unknown ? "warning" : "info"}>
      <p>{[bot, manual].filter(Boolean).join(" ")}</p>
      {deliveryInDoubt(p) && (
        <p>Potrai segnarla come pubblicata quando il bot avrà finito e non ci saranno gruppi da verificare.</p>
      )}
      {((working && due) || (failed.length > 1 && canRetry(p))) && (
        <div className="mt-2 flex flex-wrap gap-2">
          {working && due && (
            <Button
              variant="outline"
              size="sm"
              disabled={refreshing}
              onClick={async () => {
                setRefreshing(true)
                await onRefresh()
                setRefreshing(false)
              }}
            >
              {refreshing ? "Aggiorno…" : "Aggiorna"}
            </Button>
          )}
          {failed.length > 1 && canRetry(p) && (
            <RetryButton groups={failed} label="Riprova dove non è riuscito" onRetry={onRetry} />
          )}
        </div>
      )}
    </InlineAlert>
  )
}

/**
 * Why a scheduled promotion can't be rejected, withdrawn or rescheduled any more; null while it can. A representative
 * never learns of a group in doubt: until a message is out, they read only the rule.
 */
export function startedReason(p: Promotion) {
  if (p.status !== "scheduled" || p.delivery !== "bot") return null
  if (p.reviewer)
    return deliveryStarted(p)
      ? "Il bot ha già pubblicato in un gruppo, o potrebbe averlo fatto: la richiesta non si può più rifiutare, ritirare o riprogrammare. Si chiude segnandola come pubblicata."
      : null
  if (!p.canComment || p.canWithdraw) return null
  if (p.posts.some((post) => post.posted)) return "La pubblicazione è iniziata: la richiesta non si può più ritirare."
  const due = !!p.scheduledAt && Date.parse(p.scheduledAt) <= Date.now()
  return due ? "Quando la pubblicazione è iniziata la richiesta non si può più ritirare." : null
}

/** "Da verificare": the reviewer looked in the group and says whether the message is there. */
export function SettleDialog({
  promotion,
  delivery,
  onClose,
  onSettle,
}: {
  promotion: Promotion
  delivery: PromotionDelivery
  onClose: () => void
  onSettle: (posted: boolean, url: string | null) => Promise<void>
}) {
  const [answer, setAnswer] = useState<"posted" | "missing" | null>(null)
  const [url, setUrl] = useState("")
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Il messaggio è in ${delivery.title}?`}
      description="Il bot non ha confermato l’invio. Apri il gruppo su Telegram, cerca il messaggio e di’ cosa hai trovato."
      noun="verifica"
      locale="it"
      dirty={answer !== null || !!url}
      submitLabel="Conferma"
      canSubmit={answer !== null}
      onSubmit={() =>
        submission(async () => {
          const link = answer === "posted" ? url.trim() : ""
          if (link && !httpUrl.safeParse(link).success) throw new Error("Il link non è un indirizzo valido.")
          await onSettle(answer === "posted", link || null)
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <RadioCardGroup label="Cosa hai trovato" value={answer} onValueChange={setAnswer} disabled={submitting}>
          <RadioCard value="posted" label="È stato pubblicato" description="Il messaggio è nel gruppo." />
          <RadioCard
            value="missing"
            label="Non è stato pubblicato"
            description={
              canRetry(promotion) ? "Nel gruppo non c’è. Dopo potrai far riprovare il bot." : "Nel gruppo non c’è."
            }
          />
        </RadioCardGroup>
        {answer === "posted" && (
          <TextField
            label="Link al messaggio (facoltativo)"
            type="url"
            value={url}
            onChange={setUrl}
            maxLength={2048}
            hint="Su Telegram: tieni premuto il messaggio e scegli «Copia link»."
          />
        )}
      </fieldset>
    </FormDialog>
  )
}
