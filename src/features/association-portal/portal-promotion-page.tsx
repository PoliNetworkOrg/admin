import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CalendarDays, Megaphone, Plus } from "lucide-react"
import { useState } from "react"

import {
  buttonMotion,
  buttonTones,
  checkboxControl,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  IconButton,
  inlineLink,
  InlineAlert,
  PlatformGlyph,
  RecordHeader,
  SectionHeading,
  Sensitive,
  sensitive,
  DateField,
  FormDialog,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { cn } from "@/lib/utils"

import { useCourseCatalogue } from "./portal-course-fields"
import { affordability, refundable } from "./portal-credits"
import { PromotionCostPanel } from "./portal-credits-ui"
import { formatMoment } from "./portal-dates"
import { parseForm } from "./portal-form"
import { PortalMedia } from "./portal-media"
import {
  canRetry,
  DeliveryState,
  DeliverySummary,
  MessageLink,
  SettleDialog,
  startedReason,
} from "./portal-promotion-delivery"
import { EMPTY_PROMOTION, PromotionDialog } from "./portal-promotion-form"
import { GroupNotes, UnlinkedNote } from "./portal-promotion-groups"
import { ApproveDialog, PublishedDialog, ScheduleDialog } from "./portal-promotion-review"
import {
  chosenGroups,
  confirmedGroup,
  confirmGroup,
  deliveryInDoubt,
  describeTarget,
  earliestDesiredAt,
  groupKey,
  isOverdue,
  namesGroups,
  needsCheck,
  postedByBot,
  publishedLink,
  PROMOTION_QUEUE_STATUSES,
  PROMOTION_RULES_URL,
  sendWithFreshRevision,
  shownScheduledAt,
  PROMOTION_STATUS_LABEL,
  PROMOTION_STATUS_TONE,
  promotionTransitionLabel,
  sortQueue,
} from "./portal-promotions"
import { listStatusWidth, panelClass, PortalBadge, ReasonDialog, TextField, useSubmission } from "./portal-ui"
import {
  type CreditAccount,
  type CreditRules,
  type Promotion,
  type PromotionDelivery,
  promotionCommandSchema,
  type PromotionCommand,
  type PromotionStatus,
  isReviewerPromotionAction,
} from "./portal.contract"
import { reviewPortalPromotion } from "./promotion-review.functions"
import { changePortalPromotion, getPortalPromotion } from "./promotion.functions"

type Action = PromotionCommand extends infer T
  ? T extends PromotionCommand
    ? Omit<T, "id" | "revision">
    : never
  : never

export function PromotionStatusBadge({ promotion, className }: { promotion: Promotion; className?: string }) {
  if (needsCheck(promotion))
    return (
      <PortalBadge tone="warning" className={className}>
        Da controllare
      </PortalBadge>
    )
  if (isOverdue(promotion))
    return (
      <PortalBadge tone="warning" className={className}>
        In ritardo
      </PortalBadge>
    )
  return (
    <PortalBadge tone={PROMOTION_STATUS_TONE[promotion.status]} className={className}>
      {PROMOTION_STATUS_LABEL[promotion.status]}
    </PortalBadge>
  )
}

const dateOrDash = (iso: string | null) => (iso ? formatMoment(iso) : "—")

/**
 * The association's Promozioni tab: its requests, newest change first. `canCreate`: a representative of an active
 * association (none for a suspended one); `canSend`: a responsible. Approvers without `associations:promotions:review`
 * read it only.
 */
export function PromotionsTab({
  associationId,
  promotions,
  canCreate,
  canSend,
}: {
  associationId: string
  promotions: Promotion[]
  canCreate: boolean
  canSend: boolean
}) {
  const reviewer = useCan("associations:promotions:review")
  // A fresh ID per form: a retry after an uncertain failure finds the request the first attempt made.
  const [creating, setCreating] = useState<string | null>(null)
  const columns: DataTableColumn<Promotion>[] = [
    {
      id: "title",
      label: "Titolo",
      fill: true,
      mobile: "main",
      cell: (p) => <span className="truncate font-medium">{p.content.title}</span>,
    },
    {
      id: "status",
      label: "Stato",
      mobile: "end",
      minWidth: 160,
      className: "w-px whitespace-nowrap",
      cell: (p) => <PromotionStatusBadge promotion={p} className="shell:w-full" />,
    },
    {
      id: "desired",
      label: "Data desiderata",
      priority: 1,
      minWidth: 170,
      className: "w-px whitespace-nowrap",
      cell: (p) => formatMoment(p.content.desiredAt),
    },
    {
      id: "updated",
      label: "Aggiornata",
      priority: 2,
      minWidth: 170,
      className: "w-px whitespace-nowrap",
      cell: (p) => formatMoment(p.updatedAt),
    },
  ]
  return (
    <section className="space-y-5">
      <SectionHeading
        title="Promozioni"
        action={
          canCreate ? (
            <Button className={buttonMotion} onClick={() => setCreating(crypto.randomUUID())}>
              <Plus data-icon="inline-start" aria-hidden />
              Nuova richiesta
            </Button>
          ) : reviewer ? (
            <Link to="/dashboard/associations/promotions" className={inlineLink}>
              Coda delle promozioni
            </Link>
          ) : undefined
        }
      />
      {promotions.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="Nessuna richiesta di promozione"
          text={
            <>
              PoliNetwork pubblica i vostri messaggi nei suoi canali e gruppi dopo averli approvati: inviateli almeno 3
              giorni prima, e due promozioni nello stesso gruppo devono distare 15 giorni.{" "}
              <a href={PROMOTION_RULES_URL} target="_blank" rel="noreferrer" className={inlineLink}>
                Leggi le regole (RRI, reg. 4 art. 7)
              </a>
            </>
          }
        />
      ) : (
        <DataTable
          label="Richieste di promozione"
          locale="it"
          columns={columns}
          rows={promotions}
          getRowId={(p) => p.id}
          rowHref={(p) => `/dashboard/associations/promotions/${p.id}`}
          rowLabel={(p) => p.content.title}
          empty={null}
        />
      )}
      {creating && (
        <PromotionDialog
          id={creating}
          title="Nuova richiesta di promozione"
          associationId={associationId}
          initial={EMPTY_PROMOTION(earliestDesiredAt())}
          canSend={canSend}
          onClose={() => setCreating(null)}
        />
      )}
    </section>
  )
}

/** A comment, or for a reviewer an internal note no representative ever sees. */
function CommentDialog({
  reviewer,
  onClose,
  onSubmit,
}: {
  reviewer: boolean
  onClose: () => void
  onSubmit: (body: string, internal: boolean) => Promise<void>
}) {
  const [body, setBody] = useState("")
  const [internal, setInternal] = useState(false)
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Commenta la richiesta"
      description={
        reviewer
          ? "Il commento è visibile ai referenti dell’associazione e arriva per email a chi ha scritto e inviato la richiesta, salvo le note interne."
          : "Il commento è visibile a PoliNetwork e agli altri referenti dell’associazione."
      }
      noun="commento"
      locale="it"
      dirty={!!body}
      submitLabel="Aggiungi commento"
      canSubmit={!!body.trim()}
      onSubmit={() =>
        submission(async () => {
          await onSubmit(body, reviewer && internal)
          onClose()
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <TextField label="Commento" value={body} onChange={setBody} multiline maxLength={4000} />
        {reviewer && (
          <label className="flex items-start gap-2.5 text-[14px]">
            <Checkbox
              checked={internal}
              onCheckedChange={(v) => setInternal(v === true)}
              disabled={submitting}
              className={checkboxControl}
            />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Nota interna</span>
              <span className="text-[13px] text-(--pn-fg-muted)">
                Visibile solo a chi valuta le promozioni, senza email.
              </span>
            </span>
          </label>
        )}
      </fieldset>
    </FormDialog>
  )
}

type Dialog =
  | { kind: "edit" }
  | { kind: "comment" }
  | { kind: "approve" }
  | { kind: "schedule" }
  | { kind: "published" }
  | { kind: "settle"; delivery: PromotionDelivery }
  | { kind: "reason"; action: "requestChanges" | "reject" | "withdraw"; initial?: string }

const reasonDialogs = {
  requestChanges: {
    title: "Chiedere modifiche?",
    description: "La richiesta torna ai referenti con la motivazione, che ricevono per email.",
    label: "Chiedi modifiche",
    done: "Modifiche richieste.",
    danger: false,
  },
  reject: {
    title: "Rifiutare la promozione?",
    description:
      "La richiesta si chiude e i suoi gruppi tornano liberi. I referenti ricevono la motivazione per email.",
    label: "Rifiuta",
    done: "Promozione rifiutata.",
    danger: true,
  },
  withdraw: {
    title: "Ritirare la richiesta?",
    description: "La richiesta si chiude e non si può riaprire: per riproporla ne serve una nuova.",
    label: "Ritira",
    done: "Richiesta ritirata.",
    danger: true,
  },
} as const

/** Whether rejecting or withdrawing gives the debited credits back, before confirming it. */
function refundSentence(p: Promotion, account: CreditAccount | null) {
  const final = p.cost?.final
  if (!final || final.amount === 0 || !["approved", "scheduled"].includes(p.status)) return ""
  if (!account)
    return " I crediti addebitati verranno restituiti, salvo che il loro semestre sia finito o l’associazione sia stata sanzionata."
  return refundable(p.id, account)
    ? " I crediti addebitati verranno restituiti."
    : " I crediti addebitati non verranno restituiti: il loro semestre è finito o l’associazione è stata sanzionata."
}

/** The timeline's note on the credits of a rejection or a withdrawal after approval. */
const creditsNote = { returned: "crediti restituiti", notReturned: "crediti non restituiti" }

/**
 * One promotion request: the message as it will be posted, its targets in words, the confirmed groups, the cost while
 * credits are on, the schedule and the links once published, the timeline and the actions the state and the viewer's
 * role allow. `credits`: the rules and the association's account while credits are on (the account null when it could
 * not be read); null when they're off.
 */
export function PromotionPage({
  promotion: p,
  event,
  credits,
  exams = {},
}: {
  promotion: Promotion
  /** The names of the exam codes the targets use, where the lookup found them. */
  exams?: Record<string, string>
  /** The event it promotes, when the viewer can open it: a reviewer of promotions alone can't. */
  event: { startsAt: string | null } | null
  credits: { rules: CreditRules; account: CreditAccount | null } | null
}) {
  const router = useRouter()
  const catalogue = useCourseCatalogue()
  const change = useServerFn(changePortalPromotion)
  const review = useServerFn(reviewPortalPromotion)
  const read = useServerFn(getPortalPromotion)
  const examNames = new Map(Object.entries(exams))
  const [dialog, setDialog] = useState<Dialog | null>(null)
  async function send(action: Action) {
    // A comment from someone else raises the revision: the same command goes again once, if nothing else changed.
    await sendWithFreshRevision({
      started: p,
      revision: p.revision,
      read: () => read({ data: { id: p.id } }),
      send: (revision) => {
        const data = parseForm(promotionCommandSchema, { ...action, id: p.id, revision })
        // A reviewer's decisions, and anything a reviewer comments, go through the reviewer's function.
        return p.reviewer && isReviewerPromotionAction(action.action) ? review({ data }) : change({ data })
      },
    })
  }
  async function reload() {
    await router.invalidate({ sync: true })
    if (router.state.matches.some((match) => match.status === "error" || match.status === "notFound"))
      throw new Error("Impossibile ricaricare la richiesta.")
  }
  async function run(action: Action, done: string) {
    await send(action)
    try {
      await reload()
    } catch (error) {
      console.error(error)
      appToast.warning(
        "La modifica è salvata, ma la pagina non si è aggiornata. Ricaricala senza ripetere l’operazione."
      )
      return
    }
    appToast.success(done)
  }
  /** What the bot does reaches the page only when it is read again. */
  async function refresh() {
    try {
      await reload()
    } catch (error) {
      console.error(error)
      appToast.error("Non è stato possibile aggiornare la pagina. Riprova.")
    }
  }
  const retry = (telegramIds: number[]) =>
    run({ action: "retryDelivery", telegramIds }, "Il bot riprova entro pochi minuti.")
  const c = p.content
  const groups = p.resolution?.groups ?? []
  const unlinked = new Set(p.unlinkedGroups.map((group) => `${group.targetIndex}:${groupKey(group)}`))
  const feedback =
    p.status === "changes_requested"
      ? p.transitions.findLast((t) => t.kind === "transition" && t.to === "changes_requested")?.body
      : p.status === "rejected"
        ? p.transitions.findLast((t) => t.kind === "transition" && t.to === "rejected")?.body
        : undefined
  const decide = p.reviewer && p.status === "submitted"
  // As in the form: a request over the balance stays a draft (the backend refuses it anyway).
  const overBalance =
    p.canSubmit && !!p.cost && !!credits?.account && affordability(p.cost.breakdown, credits.account).over
  const programme = p.reviewer && (p.status === "approved" || p.status === "scheduled")
  // Once the bot has begun, the promotion can only be marked published.
  const started = startedReason(p)
  const byBot = p.status === "scheduled" && p.delivery === "bot"
  const canReject = p.reviewer && !started && ["submitted", "approved", "scheduled"].includes(p.status)
  return (
    <>
      {/* Reviewers come from the queue; representatives from the association's Promozioni tab. */}
      {p.reviewer ? (
        <PageBar
          back={{ label: "Promozioni", link: { to: "/dashboard/associations/promotions" } }}
          crumb={p.associationName}
          context="Promozione"
        />
      ) : (
        <PageBar
          back={{
            label: p.associationName,
            link: { to: "/dashboard/associations/$id", params: { id: p.associationId }, search: { tab: "promozioni" } },
          }}
          crumb={p.associationName}
          context="Promozione"
        />
      )}
      <PageContent width="record">
        <div className="space-y-6">
          <RecordHeader
            title={c.title}
            badge={<PromotionStatusBadge promotion={p} />}
            meta={
              <>
                {p.associationName} · richiesta di <Sensitive>{p.authorName}</Sensitive>
              </>
            }
            actions={
              <>
                {p.canEdit && (
                  <Button
                    variant={p.status === "changes_requested" ? "default" : "outline"}
                    onClick={() => setDialog({ kind: "edit" })}
                  >
                    {p.status === "changes_requested" ? "Modifica per integrare" : "Modifica"}
                  </Button>
                )}
                {p.canSubmit && (
                  <ConfirmDialog
                    title="Inviare la richiesta a PoliNetwork?"
                    description="Chi valuta le promozioni riceve la richiesta e può approvarla, chiedere modifiche o rifiutarla. Finché non decide puoi ritirarla."
                    confirmLabel="Invia a PoliNetwork"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() =>
                      run(
                        { action: "submit" },
                        p.status === "changes_requested" ? "Richiesta inviata di nuovo." : "Richiesta inviata."
                      )
                    }
                    trigger={<Button disabled={overBalance}>Invia a PoliNetwork</Button>}
                  />
                )}
                {decide && (
                  <>
                    <Button onClick={() => setDialog({ kind: "approve" })}>Approva</Button>
                    <Button variant="outline" onClick={() => setDialog({ kind: "reason", action: "requestChanges" })}>
                      Chiedi modifiche
                    </Button>
                  </>
                )}
                {programme && (
                  <>
                    {!started && (
                      <Button
                        variant={p.status === "approved" ? "default" : "outline"}
                        onClick={() => setDialog({ kind: "schedule" })}
                      >
                        {p.status === "scheduled" ? "Riprogramma" : "Programma"}
                      </Button>
                    )}
                    <Button
                      variant={p.status === "scheduled" ? "default" : "outline"}
                      // The panel of the destinations says what it waits for.
                      disabled={deliveryInDoubt(p)}
                      onClick={() => setDialog({ kind: "published" })}
                    >
                      Segna come pubblicata
                    </Button>
                  </>
                )}
              </>
            }
          />
          {overBalance && (
            <InlineAlert tone="warning">
              Il costo stimato supera i crediti disponibili, contando quelli già previsti per le richieste inviate: la
              richiesta non si può inviare. Togli qualche destinatario o aspetta il prossimo semestre.
            </InlineAlert>
          )}
          {p.canEdit && !p.canSubmit && (
            <InlineAlert tone="info">Solo un responsabile può inviare la richiesta a PoliNetwork.</InlineAlert>
          )}
          {feedback && (
            <InlineAlert tone={p.status === "rejected" ? "danger" : "warning"}>
              <span className="font-medium">
                {p.status === "rejected" ? "Motivo del rifiuto: " : "PoliNetwork chiede: "}
              </span>
              <span className="whitespace-pre-wrap">
                <Sensitive>{feedback}</Sensitive>
              </span>
            </InlineAlert>
          )}
          {p.eventId && (
            <p className="flex items-center gap-1.5 text-sm">
              <CalendarDays className="size-4 text-(--pn-fg-muted)" aria-hidden />
              {event ? (
                <>
                  Promuove un evento del calendario:{" "}
                  <Link
                    to="/dashboard/associations/events/$eventId"
                    params={{ eventId: p.eventId }}
                    className={inlineLink}
                  >
                    apri l’evento
                  </Link>
                </>
              ) : (
                "Promuove un evento del calendario."
              )}
            </p>
          )}
          <section className={panelClass} aria-labelledby="promotion-message">
            <h2 id="promotion-message" className="font-medium">
              Il messaggio
            </h2>
            <div className="flex flex-col gap-4 sm:flex-row">
              {c.poster && (
                <PortalMedia
                  url={c.poster}
                  alt="Locandina"
                  label="Mostra locandina"
                  className="aspect-[4/5] w-full max-w-48 shrink-0 self-start rounded-md"
                  imageClassName="object-contain"
                />
              )}
              <div className="min-w-0 flex-1 space-y-3">
                <p className="text-sm whitespace-pre-wrap wrap-anywhere">{c.text}</p>
                {c.link && (
                  <a href={c.link} target="_blank" rel="noreferrer" className={cn(inlineLink, "text-sm break-all")}>
                    {c.link}
                  </a>
                )}
              </div>
            </div>
          </section>
          <section className={panelClass} aria-labelledby="promotion-targets">
            <h2 id="promotion-targets" className="font-medium">
              Destinatari
            </h2>
            {p.reviewer && <DeliverySummary promotion={p} onRetry={retry} onRefresh={refresh} />}
            <ul className="divide-y divide-(--pn-line)">
              {c.targets.map((target, index) => {
                // Before an approval, the groups the association chose.
                const listed = groups.length
                  ? groups.filter((group) => group.targetIndex === index)
                  : chosenGroups(target).map((group) => confirmGroup(index, group))
                return (
                  // Targets are positions in the request; the confirmed groups point at them by index.
                  // oxlint-disable-next-line react/no-array-index-key
                  <li key={index} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                    <p className="text-sm">{describeTarget(target, catalogue, examNames)}</p>
                    {listed.length > 0 && (
                      <ul className="space-y-1 text-[13px] text-(--pn-fg-muted)">
                        {listed.map((group) => {
                          const ref = confirmedGroup(group)
                          const link = groups.length ? publishedLink(p.published, group) : null
                          const post =
                            groups.length > 0 && postedByBot(c.targets, group)
                              ? p.posts.find((candidate) => candidate.telegramId === group.telegramId)
                              : undefined
                          const delivery =
                            post && p.deliveries.find((candidate) => candidate.telegramId === post.telegramId)
                          // Once published, only a group in doubt still asks for something.
                          const shown = byBot || delivery?.state === "unknown" ? delivery : undefined
                          const messageUrl = link?.url ?? (shown ? null : post?.link)
                          return (
                            <li
                              key={ref ? groupKey(ref) : `title:${group.title}`}
                              className="flex items-start gap-2 wrap-anywhere"
                            >
                              {ref && <PlatformGlyph platform={ref.platform} className="mt-0.5 size-3.5" />}
                              <span className="min-w-0">
                                {ref ? group.title : `Canale: ${group.title}`}
                                {byBot && !p.reviewer && post?.posted && " · pubblicato"}
                                {messageUrl && (
                                  <>
                                    {" · "}
                                    <MessageLink url={messageUrl} />
                                  </>
                                )}
                                {p.published && post && !link && " · non pubblicato qui"}
                                {byBot && p.reviewer && !post && " · da pubblicare a mano"}
                                {shown && (
                                  <DeliveryState
                                    promotion={p}
                                    delivery={shown}
                                    actions={
                                      index ===
                                      groups.find(
                                        (other) =>
                                          other.telegramId === shown.telegramId && postedByBot(c.targets, other)
                                      )?.targetIndex
                                    }
                                    onRetry={retry}
                                    onSettle={(chosen) => setDialog({ kind: "settle", delivery: chosen })}
                                  />
                                )}
                                {p.status !== "published" && !(byBot && p.reviewer) && (
                                  <GroupNotes group={ref}>
                                    {!groups.length && ref && unlinked.has(`${index}:${groupKey(ref)}`) && (
                                      <UnlinkedNote />
                                    )}
                                  </GroupNotes>
                                )}
                              </span>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
            {groups.length === 0 && ["submitted", "changes_requested", "draft"].includes(p.status) && (
              <p className="text-[13px] text-(--pn-fg-muted)">
                {c.targets.some((target) => namesGroups(target.kind) && !chosenGroups(target).length)
                  ? "Dove non sono indicati gruppi, li sceglie PoliNetwork quando approva la richiesta."
                  : "PoliNetwork conferma i gruppi quando approva la richiesta, e può cambiarli."}
              </p>
            )}
          </section>
          {p.cost && (
            <PromotionCostPanel
              cost={p.cost}
              confirmed={p.cost.final ? groups : undefined}
              targets={c.targets}
              exams={examNames}
              percent={credits?.rules.ownCourseMultiplierPercent ?? null}
            />
          )}
          <section className={panelClass} aria-labelledby="promotion-dates">
            <h2 id="promotion-dates" className="font-medium">
              Date
            </h2>
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
              <dt className="text-(--pn-fg-muted)">Data desiderata</dt>
              <dd>{formatMoment(c.desiredAt)}</dd>
              <dt className="text-(--pn-fg-muted)">Scadenza</dt>
              <dd>{dateOrDash(c.deadlineAt)}</dd>
              {shownScheduledAt(p) && (
                <>
                  <dt className="text-(--pn-fg-muted)">Programmata per</dt>
                  <dd>
                    {formatMoment(shownScheduledAt(p) ?? "")}
                    {isOverdue(p) && " · da segnare come pubblicata"}
                  </dd>
                </>
              )}
              {p.published && (
                <>
                  <dt className="text-(--pn-fg-muted)">Pubblicata il</dt>
                  <dd>{formatMoment(p.published.at)}</dd>
                </>
              )}
            </dl>
            {c.noteForReviewers && (
              <div className="space-y-1">
                <p className="text-sm text-(--pn-fg-muted)">Note per PoliNetwork</p>
                <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                  <Sensitive>{c.noteForReviewers}</Sensitive>
                </p>
              </div>
            )}
          </section>
          <section className={panelClass} aria-labelledby="promotion-history">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 id="promotion-history" className="font-medium">
                Cronologia e commenti
              </h2>
              {p.canComment && (
                <Button variant="outline" onClick={() => setDialog({ kind: "comment" })}>
                  Commenta
                </Button>
              )}
            </div>
            <ol className="space-y-3">
              {[...p.transitions].reverse().map((t) => (
                <li
                  key={t.id}
                  className={cn(
                    "border-t border-(--pn-line) pt-3 text-sm",
                    t.internal && "rounded-lg border-dashed bg-(--pn-muted) px-3 pb-3"
                  )}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="font-medium">
                      {promotionTransitionLabel(t, formatMoment)}
                      {t.data?.credits ? ` · ${creditsNote[t.data.credits]}` : ""}
                      {t.to === "changes_requested" && t.body ? sensitive`: ${t.body}` : null}
                    </p>
                    <time dateTime={t.at} className="text-[13px] text-(--pn-fg-muted)">
                      {formatMoment(t.at)}
                    </time>
                  </div>
                  <p className="text-[13px] text-(--pn-fg-muted)">
                    <Sensitive>{t.actorName}</Sensitive>
                  </p>
                  {t.body && t.to !== "changes_requested" && (
                    <p className="mt-2 rounded-lg bg-(--pn-muted) p-3 whitespace-pre-wrap">
                      <Sensitive>{t.body}</Sensitive>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>
          {started && (
            <section className={panelClass} aria-label="Chiudi la richiesta">
              <h2 className="font-medium">Chiudi la richiesta</h2>
              <p className="text-sm text-(--pn-fg-muted)">{started}</p>
            </section>
          )}
          {(p.canWithdraw || canReject) && (
            <section className={panelClass} aria-label="Chiudi la richiesta">
              <h2 className="font-medium">Chiudi la richiesta</h2>
              <p className="text-sm text-(--pn-fg-muted)">
                Una richiesta ritirata o rifiutata non si riapre, e i suoi gruppi tornano liberi per altre promozioni.
              </p>
              <div className="flex flex-wrap gap-2">
                {p.canWithdraw && (
                  <Button
                    variant="outline"
                    className={buttonTones.dangerOutline}
                    onClick={() => setDialog({ kind: "reason", action: "withdraw" })}
                  >
                    Ritira richiesta
                  </Button>
                )}
                {canReject && (
                  <Button
                    variant="outline"
                    className={buttonTones.dangerOutline}
                    onClick={() => setDialog({ kind: "reason", action: "reject" })}
                  >
                    Rifiuta
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>
      </PageContent>
      {dialog?.kind === "edit" && (
        <PromotionDialog
          id={p.id}
          title="Modifica la richiesta"
          associationId={p.associationId}
          eventStartsAt={event?.startsAt}
          saved={{ revision: p.revision, status: p.status }}
          exams={exams}
          initial={c}
          canSend={p.canSubmit}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "comment" && (
        <CommentDialog
          reviewer={p.reviewer}
          onClose={() => setDialog(null)}
          onSubmit={(body, internal) =>
            run({ action: "comment", body, internal }, internal ? "Nota interna aggiunta." : "Commento aggiunto.")
          }
        />
      )}
      {dialog?.kind === "reason" && (
        <ReasonDialog
          title={reasonDialogs[dialog.action].title}
          description={
            dialog.action === "requestChanges"
              ? reasonDialogs[dialog.action].description
              : `${reasonDialogs[dialog.action].description}${refundSentence(p, credits?.account ?? null)}`
          }
          label={reasonDialogs[dialog.action].label}
          danger={reasonDialogs[dialog.action].danger}
          initial={dialog.initial}
          // Withdrawing takes no reason; requesting changes and rejecting need one.
          required={dialog.action !== "withdraw"}
          onClose={() => setDialog(null)}
          onSubmit={(reason) =>
            run(
              dialog.action === "withdraw" ? { action: "withdraw" } : { action: dialog.action, reason },
              reasonDialogs[dialog.action].done
            )
          }
        />
      )}
      {dialog?.kind === "approve" && (
        <ApproveDialog
          promotion={p}
          credits={credits}
          exams={examNames}
          onClose={() => setDialog(null)}
          onApprove={(chosen, otherPrices) =>
            run({ action: "approve", groups: chosen, otherPrices }, "Promozione approvata.")
          }
          onRequestChanges={(reason) => setDialog({ kind: "reason", action: "requestChanges", initial: reason })}
        />
      )}
      {dialog?.kind === "schedule" && (
        <ScheduleDialog
          promotion={p}
          onClose={() => setDialog(null)}
          onSchedule={(at, delivery) =>
            // By hand is what the backend does when nothing is said.
            run({ action: "schedule", at, ...(delivery === "bot" && { delivery }) }, "Promozione programmata.")
          }
        />
      )}
      {dialog?.kind === "published" && (
        <PublishedDialog
          promotion={p}
          onClose={() => setDialog(null)}
          onPublished={(at, links, notPosted) =>
            run(
              { action: "markPublished", at, links, ...(notPosted.length && { notPosted }) },
              "Promozione segnata come pubblicata."
            )
          }
        />
      )}
      {dialog?.kind === "settle" && (
        <SettleDialog
          promotion={p}
          delivery={dialog.delivery}
          onClose={() => setDialog(null)}
          onSettle={(posted, url) =>
            run(
              { action: "settleDelivery", telegramId: dialog.delivery.telegramId, posted, url },
              posted
                ? "Gruppo segnato come pubblicato."
                : canRetry(p)
                  ? "Ora puoi far riprovare il bot in questo gruppo."
                  : "Gruppo segnato come non pubblicato."
            )
          }
        />
      )}
    </>
  )
}

export type PromotionQueueSearch = { status?: PromotionStatus; from?: string; to?: string }
const toolbarDate = "h-10 w-38 rounded-[9px] text-[14px] max-shell:w-full"

/**
 * The reviewers' queue: every association's requests, a Stato menu and a range of desired dates beside the search
 * (association or title). By default every status, submitted ones first, then by desired date.
 */
export function PromotionQueue({ promotions, search }: { promotions: Promotion[]; search: PromotionQueueSearch }) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const navigate = (next: PromotionQueueSearch) =>
    void router.navigate({
      to: "/dashboard/associations/promotions",
      search: Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)),
      replace: true,
    })
  const needle = query.trim().toLocaleLowerCase("it")
  const rows = sortQueue(
    promotions.filter((p) => `${p.content.title} ${p.associationName}`.toLocaleLowerCase("it").includes(needle))
  )
  const columns: DataTableColumn<Promotion>[] = [
    {
      id: "association",
      label: "Associazione",
      priority: 1,
      minWidth: 180,
      cell: (p) => <span className="truncate">{p.associationName}</span>,
    },
    {
      id: "title",
      label: "Titolo",
      fill: true,
      mobile: "main",
      cell: (p) => (
        <span className="flex flex-col">
          <span className="truncate font-medium">{p.content.title}</span>
          <span className="truncate text-xs text-(--pn-fg-muted) shell:hidden">{p.associationName}</span>
        </span>
      ),
    },
    {
      id: "status",
      label: "Stato",
      mobile: "end",
      minWidth: 160,
      className: "w-px whitespace-nowrap",
      cell: (p) => <PromotionStatusBadge promotion={p} className={cn("shell:w-full", listStatusWidth)} />,
    },
    {
      id: "desired",
      label: "Data desiderata",
      priority: 2,
      minWidth: 170,
      className: "w-px whitespace-nowrap",
      cell: (p) => formatMoment(p.content.desiredAt),
    },
    {
      id: "scheduled",
      label: "Programmata",
      priority: 3,
      minWidth: 170,
      className: "w-px whitespace-nowrap",
      cell: (p) => dateOrDash(p.status === "published" ? (p.published?.at ?? null) : shownScheduledAt(p)),
    },
  ]
  const filtered = search.status !== undefined || search.from !== undefined || search.to !== undefined
  return (
    <>
      <PageBar
        title="Promozioni"
        description="Valuta le richieste delle associazioni, conferma i gruppi, programma e segna come pubblicate."
        left={
          <Toolbar
            filters={
              <>
                <FilterMenu<PromotionStatus>
                  label="Stato"
                  allLabel="Tutte"
                  value={search.status ?? null}
                  onChange={(status) => navigate({ ...search, status: status ?? undefined })}
                  options={PROMOTION_QUEUE_STATUSES.map((value) => ({
                    value,
                    label: value === "submitted" ? "Da valutare" : PROMOTION_STATUS_LABEL[value],
                  }))}
                />
                <div className="flex items-center gap-2 max-shell:w-full">
                  <label htmlFor="promotions-from" className="sr-only">
                    Data desiderata dal
                  </label>
                  <DateField
                    id="promotions-from"
                    value={search.from ?? ""}
                    onChange={(from) =>
                      navigate({ ...search, from, to: search.to !== undefined && search.to < from ? from : search.to })
                    }
                    placeholder="Dal"
                    locale="it"
                    pastYears={1}
                    futureYears={1}
                    className={toolbarDate}
                  />
                  <label htmlFor="promotions-to" className="sr-only">
                    Data desiderata al
                  </label>
                  <DateField
                    id="promotions-to"
                    value={search.to ?? ""}
                    onChange={(to) =>
                      navigate({
                        ...search,
                        to,
                        from: search.from !== undefined && search.from > to ? to : search.from,
                      })
                    }
                    placeholder="Al"
                    locale="it"
                    pastYears={1}
                    futureYears={1}
                    className={toolbarDate}
                  />
                  {(search.from !== undefined || search.to !== undefined) && (
                    <IconButton
                      label="Togli le date"
                      icon={CalendarDays}
                      onClick={() => navigate({ status: search.status })}
                    />
                  )}
                </div>
              </>
            }
            search={{
              value: query,
              onChange: setQuery,
              placeholder: "Cerca per associazione o titolo…",
              className: "max-w-none",
            }}
          />
        }
      />
      <PageContent width="wide">
        <DataTable
          label="Richieste di promozione"
          locale="it"
          columns={columns}
          rows={rows}
          getRowId={(p) => p.id}
          rowHref={(p) => `/dashboard/associations/promotions/${p.id}`}
          rowLabel={(p) => p.content.title}
          empty={
            <EmptyState
              icon={Megaphone}
              title={promotions.length ? "Nessuna richiesta corrisponde" : "Nessuna richiesta"}
              text={
                promotions.length
                  ? "Prova con un’altra ricerca."
                  : filtered
                    ? "Cambia lo stato o le date per vedere le altre richieste."
                    : "Le richieste che le associazioni inviano a PoliNetwork compaiono qui."
              }
            />
          }
        />
      </PageContent>
    </>
  )
}
