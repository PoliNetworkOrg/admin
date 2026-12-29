import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Plus, Search, X } from "lucide-react"
import { useId, useRef, useState } from "react"

import {
  buttonTones,
  FileButton,
  FormDialog,
  FormField,
  IconButton,
  InlineAlert,
  SelectField,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { CoursePicker, useCourseCatalogue } from "./portal-course-fields"
import { CostEstimate, creditEstimate, useCreditContext, useExamCourses } from "./portal-credits-ui"
import { formatMoment, momentFrom, romeParts } from "./portal-dates"
import { parseForm } from "./portal-form"
import { PortalMedia } from "./portal-media"
import { MomentFields, momentError } from "./portal-moment-fields"
import { ChosenGroups, FreeDateNotice, GroupSearch } from "./portal-promotion-groups"
import {
  describeTarget,
  editTarget,
  EMPTY_TARGET,
  groupKey,
  meetsNotice,
  namesGroups,
  PROMOTION_LEVEL_LABEL,
  sendWithFreshRevision,
  TARGET_KIND_LABEL,
  type TargetDraft,
  targetDraft,
  targetFromDraft,
  deliveredText,
  textLimit,
} from "./portal-promotions"
import { TextField, useSubmission } from "./portal-ui"
import {
  MAX_PROMOTION_GROUPS,
  MAX_PROMOTION_TARGETS,
  POSTER_MAX_BYTES,
  PROMOTION_CAPTION_MAX,
  PROMOTION_TEXT_MAX,
  PROMOTION_TITLE_MAX,
  promotionCommandSchema,
  type PromotionContent,
  promotionContentSchema,
  promotionCreateSchema,
  type PromotionExam,
  type PromotionLevel,
  type PromotionStatus,
  type PromotionTarget,
  type PromotionTargetKind,
  promotionTargetKinds,
  promotionLevels,
} from "./portal.contract"
import {
  changePortalPromotion,
  createPortalPromotion,
  getPortalPromotion,
  searchPromotionExams,
  searchPromotionTargetGroups,
  uploadPromotionPoster,
} from "./promotion.functions"

/** What the form starts from: a saved promotion's content, or a new one's (no targets yet, perhaps from an event). */
export type PromotionStart = Omit<PromotionContent, "targets"> & { targets: PromotionTarget[] }

export const EMPTY_PROMOTION = (desiredAt: string): PromotionStart => ({
  title: "",
  text: "",
  link: null,
  poster: null,
  targets: [],
  desiredAt,
  deadlineAt: null,
  noteForReviewers: "",
})

const kindOptions = promotionTargetKinds.map((value) => ({ value, label: TARGET_KIND_LABEL[value] }))
const levelOptions = promotionLevels.map((value) => ({ value, label: PROMOTION_LEVEL_LABEL[value] }))

/** This academic year's exams by name or code, optionally one course's; choosing one fills the row. */
function ExamSearch({
  courseCode,
  value,
  onChange,
}: {
  courseCode: number | null
  value: { examCode: string; examName: string }
  /** `courses`: those whose tracks list the exam, for the cost estimate's course discount. */
  onChange: (exam: { examCode: string; examName: string; courses?: number[] }) => void
}) {
  const id = useId()
  const search = useServerFn(searchPromotionExams)
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<PromotionExam[] | null>(null)
  const [error, setError] = useState("")
  const [searching, setSearching] = useState(false)
  async function run() {
    if (query.trim().length < 2) {
      setError("Scrivi almeno 2 caratteri del nome o del codice.")
      return
    }
    setError("")
    setSearching(true)
    try {
      setResults(await search({ data: { query: query.trim(), courseCode: courseCode ?? undefined } }))
    } catch (caught) {
      console.error(caught)
      setError(caught instanceof Error ? caught.message : "Impossibile cercare gli esami.")
    } finally {
      setSearching(false)
    }
  }
  if (value.examCode)
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-(--pn-line) px-3 py-2">
        <span className="text-sm wrap-anywhere">
          {value.examName ? `${value.examName} · ` : "Esame "}
          <span className="font-mono">{value.examCode}</span>
        </span>
        <Button variant="outline" size="sm" onClick={() => onChange({ examCode: "", examName: "" })}>
          Cambia esame
        </Button>
      </div>
    )
  return (
    <FormField
      htmlFor={id}
      label="Esame"
      hint={
        courseCode === null ? "Cerca per nome o codice." : "Cerca per nome o codice tra gli esami del corso scelto."
      }
      error={error}
    >
      <div className="space-y-2">
        <div className="flex gap-2">
          <Input
            id={id}
            type="search"
            value={query}
            maxLength={100}
            placeholder="Ad esempio “Analisi” o 054321"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return
              e.preventDefault()
              void run()
            }}
          />
          <Button variant="outline" disabled={searching} onClick={() => void run()}>
            <Search data-icon="inline-start" aria-hidden />
            {searching ? "Ricerca…" : "Cerca"}
          </Button>
        </div>
        {results && (
          <ul
            aria-label="Esami trovati"
            className="max-h-48 space-y-0.5 overflow-y-auto rounded-lg border border-(--pn-line) p-1"
          >
            {results.length === 0 && (
              <li className="px-2 py-1.5 text-sm text-(--pn-fg-muted)">Nessun esame trovato.</li>
            )}
            {results.map((exam) => (
              <li key={exam.examCode}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left text-sm hover:bg-(--pn-hover)"
                  onClick={() => onChange({ examCode: exam.examCode, examName: exam.nameIt, courses: exam.courses })}
                >
                  <span className="wrap-anywhere">{exam.nameIt}</span>
                  <span className="text-xs text-(--pn-fg-muted)">
                    <span className="font-mono">{exam.examCode}</span> · {exam.nameEn}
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

/** One destination: its type (c. 5), what that type needs and, where it goes to groups, which ones. */
function TargetRow({
  associationId,
  number,
  value,
  taken,
  full,
  onChange,
  onRemove,
  onExamCourses,
}: {
  associationId: string
  number: number
  value: TargetDraft
  /** `groupKey` of the groups the other destinations have. */
  taken: ReadonlySet<string>
  /** The request has as many groups as it can. */
  full: boolean
  onChange: (value: TargetDraft) => void
  onRemove: () => void
  onExamCourses: (examCode: string, courses: number[]) => void
}) {
  const id = useId()
  const catalogue = useCourseCatalogue()
  const searchGroups = useServerFn(searchPromotionTargetGroups)
  const edit = (change: Partial<TargetDraft>) => onChange(editTarget(value, change))
  const chosen = new Set(value.groups.map(groupKey))
  const courseField = (label: string, optional = false) =>
    catalogue ? (
      <FormField htmlFor={`${id}-course`} label={label}>
        <CoursePicker
          id={`${id}-course`}
          catalogue={catalogue}
          value={value.courseCode === null ? [] : [value.courseCode]}
          onChange={(codes) =>
            edit({
              courseCode: codes.at(-1) ?? null,
              // Another course: the exam chosen may not be one of its own.
              ...(optional && { examCode: "", examName: "" }),
            })
          }
          max={1}
          label={label}
        />
      </FormField>
    ) : (
      <InlineAlert tone="warning">
        Non è stato possibile caricare l’elenco dei corsi: ricarica la pagina per sceglierne uno.
      </InlineAlert>
    )
  return (
    <li className="space-y-3 rounded-lg border border-(--pn-line) p-3">
      <div className="flex items-end gap-2">
        <FormField htmlFor={`${id}-kind`} label={`Destinatario ${number} · Tipo`} className="min-w-0 flex-1">
          <SelectField<PromotionTargetKind>
            id={`${id}-kind`}
            value={value.kind}
            options={kindOptions}
            onChange={(kind) => edit({ kind })}
          />
        </FormField>
        <IconButton label={`Togli il destinatario ${number}`} icon={X} onClick={onRemove} />
      </div>
      {(value.kind === "courseBroadcast" || value.kind === "courseAll") && courseField("Corso")}
      {value.kind === "levelGeneral" && (
        <FormField htmlFor={`${id}-level`} label="Livello">
          <SelectField<PromotionLevel>
            id={`${id}-level`}
            value={value.level}
            placeholder="Scegli il livello"
            options={levelOptions}
            onChange={(level) => edit({ level })}
          />
        </FormField>
      )}
      {value.kind === "examGroup" && (
        <>
          {courseField("Corso (facoltativo)", true)}
          <ExamSearch
            courseCode={value.courseCode}
            value={value}
            onChange={({ courses, ...exam }) => {
              if (courses) onExamCourses(exam.examCode, courses)
              edit(exam)
            }}
          />
        </>
      )}
      {value.kind === "other" && (
        <TextField
          label="Descrizione"
          value={value.description}
          onChange={(description) => edit({ description })}
          maxLength={300}
          hint="Dove vorreste il messaggio, ad esempio un gruppo che non è nell’elenco."
        />
      )}
      {namesGroups(value.kind) && targetFromDraft(value, number).target && (
        <>
          <GroupSearch
            // Another course, level or exam: the results on screen were for the one before.
            key={[value.kind, value.courseCode, value.level, value.examCode].join(":")}
            label="Gruppi (facoltativo)"
            hint={
              full
                ? `Una richiesta può indicare al massimo ${MAX_PROMOTION_GROUPS} gruppi.`
                : "Cerca i gruppi Telegram e WhatsApp in cui pubblicare. Se non ne scegli, li sceglie PoliNetwork."
            }
            search={(query) => searchGroups({ data: { associationId, query } })}
            chosen={chosen}
            taken={taken}
            full={full}
            onToggle={({ platform, id: groupId, title }) => {
              const group = { platform, id: groupId, title }
              edit({
                groups: chosen.has(groupKey(group))
                  ? value.groups.filter((other) => groupKey(other) !== groupKey(group))
                  : [...value.groups, group],
              })
            }}
          />
          <ChosenGroups
            label={`Gruppi scelti per il destinatario ${number}`}
            items={value.groups}
            refOf={(group) => group}
            onRemove={(group) => edit({ groups: value.groups.filter((other) => other !== group) })}
          />
        </>
      )}
    </li>
  )
}

/**
 * The request form, new or saved. The promotion's ID exists from when the form opens (`id`), so a retry after an
 * uncertain failure finds the request already made. `canSend`: the viewer is a responsible, who may send it to
 * PoliNetwork; anyone else saves it as a draft. `associations`: those the viewer may ask for, when more than one (from
 * an event). `cut`: the text was cut to the limit when prefilled. `eventStartsAt`: when the promoted
 * event starts, if known: a later desired date gets a warning. While credits are on, Destinatari ends with the cost
 * estimate, and a responsible can't send a request it exceeds (`CostEstimate`).
 */
export function PromotionDialog({
  id: promotionId,
  title,
  associationId: initialAssociation,
  associations = [],
  exams = {},
  eventId,
  eventStartsAt = null,
  saved,
  initial,
  canSend: canSendInitial,
  cut = false,
  onClose,
}: {
  id: string
  title: string
  associationId: string
  associations?: { id: string; name: string; responsible: boolean }[]
  eventId?: string
  eventStartsAt?: string | null
  /** The saved promotion's revision: absent for a new one, which the first save creates. */
  saved?: { revision: number; status: PromotionStatus }
  /** The names of the exam codes `initial` uses, where the lookup found them. */
  exams?: Record<string, string>
  initial: PromotionStart
  canSend: boolean
  cut?: boolean
  onClose: () => void
}) {
  const formId = useId()
  const router = useRouter()
  const create = useServerFn(createPortalPromotion)
  const change = useServerFn(changePortalPromotion)
  const load = useServerFn(getPortalPromotion)
  const upload = useServerFn(uploadPromotionPoster)
  const [associationId, setAssociationId] = useState(initialAssociation)
  // From an event, the association chosen decides whether the viewer is one of its responsibles.
  const canSend = associations.find((a) => a.id === associationId)?.responsible ?? canSendInitial
  const [value, setValue] = useState(() => ({
    title: initial.title,
    text: initial.text,
    link: initial.link ?? "",
    poster: initial.poster,
    noteForReviewers: initial.noteForReviewers,
  }))
  // A new request starts with no target, so none is chosen for the representative: "Aggiungi destinatario" adds one.
  const initialTargets = initial.targets.map((target) => ({
    ...targetDraft(target),
    examName: (target.kind === "examGroup" && exams[target.examCode]) || "",
  }))
  // Each row with a key of its own, so that removing one keeps the others' searches as they are.
  const [rows, setRows] = useState(() => initialTargets.map((draft) => ({ key: crypto.randomUUID(), draft })))
  const targets = rows.map((row) => row.draft)
  const chosenInRequest = targets.flatMap((target) => (namesGroups(target.kind) ? target.groups : []))
  const catalogue = useCourseCatalogue()
  const credit = useCreditContext(associationId)
  // Each row's target once complete, in words, for the estimate.
  const examNames = new Map(targets.filter((t) => t.examName).map((t) => [t.examCode, t.examName]))
  const priced = targets.map((draft, index) => {
    const { target } = targetFromDraft(draft, index + 1)
    return {
      target,
      label: `${index + 1}. ${target ? describeTarget(target, catalogue, examNames) : "Destinatario da completare"}`,
    }
  })
  const examLookup = useExamCourses(
    priced.map((row) => row.target),
    credit.state === "ready"
  )
  const overBalance = canSend && credit.state === "ready" && creditEstimate(credit, priced, examLookup, catalogue).over
  const [desired, setDesired] = useState(() => romeParts(initial.desiredAt))
  const desiredFields = useRef<HTMLDivElement>(null)
  const [deadline, setDeadline] = useState(() => romeParts(initial.deadlineAt))
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const [draftError, setDraftError] = useState<string | null>(null)
  const [savingDraft, setSavingDraft] = useState(false)
  const [submitting, submission] = useSubmission()
  // Once the draft exists, its association can't change: only the first save sends it.
  const [created, setCreated] = useState(!!saved)
  // The promotion as this dialog last knew it: the revision the next command is sent with (a save adds one, a new
  // draft starts at 0), the state and the content it was in. A colleague's change in between is refused, never overwritten.
  const state = useRef<{ created: boolean; revision: number; status: PromotionStatus; content: PromotionContent }>({
    created: !!saved,
    revision: saved?.revision ?? 0,
    status: saved?.status ?? "draft",
    content: initial,
  })
  const set = <K extends keyof typeof value>(key: K, next: (typeof value)[K]) =>
    setValue((current) => ({ ...current, [key]: next }))
  const limit = textLimit(value.poster)
  const length = value.text.trim().length
  const tooLong = length > limit
  // Telegram counts the link too: a draft may wait, a request can't be sent like this.
  const delivered = deliveredText({ text: value.text.trim(), link: value.link.trim() || null }).length
  const tooLongWithLink = delivered > limit
  const dirty =
    associationId !== initialAssociation ||
    value.title !== initial.title ||
    value.text !== initial.text ||
    value.link !== (initial.link ?? "") ||
    value.poster !== initial.poster ||
    value.noteForReviewers !== initial.noteForReviewers ||
    JSON.stringify(targets) !== JSON.stringify(initialTargets) ||
    JSON.stringify(desired) !== JSON.stringify(romeParts(initial.desiredAt)) ||
    JSON.stringify(deadline) !== JSON.stringify(romeParts(initial.deadlineAt))

  const desiredAt = desired.day && desired.time ? momentFrom(initial.desiredAt, desired) : null
  const afterStart = !!desiredAt && !!eventStartsAt && Date.parse(desiredAt) > Date.parse(eventStartsAt)

  /** The content as the backend takes it, or an Italian sentence naming what is missing. */
  function content(sending: boolean): PromotionContent {
    if (!value.title.trim()) throw new Error("Scrivi il titolo.")
    if (!length) throw new Error("Scrivi il testo del messaggio.")
    if (tooLong)
      throw new Error(
        value.poster
          ? `Con la locandina il testo è al massimo ${PROMOTION_CAPTION_MAX} caratteri: accorcialo o togli la locandina.`
          : `Il testo è al massimo ${PROMOTION_TEXT_MAX} caratteri.`
      )
    if (sending && tooLongWithLink)
      throw new Error(`Testo e link insieme sono al massimo ${limit} caratteri: accorcia il testo.`)
    if (!targets.length) throw new Error("Aggiungi almeno un destinatario.")
    const chosen = targets.map((target, index) => targetFromDraft(target, index + 1))
    const missing = chosen.find((result) => result.error !== null)
    if (missing?.error) throw new Error(missing.error)
    if (!desired.day || !desired.time) throw new Error("Scegli giorno e ora desiderati.")
    const invalid = momentError("pubblicazione", desired) ?? momentError("scadenza", deadline)
    if (invalid) throw new Error(invalid)
    const desiredAt = momentFrom(initial.desiredAt, desired)
    const deadlineAt = momentFrom(initial.deadlineAt, deadline)
    if (desiredAt && deadlineAt && Date.parse(deadlineAt) < Date.parse(desiredAt))
      throw new Error("La scadenza non può essere prima della data desiderata.")
    if (sending && desiredAt && !meetsNotice(desiredAt))
      throw new Error("Scegli una data desiderata ad almeno 3 giorni da oggi: PoliNetwork deve poterla valutare.")
    return parseForm(promotionContentSchema, {
      title: value.title,
      text: value.text,
      link: value.link.trim() || null,
      poster: value.poster,
      targets: chosen.flatMap((result) => (result.target ? [result.target] : [])),
      desiredAt: desiredAt ?? "",
      deadlineAt,
      noteForReviewers: value.noteForReviewers,
    })
  }
  /** Sends a command with the revision known, and once more with the new one if only a comment made it stale. */
  async function command(action: { action: "save"; content: PromotionContent } | { action: "submit" }) {
    const known = state.current
    const used = await sendWithFreshRevision({
      // Only a draft or a promotion sent back is edited here: neither is scheduled.
      started: { status: known.status, scheduledAt: null, content: known.content },
      revision: known.revision,
      read: () => load({ data: { id: promotionId } }),
      send: (revision) => change({ data: parseForm(promotionCommandSchema, { ...action, id: promotionId, revision }) }),
    })
    // Both commands raise the revision by one.
    state.current =
      action.action === "save"
        ? { ...known, revision: used + 1, content: action.content }
        : { ...known, revision: used + 1, status: "submitted" }
  }
  async function persist(next: PromotionContent) {
    if (!state.current.created) {
      await create({
        data: parseForm(promotionCreateSchema, {
          id: promotionId,
          associationId,
          content: next,
          eventId,
        }),
      })
      state.current = { created: true, revision: 0, status: "draft", content: next }
      setCreated(true)
      return
    }
    await command({ action: "save", content: next })
  }
  async function finish(done: string) {
    let refreshed = true
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      refreshed = false
    }
    onClose()
    if (refreshed) appToast.success(done)
    else appToast.warning(`${done} Non è stato possibile aggiornare la pagina: ricaricala senza ripetere l’operazione.`)
    if (!saved)
      await router.navigate({
        to: "/dashboard/associations/promotions/$promotionId",
        params: { promotionId },
      })
  }
  async function send() {
    if (overBalance) throw new Error("Il costo stimato supera i crediti disponibili: togli qualche destinatario.")
    await persist(content(true))
    try {
      await command({ action: "submit" })
    } catch (error) {
      console.error(error)
      // The save went through: the page behind reloads, so it lists the new draft or holds its new revision, and the
      // dialog stays open with the refusal.
      try {
        await router.invalidate({ sync: true })
      } catch (reloadError) {
        console.error(reloadError)
      }
      throw error
    }
    await finish("Richiesta inviata a PoliNetwork.")
  }
  async function saveDraft() {
    await persist(content(false))
    await finish("Bozza salvata.")
  }
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description="Il messaggio che PoliNetwork pubblicherà nei canali e nei gruppi scelti, dopo averlo approvato. Date e ore sono quelle italiane."
      noun="richiesta"
      locale="it"
      size="lg"
      dirty={dirty}
      canSubmit={!uploading && !savingDraft && !tooLong && !overBalance}
      submitLabel={canSend ? "Invia a PoliNetwork" : "Salva bozza"}
      // Sending is final: the page asks for a confirmation, so Enter in a field must not do it.
      submitOnEnter={false}
      error={draftError ?? undefined}
      footerStart={
        canSend ? (
          <Button
            variant="outline"
            disabled={uploading || savingDraft || submitting || tooLong}
            onClick={async () => {
              setDraftError(null)
              setSavingDraft(true)
              try {
                await saveDraft()
              } catch (error) {
                console.error(error)
                setDraftError(error instanceof Error ? error.message : "Impossibile salvare la bozza.")
              } finally {
                setSavingDraft(false)
              }
            }}
          >
            {savingDraft ? "Salvataggio…" : "Salva bozza"}
          </Button>
        ) : (
          <span className="text-sm text-(--pn-fg-muted)">Solo un responsabile può inviare</span>
        )
      }
      notice={
        cut || afterStart || overBalance ? (
          <div className="space-y-2">
            {cut && (
              <InlineAlert tone="warning">
                La descrizione dell’evento superava il limite del messaggio ed è stata accorciata: rileggi il testo
                prima di inviarlo.
              </InlineAlert>
            )}
            {afterStart && eventStartsAt && (
              <InlineAlert tone="warning">
                La data desiderata è dopo l’inizio dell’evento ({formatMoment(eventStartsAt)}): il messaggio uscirebbe a
                evento già iniziato.
              </InlineAlert>
            )}
            {overBalance && (
              <InlineAlert tone="warning">
                Il costo stimato supera i crediti disponibili, quindi la richiesta non si può inviare: vedi il costo
                sotto Destinatari. Puoi salvarla come bozza.
              </InlineAlert>
            )}
          </div>
        ) : undefined
      }
      onSubmit={async () => {
        setDraftError(null)
        await submission(canSend ? send : saveDraft)
      }}
    >
      <fieldset disabled={savingDraft || submitting} className="contents">
        {associations.length > 1 && (
          <FormField htmlFor={`${formId}-association`} label="Associazione">
            <SelectField
              id={`${formId}-association`}
              value={associationId}
              options={associations.map(({ id, name }) => ({ value: id, label: name }))}
              onChange={setAssociationId}
              disabled={created || savingDraft || submitting}
            />
          </FormField>
        )}
        <TextField
          label="Titolo"
          value={value.title}
          onChange={(next) => set("title", next)}
          maxLength={PROMOTION_TITLE_MAX}
          hint="Per riconoscere la richiesta: non viene pubblicato."
        />
        <TextField
          label="Testo"
          value={value.text}
          onChange={(next) => set("text", next)}
          multiline
          maxLength={PROMOTION_TEXT_MAX}
          hint={`${delivered}/${limit} caratteri${delivered > length ? ", link compreso" : ""}. ${
            value.poster
              ? "Con la locandina il testo diventa la didascalia della foto, che Telegram limita a 1024 caratteri."
              : "Il messaggio così come sarà pubblicato."
          }`}
          error={
            tooLong
              ? value.poster
                ? `${length}/${limit} caratteri: con la locandina il testo diventa la didascalia della foto, che Telegram limita a ${PROMOTION_CAPTION_MAX} caratteri. Accorcialo o togli la locandina.`
                : `${length}/${limit} caratteri: accorcia il testo.`
              : tooLongWithLink
                ? `${delivered}/${limit} caratteri, link compreso: per inviare la richiesta accorcia il testo${value.poster ? " o togli la locandina" : ""}.`
                : undefined
          }
        />
        <TextField
          label="Link (facoltativo)"
          type="url"
          value={value.link}
          onChange={(next) => set("link", next)}
          maxLength={2048}
          hint="La pagina dell’iniziativa o delle iscrizioni."
        />
        <FormField
          htmlFor={`${formId}-poster`}
          label="Locandina (facoltativa)"
          hint={
            value.poster
              ? `Locandina caricata. Con la locandina il testo è al massimo ${PROMOTION_CAPTION_MAX} caratteri.`
              : `PNG o JPEG, al massimo 5 MB. Con la locandina il testo è al massimo ${PROMOTION_CAPTION_MAX} caratteri.`
          }
          error={uploadError}
        >
          <div className="flex flex-wrap items-center gap-3">
            {value.poster && (
              <PortalMedia
                url={value.poster}
                alt=""
                label="Mostra locandina"
                className="h-16 w-20 rounded-md"
                imageClassName="object-contain"
                reveal={false}
              />
            )}
            <FileButton
              id={`${formId}-poster`}
              file={null}
              locale="it"
              accept="image/png,image/jpeg"
              label={uploading ? "Caricamento…" : value.poster ? "Sostituisci" : "Scegli un file"}
              invalid={!!uploadError}
              onChange={async (file) => {
                if (!file || uploading) return
                setUploadError("")
                setUploading(true)
                try {
                  if (file.size > POSTER_MAX_BYTES) throw new Error("La locandina non può superare 5 MB")
                  const data = new FormData()
                  data.set("associationId", associationId)
                  data.set("file", file)
                  set("poster", (await upload({ data })).url)
                } catch (error) {
                  console.error(error)
                  setUploadError(error instanceof Error ? error.message : "Caricamento non riuscito")
                } finally {
                  setUploading(false)
                }
              }}
            />
            {value.poster && (
              <Button
                variant="outline"
                size="sm"
                className={buttonTones.dangerOutline}
                disabled={uploading}
                onClick={() => set("poster", null)}
              >
                Togli locandina
              </Button>
            )}
          </div>
        </FormField>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Destinatari</legend>
          <p className="text-sm text-(--pn-fg-muted)">
            I canali e i gruppi in cui pubblicare. PoliNetwork conferma i gruppi quando approva e può cambiarli; due
            promozioni nello stesso gruppo devono distare almeno 15 giorni.
          </p>
          <ul className="space-y-3">
            {rows.map((row, index) => (
              <TargetRow
                key={row.key}
                associationId={associationId}
                number={index + 1}
                value={row.draft}
                taken={
                  new Set(
                    rows.flatMap((other) =>
                      other.key !== row.key && namesGroups(other.draft.kind) ? other.draft.groups.map(groupKey) : []
                    )
                  )
                }
                full={chosenInRequest.length >= MAX_PROMOTION_GROUPS}
                onChange={(draft) =>
                  setRows(rows.map((other) => (other.key === row.key ? { ...other, draft } : other)))
                }
                onRemove={() => setRows(rows.filter((other) => other.key !== row.key))}
                onExamCourses={examLookup.remember}
              />
            ))}
          </ul>
          <Button
            variant="outline"
            className={cn(rows.length >= MAX_PROMOTION_TARGETS && "hidden")}
            onClick={() => setRows([...rows, { key: crypto.randomUUID(), draft: EMPTY_TARGET }])}
          >
            <Plus data-icon="inline-start" aria-hidden />
            Aggiungi destinatario
          </Button>
          <CostEstimate context={credit} rows={priced} exams={examLookup} />
        </fieldset>
        <div ref={desiredFields}>
          <MomentFields label="Data desiderata" timeLabel="Ora (Italia)" value={desired} onChange={setDesired} />
        </div>
        <p className="-mt-2 text-sm text-(--pn-fg-muted)">
          Almeno 3 giorni dopo l’invio, perché PoliNetwork possa valutarla.
        </p>
        <FreeDateNotice
          associationId={associationId}
          groups={chosenInRequest}
          at={desiredAt}
          onUse={(at) => {
            setDesired(romeParts(at))
            // The notice goes away with its button: the keyboard goes on from the date it changed.
            desiredFields.current?.querySelector<HTMLElement>("button, input")?.focus()
          }}
        />
        <MomentFields
          label="Scadenza (facoltativa)"
          timeLabel="Ora (Italia)"
          value={deadline}
          onChange={setDeadline}
          optional
        />
        <TextField
          label="Note per PoliNetwork (facoltative)"
          value={value.noteForReviewers}
          onChange={(next) => set("noteForReviewers", next)}
          multiline
          maxLength={1000}
          hint="Non vengono pubblicate."
        />
      </fieldset>
    </FormDialog>
  )
}
