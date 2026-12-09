import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CalendarDays } from "lucide-react"
import { useEffect, useId, useState } from "react"

import {
  checkboxControl,
  ConfirmDialog,
  DataTable,
  DateField,
  EmptyState,
  fieldControl,
  FileButton,
  FormDialog,
  FormField,
  InlineAlert,
  KeyValueList,
  RecordHeader,
  SegmentedControl,
  StatusBadge,
  type DataTableColumn,
  type StatusTone,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

import { changePortalEvent, createPortalEvent, uploadPortalPoster } from "./event.functions"
import { formatMoment, romeMoment, romeParts, romeTimeExists } from "./portal-dates"
import { parseForm } from "./portal-form"
import { reviewPortalEvent } from "./portal-review.functions"
import { panelClass, TextField } from "./portal-ui"
import {
  type CalendarEvent,
  type EventCommand,
  eventCommandSchema,
  type EventContent,
  eventContentSchema,
  eventCreateSchema,
  type EventStatus,
  isEventOperatorAction,
  POSTER_MAX_BYTES,
} from "./portal.contract"
import { getPortalDirectory } from "./portal.functions"

type Action = EventCommand extends infer T ? (T extends EventCommand ? Omit<T, "id" | "revision"> : never) : never
type Association = { id: string; name: string }

export const eventStatusLabel = {
  draft: "Bozza",
  submitted: "In revisione",
  changes_requested: "Modifiche richieste",
  approved: "Approvato",
  rejected: "Respinto",
  cancelled: "Annullato",
} satisfies Record<EventStatus, string>
const statusTone = {
  draft: "neutral",
  submitted: "brand",
  changes_requested: "warning",
  approved: "success",
  rejected: "danger",
  cancelled: "neutral",
} satisfies Record<EventStatus, StatusTone>

export function EventStatusBadge({ status }: { status: EventStatus }) {
  return <StatusBadge tone={statusTone[status]}>{eventStatusLabel[status]}</StatusBadge>
}

const untitled = (e: CalendarEvent) => e.content.title || "Evento senza titolo"
const place = (c: EventContent) => (c.online ? `Online${c.venue ? ` · ${c.venue}` : ""}` : c.venue)

export const EMPTY_EVENT: EventContent = {
  title: "",
  descriptionIt: "",
  descriptionEn: "",
  startsAt: null,
  endsAt: null,
  online: false,
  venue: "",
  link: "",
  poster: null,
  coOrganizerIds: [],
}

/** Co-organizers: other active associations, never the owner, at most ten. */
function CoOrganizerField({
  options,
  value,
  onChange,
}: {
  options: Association[]
  value: string[]
  onChange: (value: string[]) => void
}) {
  const id = useId()
  const [query, setQuery] = useState("")
  const shown = options.filter(
    (o) => value.includes(o.id) || o.name.toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it"))
  )
  const full = value.length >= 10
  // A group of checkboxes: the legend names it, and the search field, when there is one, has its own label.
  return (
    <fieldset className="space-y-2" aria-describedby={`${id}-hint`}>
      <legend className="text-sm font-medium">Co-organizzatori (facoltativi)</legend>
      <p id={`${id}-hint`} className="text-sm text-(--pn-fg-muted)">
        I loro referenti vedono l’evento senza poterlo modificare. Al massimo 10.
      </p>
      <div className="space-y-2">
        {options.length > 8 && (
          <Input
            type="search"
            aria-label="Cerca un’associazione"
            className={fieldControl}
            placeholder="Cerca un’associazione…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        )}
        {options.length === 0 ? (
          <p className="text-sm text-(--pn-fg-muted)">Non ci sono altre associazioni attive da scegliere.</p>
        ) : (
          <ul className="max-h-52 space-y-1 overflow-y-auto rounded-lg border border-(--pn-line) p-2">
            {shown.map((o) => {
              const checked = value.includes(o.id)
              return (
                <li key={o.id}>
                  <label className="flex items-center gap-2.5 rounded-md px-1.5 py-1 text-[14px]">
                    <Checkbox
                      checked={checked}
                      disabled={!checked && full}
                      onCheckedChange={(next) =>
                        onChange(next === true ? [...value, o.id] : value.filter((v) => v !== o.id))
                      }
                      className={checkboxControl}
                    />
                    <span>{o.name}</span>
                  </label>
                </li>
              )
            })}
            {shown.length === 0 && <li className="px-1.5 py-1 text-sm text-(--pn-fg-muted)">Nessun risultato.</li>}
          </ul>
        )}
      </div>
    </fieldset>
  )
}

/** A Rome day and time, edited as two fields. `optional`: it can be removed altogether. */
function MomentFields({
  label,
  timeLabel,
  value,
  onChange,
  optional = false,
}: {
  label: string
  timeLabel: string
  value: { day: string; time: string }
  onChange: (value: { day: string; time: string }) => void
  optional?: boolean
}) {
  const id = useId()
  return (
    <div className="grid items-end gap-4 sm:grid-cols-[2fr_1fr_auto]">
      <FormField htmlFor={`${id}-day`} label={label}>
        <DateField
          id={`${id}-day`}
          value={value.day}
          onChange={(day) => onChange({ ...value, day })}
          locale="it"
          pastYears={0}
          futureYears={2}
        />
      </FormField>
      <FormField htmlFor={`${id}-time`} label={timeLabel}>
        <Input
          id={`${id}-time`}
          type="time"
          className={fieldControl}
          value={value.time}
          onChange={(e) => onChange({ ...value, time: e.target.value })}
        />
      </FormField>
      {optional && (value.day || value.time) ? (
        <Button variant="outline" onClick={() => onChange({ day: "", time: "" })}>
          Togli
        </Button>
      ) : (
        <span aria-hidden className="hidden sm:block" />
      )}
    </div>
  )
}

/** A day and time entered together, or neither; never one guessed from the other, nor one that Rome skips. */
function momentError(name: string, value: { day: string; time: string }) {
  if (value.day && !value.time) return `Indica anche l’ora di ${name}.`
  if (!value.day && value.time) return `Indica anche il giorno di ${name}.`
  if (value.day && !romeTimeExists(value.day, value.time))
    return `L’ora di ${name} non esiste in Italia quel giorno, per il passaggio all’ora legale: scegline un’altra.`
  return null
}

/** The instant the fields name, or the stored one when they still show it: a seconds or DST detail is never lost. */
function momentFrom(stored: string | null, value: { day: string; time: string }) {
  const shown = romeParts(stored)
  return stored && shown.day === value.day && shown.time === value.time ? stored : romeMoment(value.day, value.time)
}

/** Runs a dialog's submission and says while it runs, so its fields stay as they were sent. */
function useSubmission() {
  const [submitting, setSubmitting] = useState(false)
  const submit = async (send: () => Promise<void>) => {
    setSubmitting(true)
    try {
      await send()
    } finally {
      setSubmitting(false)
    }
  }
  return [submitting, submit] as const
}

/** Creates or edits an event's content. `approved`: saving sends it back to PoliNetwork, so the dialog says so. */
function EventDialog({
  title,
  associationId,
  initial,
  known,
  approved = false,
  onClose,
  onSave,
}: {
  title: string
  associationId: string
  initial: EventContent
  /** The co-organizers already chosen, named even if the directory no longer lists them. */
  known: Association[]
  approved?: boolean
  onClose: () => void
  onSave: (content: EventContent) => Promise<void>
}) {
  const id = useId()
  const upload = useServerFn(uploadPortalPoster)
  const loadDirectory = useServerFn(getPortalDirectory)
  const [value, setValue] = useState(initial)
  const [start, setStart] = useState(() => romeParts(initial.startsAt))
  const [end, setEnd] = useState(() => romeParts(initial.endsAt))
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const [directory, setDirectory] = useState<Association[] | null>(null)
  const [directoryError, setDirectoryError] = useState(false)
  const [submitting, submission] = useSubmission()
  useEffect(() => {
    let live = true
    loadDirectory()
      .then((list) => {
        if (live) setDirectory(list.map(({ id, name }) => ({ id, name })))
      })
      .catch((error) => {
        console.error(error)
        if (live) setDirectoryError(true)
      })
    return () => {
      live = false
    }
  }, [loadDirectory])
  const set = <K extends keyof EventContent>(key: K, next: EventContent[K]) =>
    setValue((current) => ({ ...current, [key]: next }))
  // A co-organizer the directory no longer lists stays while chosen, to be removed, but is not offered again.
  const kept = known.filter((k) => value.coOrganizerIds.includes(k.id) && !directory?.some((d) => d.id === k.id))
  const options = [...kept, ...(directory ?? [])]
    .filter((o) => o.id !== associationId)
    .sort((a, b) => a.name.localeCompare(b.name, "it"))
  const dirty =
    JSON.stringify(value) !== JSON.stringify(initial) ||
    JSON.stringify(start) !== JSON.stringify(romeParts(initial.startsAt)) ||
    JSON.stringify(end) !== JSON.stringify(romeParts(initial.endsAt))
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description="L’evento compare nel calendario del sito solo dopo l’approvazione di PoliNetwork. Date e ore sono quelle italiane."
      noun="evento"
      locale="it"
      size="lg"
      dirty={dirty}
      canSubmit={!uploading}
      submitLabel={approved ? "Salva e invia a PoliNetwork" : "Salva"}
      notice={
        approved ? (
          <InlineAlert tone="warning">
            L’evento è già approvato: salvando le modifiche torna in revisione e sparisce dal sito finché PoliNetwork
            non lo approva di nuovo.
          </InlineAlert>
        ) : undefined
      }
      onSubmit={() =>
        submission(() => {
          const invalid = momentError("inizio", start) ?? momentError("fine", end)
          if (invalid) throw new Error(invalid)
          return onSave(
            parseForm(eventContentSchema, {
              ...value,
              startsAt: momentFrom(initial.startsAt, start),
              endsAt: momentFrom(initial.endsAt, end),
            })
          )
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        <TextField label="Titolo" value={value.title} onChange={(v) => set("title", v)} maxLength={200} />
        <TextField
          label="Descrizione italiana"
          value={value.descriptionIt}
          onChange={(v) => set("descriptionIt", v)}
          multiline
          maxLength={5000}
        />
        <TextField
          label="Descrizione inglese"
          value={value.descriptionEn}
          onChange={(v) => set("descriptionEn", v)}
          multiline
          maxLength={5000}
        />
        <MomentFields label="Inizio" timeLabel="Ora di inizio (Italia)" value={start} onChange={setStart} />
        <MomentFields
          label="Fine (facoltativa)"
          timeLabel="Ora di fine (Italia)"
          value={end}
          onChange={setEnd}
          optional
        />
        <label className="flex items-start gap-2.5 text-[14px]">
          <Checkbox
            checked={value.online}
            onCheckedChange={(checked) => set("online", checked === true)}
            className={checkboxControl}
          />
          <span className="font-medium">Evento online</span>
        </label>
        <TextField
          label={value.online ? "Luogo (facoltativo)" : "Luogo"}
          value={value.venue}
          onChange={(v) => set("venue", v)}
          maxLength={300}
          hint="Ad esempio “Aula 3.1.2, edificio 3, Milano Leonardo”."
        />
        <TextField
          label="Link (facoltativo)"
          type="url"
          value={value.link}
          onChange={(v) => set("link", v)}
          maxLength={2048}
          hint="La pagina dell’evento o delle iscrizioni."
        />
        <FormField
          htmlFor={`${id}-poster`}
          label="Locandina (facoltativa)"
          hint={value.poster ? "Locandina caricata. Puoi sostituirla o toglierla." : "PNG o JPEG, al massimo 5 MB."}
          error={uploadError}
        >
          <div className="flex flex-wrap items-center gap-3">
            {value.poster && (
              <img src={value.poster} alt="" referrerPolicy="no-referrer" className="h-16 rounded-md object-contain" />
            )}
            <FileButton
              id={`${id}-poster`}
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
              <Button variant="ghost" size="sm" disabled={uploading} onClick={() => set("poster", null)}>
                Togli locandina
              </Button>
            )}
          </div>
        </FormField>
        {directoryError && !kept.length ? (
          <InlineAlert tone="warning">
            Non è stato possibile caricare l’elenco delle associazioni: chiudi e riapri per scegliere i
            co-organizzatori.
          </InlineAlert>
        ) : (
          <CoOrganizerField
            options={options}
            value={value.coOrganizerIds}
            onChange={(ids) => set("coOrganizerIds", ids)}
          />
        )}
      </fieldset>
    </FormDialog>
  )
}

/** The association's events, its own and those it co-organizes, in its Eventi tab. */
export function EventsTab({
  associationId,
  events,
  canCreate,
}: {
  associationId: string
  events: CalendarEvent[]
  canCreate: boolean
}) {
  const router = useRouter()
  const create = useServerFn(createPortalEvent)
  // A fresh ID per dialog: a retry after an uncertain failure finds the event the first attempt made.
  const [creating, setCreating] = useState<string | null>(null)
  return (
    <section className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-medium">Eventi</h2>
        {canCreate && <Button onClick={() => setCreating(crypto.randomUUID())}>Nuovo evento</Button>}
      </div>
      <p className="text-sm text-(--pn-fg-muted)">
        Gli eventi approvati da PoliNetwork compaiono nel calendario del sito. Gli eventi co-organizzati con altre
        associazioni si possono leggere ma non modificare.
      </p>
      {events.length === 0 ? (
        <p className="text-sm text-(--pn-fg-muted)">Non ci sono ancora eventi.</p>
      ) : (
        <ul className="divide-y divide-(--pn-line)">
          {events.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <Link
                  to="/dashboard/associations/events/$eventId"
                  params={{ eventId: e.id }}
                  className="font-medium underline"
                >
                  {untitled(e)}
                </Link>
                <p className="text-sm text-(--pn-fg-muted)">
                  {e.content.startsAt ? formatMoment(e.content.startsAt) : "Data da scegliere"}
                  {place(e.content) ? ` · ${place(e.content)}` : ""}
                </p>
                {e.associationId !== associationId && (
                  <p className="text-sm text-(--pn-fg-muted)">Co-organizzato, proposto da {e.associationName}</p>
                )}
              </div>
              <EventStatusBadge status={e.status} />
            </li>
          ))}
        </ul>
      )}
      {creating && (
        <EventDialog
          title="Nuovo evento"
          associationId={associationId}
          initial={EMPTY_EVENT}
          known={[]}
          onClose={() => setCreating(null)}
          onSave={async (content) => {
            const data = parseForm(eventCreateSchema, { id: creating, associationId, content })
            const { id } = await create({ data })
            setCreating(null)
            appToast.success("Bozza salvata.")
            await router.navigate({ to: "/dashboard/associations/events/$eventId", params: { eventId: id } })
          }}
        />
      )}
    </section>
  )
}

/** A note to go with a command; `required` where the backend needs one. */
function NoteDialog({
  title,
  description,
  label,
  required,
  danger,
  onClose,
  onSubmit,
}: {
  title: string
  description: string
  label: string
  required: boolean
  danger?: boolean
  onClose: () => void
  onSubmit: (note: string) => Promise<void>
}) {
  const [note, setNote] = useState("")
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={title}
      description={description}
      noun="nota"
      locale="it"
      dirty={!!note}
      submitLabel={label}
      tone={danger ? "danger" : undefined}
      canSubmit={!required || !!note.trim()}
      onSubmit={() => submission(() => onSubmit(note))}
    >
      <fieldset disabled={submitting} className="contents">
        <TextField
          label={required ? "Motivazione" : "Nota (facoltativa)"}
          value={note}
          onChange={setNote}
          multiline
          maxLength={4000}
        />
      </fieldset>
    </FormDialog>
  )
}

function CommentDialog({
  operator,
  onClose,
  onSubmit,
}: {
  operator: boolean
  onClose: () => void
  onSubmit: (note: string, internal: boolean) => Promise<void>
}) {
  const [note, setNote] = useState("")
  const [internal, setInternal] = useState(false)
  const [submitting, submission] = useSubmission()
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title="Commenta l’evento"
      description={
        operator
          ? "Il commento è visibile ai referenti dell’associazione. Arriva per email a chi ha creato l’evento e a chi l’ha inviato, salvo le note interne."
          : "Il commento è visibile a PoliNetwork e agli altri referenti dell’associazione."
      }
      noun="commento"
      locale="it"
      dirty={!!note}
      submitLabel="Aggiungi commento"
      canSubmit={!!note.trim()}
      onSubmit={() => submission(() => onSubmit(note, operator && internal))}
    >
      <fieldset disabled={submitting} className="contents">
        <TextField label="Commento" value={note} onChange={setNote} multiline maxLength={4000} />
        {operator && (
          <label className="flex items-start gap-2.5 text-[14px]">
            <Checkbox checked={internal} onCheckedChange={(v) => setInternal(v === true)} className={checkboxControl} />
            <span className="flex flex-col gap-0.5">
              <span className="font-medium">Nota interna</span>
              <span className="text-[13px] text-(--pn-fg-muted)">Visibile solo al Direttivo, senza email.</span>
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
  | {
      kind: "note"
      title: string
      description: string
      label: string
      required: boolean
      danger?: boolean
      done: string
      action: (note: string) => Action
    }

/** One event: content, status, history, and the actions the backend's `can*` flags open to this viewer. */
export function EventPage({ event: e }: { event: CalendarEvent }) {
  const router = useRouter()
  const change = useServerFn(changePortalEvent)
  const review = useServerFn(reviewPortalEvent)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  // Approvers come from the queue; co-organizers can't open the owner association, so they go back to their list.
  const leave = () =>
    e.operator
      ? router.navigate({ to: "/dashboard/associations/events" })
      : e.coOrganizer
        ? router.navigate({ to: "/dashboard/associations" })
        : router.navigate({ to: "/dashboard/associations/$id", params: { id: e.associationId } })
  async function send(action: Action) {
    const data = parseForm(eventCommandSchema, { ...action, id: e.id, revision: e.revision })
    // An approver's decisions, and what they cancel, delete or note, go through the approver's function.
    if (isEventOperatorAction(action.action) || (e.operator && ["cancel", "delete", "comment"].includes(action.action)))
      await review({ data })
    else await change({ data })
  }
  async function run(action: Action, done: string) {
    await send(action)
    try {
      await router.invalidate({ sync: true })
      if (router.state.matches.some((match) => match.status === "error" || match.status === "notFound"))
        throw new Error("Impossibile ricaricare l’evento.")
    } catch (error) {
      console.error(error)
      appToast.warning(
        "La modifica è salvata, ma la pagina non si è aggiornata. Ricaricala senza ripetere l’operazione."
      )
      return
    }
    appToast.success(done)
  }
  const c = e.content
  const decide = e.operator && e.status === "submitted"
  return (
    <>
      {e.operator ? (
        <PageBar
          back={{ label: "Eventi", link: { to: "/dashboard/associations/events" } }}
          crumb={e.associationName}
          context="Evento"
        />
      ) : e.coOrganizer ? (
        <PageBar
          back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }}
          crumb={e.associationName}
          context="Evento"
        />
      ) : (
        <PageBar
          back={{
            label: e.associationName,
            link: { to: "/dashboard/associations/$id", params: { id: e.associationId } },
          }}
          crumb={e.associationName}
          context="Evento"
        />
      )}
      <PageContent width="record">
        <div className="space-y-6">
          <RecordHeader
            title={c.title || "Evento senza titolo"}
            badge={<EventStatusBadge status={e.status} />}
            meta={`${e.associationName} · proposto da ${e.createdByName}`}
            actions={
              <>
                {e.canEdit && <Button onClick={() => setDialog({ kind: "edit" })}>Modifica</Button>}
                {e.canSubmit && (
                  <ConfirmDialog
                    title="Inviare l’evento a PoliNetwork?"
                    description="Non si potrà modificare finché PoliNetwork non lo esamina, a meno di ritirarlo."
                    confirmLabel="Invia evento"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() => run({ action: "submit" }, "Evento inviato.")}
                    trigger={<Button variant={e.canEdit ? "outline" : "default"}>Invia a PoliNetwork</Button>}
                  />
                )}
                {e.canWithdraw && (
                  <ConfirmDialog
                    title="Ritirare l’evento?"
                    description="L’evento torna in bozza e PoliNetwork non lo esamina finché non lo invii di nuovo."
                    confirmLabel="Ritira evento"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() => run({ action: "withdraw" }, "Evento ritirato.")}
                    trigger={<Button variant="outline">Ritira</Button>}
                  />
                )}
              </>
            }
          />
          {e.coOrganizer && (
            <InlineAlert tone="info">
              La tua associazione co-organizza questo evento: puoi leggerlo, ma lo gestisce {e.associationName}.
            </InlineAlert>
          )}
          {e.status === "changes_requested" && e.canEdit && (
            <InlineAlert tone="warning">
              PoliNetwork ha chiesto delle modifiche: le trovi nello storico.{" "}
              {e.canSubmit
                ? "Aggiorna l’evento e invialo di nuovo."
                : "Aggiorna l’evento: un responsabile potrà poi inviarlo di nuovo."}
            </InlineAlert>
          )}
          {e.status === "cancelled" && (
            <InlineAlert tone="neutral">
              L’evento è annullato: finché non è finito, il calendario del sito lo mostra segnato come “Annullato”.
            </InlineAlert>
          )}
          {decide && (
            <section className={panelClass} aria-label="Decisione">
              <h2 className="font-medium">Decisione di PoliNetwork</h2>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={() =>
                    setDialog({
                      kind: "note",
                      title: "Approva l’evento",
                      description:
                        "L’evento compare subito nel calendario del sito, se l’associazione ha un profilo pubblicato.",
                      label: "Approva",
                      required: false,
                      done: "Evento approvato.",
                      action: (note) => ({ action: "approve", note }),
                    })
                  }
                >
                  Approva
                </Button>
                <Button
                  variant="outline"
                  onClick={() =>
                    setDialog({
                      kind: "note",
                      title: "Chiedi modifiche",
                      description: "I referenti ricevono la motivazione e possono aggiornare l’evento.",
                      label: "Chiedi modifiche",
                      required: true,
                      done: "Modifiche richieste.",
                      action: (note) => ({ action: "changes", note }),
                    })
                  }
                >
                  Chiedi modifiche
                </Button>
                <Button
                  variant="outline"
                  className="text-(--pn-danger-fg)"
                  onClick={() =>
                    setDialog({
                      kind: "note",
                      title: "Respingi l’evento",
                      description: "L’evento non sarà pubblicato. I referenti ricevono la motivazione.",
                      label: "Respingi",
                      required: true,
                      danger: true,
                      done: "Evento respinto.",
                      action: (note) => ({ action: "reject", note }),
                    })
                  }
                >
                  Respingi
                </Button>
              </div>
            </section>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
            <section className={panelClass} aria-label="Descrizione">
              <h2 className="font-medium">Descrizione</h2>
              {c.poster && (
                <img
                  src={c.poster}
                  alt="Locandina"
                  referrerPolicy="no-referrer"
                  className="max-h-64 rounded-lg object-contain"
                />
              )}
              <p className="text-xs font-medium text-(--pn-fg-muted)">IT</p>
              <p className="text-sm whitespace-pre-wrap">{c.descriptionIt || "—"}</p>
              <p className="text-xs font-medium text-(--pn-fg-muted)">EN</p>
              <p className="text-sm whitespace-pre-wrap" lang="en">
                {c.descriptionEn || "—"}
              </p>
            </section>
            <section className={panelClass} aria-label="Dettagli">
              <h2 className="font-medium">Dettagli</h2>
              <KeyValueList
                items={[
                  { key: "Inizio", value: c.startsAt ? formatMoment(c.startsAt) : "—" },
                  { key: "Fine", value: c.endsAt ? formatMoment(c.endsAt) : "—" },
                  { key: "Luogo", value: place(c) || "—" },
                  {
                    key: "Link",
                    value: c.link ? (
                      <a href={c.link} target="_blank" rel="noreferrer" className="break-all underline">
                        {c.link}
                      </a>
                    ) : (
                      "—"
                    ),
                  },
                  {
                    key: "Co-organizzatori",
                    value: e.coOrganizers.length ? e.coOrganizers.map((o) => o.name).join(", ") : "—",
                  },
                ]}
              />
            </section>
          </div>
          <section className={panelClass} aria-label="Storico">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-medium">Storico e commenti</h2>
              {e.canComment && (
                <Button variant="outline" onClick={() => setDialog({ kind: "comment" })}>
                  Commenta
                </Button>
              )}
            </div>
            <ol className="space-y-3">
              {[...e.transitions].reverse().map((t) => (
                <li key={t.id} className="border-t border-(--pn-line) pt-3 text-sm">
                  <p className="font-medium">
                    {t.kind === "comment"
                      ? t.internal
                        ? "Nota interna del Direttivo"
                        : "Commento"
                      : t.to
                        ? t.from
                          ? `${eventStatusLabel[t.from]} → ${eventStatusLabel[t.to]}`
                          : "Evento creato"
                        : t.kind === "deleted"
                          ? "Evento eliminato"
                          : ""}
                  </p>
                  <p className="text-(--pn-fg-muted)">
                    {t.actorName} · {formatMoment(t.at)}
                  </p>
                  {t.note && <p className="whitespace-pre-wrap">{t.note}</p>}
                </li>
              ))}
            </ol>
          </section>
          {(e.canCancel || e.canDelete) && (
            <section className={panelClass} aria-label="Annulla o elimina">
              <h2 className="font-medium">Annulla o elimina</h2>
              <p className="text-sm text-(--pn-fg-muted)">
                Un evento annullato resta nel calendario del sito, segnato come “Annullato”, finché non è finito. Un
                evento eliminato sparisce dal sito e dalla dashboard per tutti.
              </p>
              <div className="flex flex-wrap gap-2">
                {e.canCancel && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDialog({
                        kind: "note",
                        title: "Annullare l’evento?",
                        description:
                          "Finché non è finito, l’evento resta nel calendario del sito segnato come “Annullato”. Non si può riattivare.",
                        label: "Annulla evento",
                        required: false,
                        danger: true,
                        done: "Evento annullato.",
                        action: (note) => ({ action: "cancel", note }),
                      })
                    }
                  >
                    Annulla evento
                  </Button>
                )}
                {e.canDelete && (
                  <Button
                    variant="outline"
                    className="text-(--pn-danger-fg)"
                    onClick={() =>
                      setDialog({
                        kind: "note",
                        title: "Eliminare l’evento?",
                        description:
                          "L’evento sparisce dal sito e dalla dashboard, anche per PoliNetwork e i co-organizzatori. Non si può recuperare.",
                        label: "Elimina evento",
                        required: false,
                        danger: true,
                        done: "Evento eliminato.",
                        action: (note) => ({ action: "delete", note }),
                      })
                    }
                  >
                    Elimina evento
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>
      </PageContent>
      {dialog?.kind === "edit" && (
        <EventDialog
          title="Modifica l’evento"
          associationId={e.associationId}
          initial={c}
          known={e.coOrganizers}
          approved={e.status === "approved"}
          onClose={() => setDialog(null)}
          onSave={async (content) => {
            await run(
              { action: "save", content },
              e.status === "approved" ? "Evento salvato e inviato a PoliNetwork." : "Evento salvato."
            )
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === "note" && (
        <NoteDialog
          {...dialog}
          onClose={() => setDialog(null)}
          onSubmit={async (note) => {
            const action = dialog.action(note)
            if (action.action === "delete") {
              // The event is gone: there is nothing to reload, so leave the page.
              await send(action)
              setDialog(null)
              appToast.success(dialog.done)
              await leave()
              return
            }
            await run(action, dialog.done)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === "comment" && (
        <CommentDialog
          operator={e.operator}
          onClose={() => setDialog(null)}
          onSubmit={async (note, internal) => {
            await run({ action: "comment", note, internal }, "Commento aggiunto.")
            setDialog(null)
          }}
        />
      )}
    </>
  )
}

const queueStatuses: (EventStatus | "all")[] = [
  "submitted",
  "changes_requested",
  "approved",
  "draft",
  "rejected",
  "cancelled",
  "all",
]

/** Approvers' queue: every association's events in one status (by default those waiting), soonest first. */
export function EventQueue({ events, status }: { events: CalendarEvent[]; status: EventStatus | "all" }) {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const rows = events.filter((e) =>
    `${e.content.title} ${e.associationName}`.toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it"))
  )
  const columns: DataTableColumn<CalendarEvent>[] = [
    {
      id: "title",
      label: "Evento",
      fill: true,
      mobile: "main",
      cell: (e) => (
        <span className="flex flex-col">
          <span className="truncate font-medium">{untitled(e)}</span>
          <span className="truncate text-xs text-(--pn-fg-muted)">{e.associationName}</span>
        </span>
      ),
    },
    {
      id: "date",
      label: "Inizio",
      priority: 1,
      minWidth: 170,
      cell: (e) => (e.content.startsAt ? formatMoment(e.content.startsAt) : "—"),
    },
    {
      id: "place",
      label: "Luogo",
      priority: 2,
      minWidth: 200,
      cell: (e) => <span className="truncate">{place(e.content) || "—"}</span>,
    },
    { id: "status", label: "Stato", mobile: "end", minWidth: 150, cell: (e) => <EventStatusBadge status={e.status} /> },
  ]
  return (
    <>
      <PageBar
        title="Eventi"
        description="Eventi proposti dalle associazioni per il calendario del sito"
        left={
          <Toolbar
            lead={
              <SegmentedControl
                label="Stato"
                value={status}
                onValueChange={(next) =>
                  void router.navigate({
                    to: "/dashboard/associations/events",
                    search: { status: next },
                    replace: true,
                  })
                }
                items={queueStatuses.map((value) => ({
                  value,
                  label: value === "all" ? "Tutti" : eventStatusLabel[value],
                }))}
              />
            }
            search={{ value: query, onChange: setQuery, placeholder: "Cerca per titolo o associazione…" }}
          />
        }
      />
      <PageContent width="wide">
        <DataTable
          label="Eventi delle associazioni"
          locale="it"
          columns={columns}
          rows={rows}
          getRowId={(e) => e.id}
          rowHref={(e) => `/dashboard/associations/events/${e.id}`}
          rowLabel={(e) => `Apri ${untitled(e)}`}
          empty={
            <EmptyState
              icon={CalendarDays}
              title={events.length ? "Nessun evento corrisponde" : "Nessun evento"}
              text={
                events.length
                  ? "Prova con un’altra ricerca."
                  : status === "submitted"
                    ? "Gli eventi che le associazioni inviano a PoliNetwork compaiono qui."
                    : "Scegli un altro stato per vedere gli altri eventi."
              }
            />
          }
        />
      </PageContent>
    </>
  )
}
