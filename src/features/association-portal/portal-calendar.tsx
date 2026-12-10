import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowRight, CalendarDays, Clock3, MapPin, Plus, UsersRound } from "lucide-react"
import { useEffect, useId, useState } from "react"

import {
  buttonMotion,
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
  RadioCard,
  RadioCardGroup,
  RecordHeader,
  SectionHeading,
  SegmentedControl,
  SelectField,
  StatusBadge,
  type DataTableColumn,
  type StatusTone,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

import { changePortalEvent, createPortalEvent, uploadPortalPoster } from "./event.functions"
import { formatMoment, romeMoment, romeParts, romeTimeExists } from "./portal-dates"
import { EventWebsitePreview } from "./portal-event-preview"
import { parseForm } from "./portal-form"
import { PortalMedia } from "./portal-media"
import { createPoliNetworkEvent, reviewPortalEvent } from "./portal-review.functions"
import { panelClass, TextField } from "./portal-ui"
import {
  type CalendarEvent,
  type EventCommand,
  eventCommandSchema,
  type EventContent,
  eventContentSchema,
  eventCreateAsPoliNetworkSchema,
  eventCreateSchema,
  type EventStatus,
  isEventOperatorAction,
  POSTER_MAX_BYTES,
} from "./portal.contract"
import { getPortal, getPortalDirectory } from "./portal.functions"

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

/**
 * A confirmation, a co-organizer added before they were asked (`legacy`) or credited by the Direttivo without asking
 * (`polinetwork`), as the backend counts them.
 */
const consents = (decision: CalendarEvent["coOrganizers"][number]["decision"]) =>
  decision === "confirmed" || decision === "legacy" || decision === "polinetwork"

/** The Direttivo prepares and sends this event itself: PoliNetwork's own, or one an association organizes. */
const byDirettivo = (event: CalendarEvent) => event.managedBy === "polinetwork"

type Invitation = CalendarEvent["coOrganizers"][number] & { organizer: boolean }
/** Every association asked to confirm: the organizer of a Direttivo's event first, then the co-organizers. */
const invitationsOf = (event: CalendarEvent): Invitation[] => [
  ...(event.organizerConsent && event.associationId
    ? [{ id: event.associationId, name: event.associationName, ...event.organizerConsent, organizer: true }]
    : []),
  ...event.coOrganizers.map((association) => ({ ...association, organizer: false })),
]

/**
 * Whether saving `coOrganizerIds` into the Direttivo's published event names an association that has not answered yet:
 * the backend then asks only the new ones, and the version online stays until they confirm (`askNew`).
 */
const namesNewAssociation = (event: CalendarEvent, coOrganizerIds: string[]) => {
  const answered = new Set(invitationsOf(event).flatMap(({ id, decision }) => (decision ? [id] : [])))
  return [...(event.associationId ? [event.associationId] : []), ...coOrganizerIds].some((id) => !answered.has(id))
}

/** "Alfa", "Alfa e Beta", "Alfa, Beta e Gamma". */
const names = (list: { name: string }[]) =>
  new Intl.ListFormat("it", { type: "conjunction" }).format(list.map(({ name }) => name))

const collaborationGate = (event: CalendarEvent) => {
  if (event.status !== "submitted") return null
  const invitations = invitationsOf(event)
  if (invitations.some(({ decision }) => decision === "declined")) return "declined"
  if (invitations.some(({ decision }) => !consents(decision))) return "pending"
  return null
}

/** A change to a published event is being prepared or reviewed: the approved version is still the one online. */
const changingPublished = (event: CalendarEvent) =>
  !!event.published && event.status !== "approved" && event.status !== "cancelled"

function WorkingStatusBadge({ event }: { event: CalendarEvent }) {
  const gate = collaborationGate(event)
  if (gate === "declined") return <StatusBadge tone="danger">Collaborazione rifiutata</StatusBadge>
  if (gate === "pending") return <StatusBadge tone="warning">In attesa di conferme</StatusBadge>
  // Nobody approves the Direttivo's own events: they are published.
  if (event.status === "approved" && event.managedBy === "polinetwork")
    return <StatusBadge tone="success">Pubblicato</StatusBadge>
  return <StatusBadge tone={statusTone[event.status]}>{eventStatusLabel[event.status]}</StatusBadge>
}

/** The status of the version being worked on, and whether an approved one is meanwhile on the website. */
export function EventStatusBadge({ event }: { event: CalendarEvent }) {
  if (!changingPublished(event)) return <WorkingStatusBadge event={event} />
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <StatusBadge tone="success">Pubblicato</StatusBadge>
      <WorkingStatusBadge event={event} />
    </span>
  )
}

function CollaborationStatus({ decision }: Pick<CalendarEvent["coOrganizers"][number], "decision">) {
  switch (decision) {
    case "confirmed":
      return <StatusBadge tone="success">Confermata</StatusBadge>
    case "declined":
      return <StatusBadge tone="danger">Rifiutata</StatusBadge>
    case "legacy":
      return <StatusBadge tone="neutral">Concordata in precedenza</StatusBadge>
    case "polinetwork":
      return <StatusBadge tone="neutral">Inserita da PoliNetwork</StatusBadge>
    default:
      return <StatusBadge tone="warning">In attesa</StatusBadge>
  }
}

const untitled = (e: CalendarEvent) => e.content.title || "Evento senza titolo"
const place = (c: EventContent) => (c.online ? `Online${c.venue ? ` · ${c.venue}` : ""}` : c.venue)

const eventFeedback = (event: CalendarEvent) =>
  event.transitions.findLast(
    (transition) => transition.kind === "transition" && transition.to === event.status && !transition.internal
  )?.note

const attentionPriority = { "Rispondi all’invito": 0, "Integra evento": 1, "Apri bozza": 2 }

function eventNextAction(event: CalendarEvent, associationId: string): keyof typeof attentionPriority | null {
  if (invitationsOf(event).some((association) => association.id === associationId && association.canRespond))
    return "Rispondi all’invito"
  if (event.associationId !== associationId || !event.canEdit) return null
  if (event.status === "changes_requested") return "Integra evento"
  if (event.status === "draft") return "Apri bozza"
  return null
}

export function eventsNeedingAttention(events: CalendarEvent[], associationId: string) {
  return events
    .flatMap((event) => {
      const action = eventNextAction(event, associationId)
      return action ? [{ event, action }] : []
    })
    .sort((a, b) => attentionPriority[a.action] - attentionPriority[b.action])
}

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
  direttivo = false,
}: {
  options: Association[]
  value: string[]
  onChange: (value: string[]) => void
  direttivo?: boolean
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
        {direttivo
          ? "Quando invii gli inviti, i loro responsabili ricevono un’email. L’evento va online appena tutti confermano."
          : "All’invio i loro responsabili ricevono un invito via email. Devono confermare prima della pubblicazione."}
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

/**
 * Creates or edits an event's content. `approved`: saving sends it back to PoliNetwork, so the dialog says so.
 * `direttivo`: one of the Direttivo's events, which PoliNetwork publishes itself once the associations involved confirm;
 * `chooseOrganizer` lets it pick PoliNetwork or an association as the organizer when it creates one.
 */
function EventDialog({
  title,
  associationId,
  associationName,
  initial,
  known,
  approved = false,
  direttivo = false,
  chooseOrganizer = false,
  asksNew,
  onClose,
  onSave,
}: {
  title: string
  associationId: string | null
  associationName: string
  initial: EventContent
  /** The co-organizers already chosen, named even if the directory no longer lists them. */
  known: Association[]
  approved?: boolean
  direttivo?: boolean
  chooseOrganizer?: boolean
  /** For the Direttivo's published event: whether saving these co-organizers asks an association not asked yet. */
  asksNew?: (coOrganizerIds: string[]) => boolean
  onClose: () => void
  onSave: (content: EventContent, organizerId: string | null) => Promise<void>
}) {
  const id = useId()
  const upload = useServerFn(uploadPortalPoster)
  const loadDirectory = useServerFn(getPortalDirectory)
  const loadIndex = useServerFn(getPortal)
  const [value, setValue] = useState(initial)
  const [start, setStart] = useState(() => romeParts(initial.startsAt))
  const [end, setEnd] = useState(() => romeParts(initial.endsAt))
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const [directory, setDirectory] = useState<Association[] | null>(null)
  const [directoryError, setDirectoryError] = useState(false)
  const [submitting, submission] = useSubmission()
  const [organizerKind, setOrganizerKind] = useState<"polinetwork" | "association">(
    associationId ? "association" : "polinetwork"
  )
  const [organizerId, setOrganizerId] = useState<string | null>(associationId)
  const organizer = chooseOrganizer ? (organizerKind === "association" ? organizerId : null) : associationId
  const organizerName = chooseOrganizer
    ? organizer
      ? (directory?.find((d) => d.id === organizer)?.name ?? "")
      : "PoliNetwork"
    : associationName
  useEffect(() => {
    let live = true
    // The Direttivo may choose any association the backend accepts, registered and active, published or not; the
    // representatives choose among those on the website.
    const load = direttivo
      ? loadIndex().then(({ associations }) =>
          associations.filter((a) => a.registered && a.status === "active" && !a.deletedAt)
        )
      : loadDirectory()
    load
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
  }, [direttivo, loadDirectory, loadIndex])
  const set = <K extends keyof EventContent>(key: K, next: EventContent[K]) =>
    setValue((current) => ({ ...current, [key]: next }))
  // A co-organizer the directory no longer lists stays while chosen, to be removed, but is not offered again.
  const kept = known.filter((k) => value.coOrganizerIds.includes(k.id) && !directory?.some((d) => d.id === k.id))
  const options = [...kept, ...(directory ?? [])]
    .filter((o) => o.id !== organizer)
    .sort((a, b) => a.name.localeCompare(b.name, "it"))
  const content = {
    ...value,
    startsAt: momentFrom(initial.startsAt, start),
    endsAt: momentFrom(initial.endsAt, end),
  }
  const askingNew = approved && direttivo && !!asksNew?.(value.coOrganizerIds)
  const dirty =
    organizer !== associationId ||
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
      description={
        direttivo
          ? "Prepari la bozza; poi chiedi la conferma alle associazioni coinvolte, oppure la pubblichi subito se non ce ne sono. Date e ore sono quelle italiane."
          : "L’evento compare nel calendario del sito solo dopo l’approvazione di PoliNetwork. Date e ore sono quelle italiane."
      }
      noun="evento"
      locale="it"
      size="lg"
      dirty={dirty}
      canSubmit={!uploading && !(chooseOrganizer && organizerKind === "association" && !organizerId)}
      submitLabel={
        approved
          ? direttivo
            ? askingNew
              ? "Salva e invia gli inviti"
              : "Salva e pubblica"
            : "Salva e invia a PoliNetwork"
          : title === "Nuovo evento"
            ? "Salva bozza"
            : "Salva modifiche"
      }
      notice={
        approved ? (
          <InlineAlert tone="warning">
            {direttivo
              ? askingNew
                ? "Hai aggiunto un’associazione che non ha ancora risposto: salvando, solo le associazioni nuove ricevono un invito via email e le risposte già date restano. Sul sito resta la versione pubblicata finché le nuove associazioni non confermano."
                : "Salvando, le modifiche vanno subito online, senza nuovi inviti né email."
              : "Salvando, le modifiche tornano in revisione: servono una nuova approvazione di PoliNetwork e la conferma di tutti i co-organizzatori selezionati. Fino ad allora sul sito resta la versione approvata."}
          </InlineAlert>
        ) : undefined
      }
      onSubmit={() =>
        submission(() => {
          const invalid = momentError("inizio", start) ?? momentError("fine", end)
          if (invalid) throw new Error(invalid)
          return onSave(parseForm(eventContentSchema, content), organizer)
        })
      }
    >
      <fieldset disabled={submitting} className="contents">
        {chooseOrganizer && (
          <div className="space-y-3">
            <RadioCardGroup
              label="Chi organizza l’evento"
              value={organizerKind}
              onValueChange={(kind) => {
                setOrganizerKind(kind)
                // An association cannot co-organize its own event.
                if (kind === "association" && organizerId)
                  set(
                    "coOrganizerIds",
                    value.coOrganizerIds.filter((id) => id !== organizerId)
                  )
              }}
            >
              <RadioCard
                value="polinetwork"
                label="PoliNetwork"
                description="Un evento di PoliNetwork. Se aggiungi co-organizzatori, va online dopo la loro conferma."
              />
              <RadioCard
                value="association"
                label="Un’associazione"
                description="L’associazione riceve un invito via email e deve confermare l’evento prima che vada online."
              />
            </RadioCardGroup>
            {organizerKind === "association" &&
              (directoryError ? (
                <InlineAlert tone="warning">
                  Non è stato possibile caricare l’elenco delle associazioni: chiudi e riapri per sceglierla.
                </InlineAlert>
              ) : (
                <FormField htmlFor={`${id}-organizer`} label="Associazione organizzatrice">
                  <SelectField
                    id={`${id}-organizer`}
                    value={organizerId}
                    placeholder={directory ? "Scegli un’associazione" : "Caricamento…"}
                    disabled={!directory}
                    options={(directory ?? [])
                      .toSorted((a, b) => a.name.localeCompare(b.name, "it"))
                      .map(({ id: value, name: label }) => ({ value, label }))}
                    onChange={(next) => {
                      setOrganizerId(next)
                      set(
                        "coOrganizerIds",
                        value.coOrganizerIds.filter((coOrganizer) => coOrganizer !== next)
                      )
                    }}
                  />
                </FormField>
              ))}
          </div>
        )}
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
                  // The Direttivo's own event has no association: the backend lets approvers upload without one.
                  if (organizer && !direttivo) data.set("associationId", organizer)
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
            direttivo={direttivo}
          />
        )}
        <details className="rounded-lg border border-(--pn-line) bg-(--pn-muted) p-3">
          <summary className="cursor-pointer text-sm font-medium">Guarda l’anteprima sul sito</summary>
          <div className="pt-3">
            <EventWebsitePreview
              content={content}
              organizers={[
                organizerName || "Associazione da scegliere",
                ...options
                  .filter((association) => content.coOrganizerIds.includes(association.id))
                  .map(({ name }) => name),
              ]}
            />
          </div>
        </details>
      </fieldset>
    </FormDialog>
  )
}

const eventLinkClass = cn(
  buttonVariants({ variant: "outline" }),
  buttonMotion,
  "border-(--pn-line-strong) bg-(--pn-surface-raised)"
)

function EventDateAndPlace({ content }: { content: EventContent }) {
  const venue = place(content)
  return (
    <div className="space-y-1.5 text-sm text-(--pn-fg-muted)">
      <p className="flex items-start gap-1.5">
        <Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        {content.startsAt ? (
          <time dateTime={content.startsAt}>{formatMoment(content.startsAt)}</time>
        ) : (
          "Data da scegliere"
        )}
      </p>
      {venue && (
        <p className="flex items-start gap-1.5">
          <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span className="wrap-anywhere">{venue}</span>
        </p>
      )}
    </div>
  )
}

function EventList({ events, associationId }: { events: CalendarEvent[]; associationId: string }) {
  const actionable = eventsNeedingAttention(events, associationId)
  const attentionIds = new Set(actionable.map(({ event }) => event.id))
  const otherEvents = events.filter((event) => !attentionIds.has(event.id))
  return (
    <>
      {actionable.length > 0 && (
        <section className="space-y-3">
          <SectionHeading title="Da seguire" />
          <ul className="divide-y divide-(--pn-line) rounded-xl border border-(--pn-line) bg-(--pn-surface)">
            {actionable.map(({ event, action }) => {
              const invitation = action === "Rispondi all’invito"
              const Icon = invitation ? UsersRound : CalendarDays
              const hint = invitation
                ? byDirettivo(event)
                  ? "Invito dal Direttivo di PoliNetwork"
                  : `Invito da ${event.associationName}`
                : event.status === "changes_requested"
                  ? eventFeedback(event)
                  : null
              return (
                <li key={event.id} className="flex items-start gap-3 p-3.5 sm:items-center sm:px-5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--pn-accent-soft) text-(--pn-accent)">
                    <Icon className="size-4.5" aria-hidden />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold wrap-anywhere">{untitled(event)}</h3>
                        <EventStatusBadge event={event} />
                      </div>
                      {hint && <p className="line-clamp-2 text-sm wrap-anywhere text-(--pn-fg-muted)">{hint}</p>}
                    </div>
                    <Link
                      to="/dashboard/associations/events/$eventId"
                      params={{ eventId: event.id }}
                      aria-label={`${action} «${untitled(event)}»`}
                      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "shrink-0 text-(--pn-accent)")}
                    >
                      {action} <ArrowRight data-icon="inline-end" aria-hidden />
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      )}
      {otherEvents.length > 0 && (
        <section className="space-y-3">
          <SectionHeading title={actionable.length ? "Altri eventi" : "Tutti gli eventi"} />
          <ul className="grid gap-3 @min-[720px]:grid-cols-2">
            {otherEvents.map((event) => (
              <li
                key={event.id}
                className="flex min-w-0 overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)"
              >
                {event.content.poster && (
                  <PortalMedia
                    url={event.content.poster}
                    alt=""
                    label="Mostra locandina"
                    reveal={false}
                    className="my-4 ml-4 aspect-[4/5] w-[29%] max-w-32 shrink-0 self-start rounded-md"
                  />
                )}
                <div className="flex min-w-0 flex-1 flex-col items-start gap-3 p-4">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold wrap-anywhere">{untitled(event)}</h3>
                    <EventStatusBadge event={event} />
                  </div>
                  <EventDateAndPlace content={event.content} />
                  {byDirettivo(event) ? (
                    <p className="text-sm wrap-anywhere text-(--pn-fg-muted)">
                      {event.associationId === associationId
                        ? "Preparato dal Direttivo di PoliNetwork"
                        : event.associationId
                          ? `Organizzato da ${event.associationName} con il Direttivo`
                          : "Organizzato da PoliNetwork"}
                    </p>
                  ) : (
                    event.associationId !== associationId && (
                      <p className="text-sm wrap-anywhere text-(--pn-fg-muted)">Proposto da {event.associationName}</p>
                    )
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-1">
                    <Link
                      to="/dashboard/associations/events/$eventId"
                      params={{ eventId: event.id }}
                      aria-label={`Apri evento «${untitled(event)}»`}
                      className={eventLinkClass}
                    >
                      Apri evento <ArrowRight data-icon="inline-end" aria-hidden />
                    </Link>
                    {event.content.poster && (
                      <Link
                        to="/dashboard/associations/events/$eventId"
                        params={{ eventId: event.id }}
                        hash="anteprima-sul-sito"
                        className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-(--pn-accent)")}
                        aria-label={`Anteprima sul sito di «${untitled(event)}»`}
                      >
                        Anteprima sul sito
                      </Link>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

/** The association's events, its own and those it co-organizes, in its Eventi tab. */
export function EventsTab({
  associationId,
  associationName,
  events,
  canCreate,
}: {
  associationId: string
  associationName: string
  events: CalendarEvent[]
  canCreate: boolean
}) {
  const router = useRouter()
  const create = useServerFn(createPortalEvent)
  // A fresh ID per dialog: a retry after an uncertain failure finds the event the first attempt made.
  const [creating, setCreating] = useState<string | null>(null)
  return (
    <section className="@container space-y-5">
      <SectionHeading
        title="Eventi"
        action={
          canCreate && (
            <Button className={buttonMotion} onClick={() => setCreating(crypto.randomUUID())}>
              <Plus data-icon="inline-start" aria-hidden />
              Nuovo evento
            </Button>
          )
        }
      />
      {events.length === 0 && (
        <EmptyState
          icon={CalendarDays}
          title="Nessun evento"
          text={canCreate ? "Usa Nuovo evento per preparare la prima proposta." : undefined}
        />
      )}
      <EventList events={events} associationId={associationId} />
      {creating && (
        <EventDialog
          title="Nuovo evento"
          associationId={associationId}
          associationName={associationName}
          initial={EMPTY_EVENT}
          known={[]}
          onClose={() => setCreating(null)}
          onSave={async (content) => {
            const data = parseForm(eventCreateSchema, { id: creating, associationId, content })
            const { id } = await create({ data })
            // This association's page and the shell's counts; the event's page loads fresh. A failed reload doesn't
            // undo the save.
            let refreshed = true
            try {
              await router.invalidate({ sync: true })
            } catch (error) {
              console.error(error)
              refreshed = false
            }
            setCreating(null)
            if (refreshed) appToast.success("Bozza salvata.")
            else appToast.warning("Bozza salvata. Non è stato possibile aggiornare la pagina: ricaricala.")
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
  direttivo,
  onClose,
  onSubmit,
}: {
  operator: boolean
  direttivo: boolean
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
        direttivo
          ? "Il commento è visibile alle associazioni coinvolte, salvo le note interne. Non viene inviato per email."
          : operator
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
  const ownerId = e.associationId
  const leave = () =>
    e.operator
      ? router.navigate({ to: "/dashboard/associations/events" })
      : e.coOrganizer || !ownerId
        ? router.navigate({ to: "/dashboard/associations" })
        : router.navigate({
            to: "/dashboard/associations/$id",
            params: { id: ownerId },
            search: { tab: "events" },
          })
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
  const direttivo = byDirettivo(e)
  const decide = e.operator && e.status === "submitted"
  const feedback = eventFeedback(e)
  const needsContent = !c.title || !c.descriptionIt || !c.descriptionEn || !c.startsAt || (!c.online && !c.venue)
  const gate = collaborationGate(e)
  const invitations = invitationsOf(e)
  const organizerDecision = e.organizerConsent?.decision ?? null
  // The Direttivo publishes its own event at once once every association answered (`canPublish`); before then only the
  // Master Admin can, crediting those that have not answered all the same.
  const publishNow = e.canPublish && !needsContent && direttivo
  const unanswered = invitations.filter(({ decision }) => decision === null)
  const credited = invitations.filter(({ decision }) => decision !== null && decision !== "declined")
  const leftOut = invitations.filter(({ decision }) => decision === "declined")
  const publishDescription = [
    unanswered.length
      ? `L’evento viene pubblicato subito nel calendario senza la risposta di tutte le associazioni: è una deroga per casi eccezionali, riservata al Master Admin. ${names(unanswered)} ${unanswered.length === 1 ? "non ha ancora risposto e sarà indicata" : "non hanno ancora risposto e saranno indicate"} comunque, come se avessero confermato.`
      : `L’evento viene pubblicato subito nel calendario, organizzato da ${e.associationName}.`,
    credited.length
      ? `${names(credited)} ${credited.length === 1 ? "ha confermato e sarà indicata" : "hanno confermato e saranno indicate"}.`
      : "",
    leftOut.length
      ? `${names(leftOut)} ${leftOut.length === 1 ? "ha rifiutato e non sarà indicata" : "hanno rifiutato e non saranno indicate"}.`
      : "",
    "Non inviamo email.",
  ]
    .filter(Boolean)
    .join(" ")
  return (
    <>
      {e.operator ? (
        <PageBar
          back={{ label: "Eventi", link: { to: "/dashboard/associations/events" } }}
          crumb={e.associationName}
          context="Evento"
        />
      ) : e.coOrganizer || !ownerId ? (
        <PageBar
          back={{ label: "Associazioni", link: { to: "/dashboard/associations" } }}
          crumb={e.associationName}
          context="Evento"
        />
      ) : (
        <PageBar
          back={{
            label: e.associationName,
            link: { to: "/dashboard/associations/$id", params: { id: ownerId }, search: { tab: "events" } },
          }}
          crumb={e.associationName}
          context="Evento"
        />
      )}
      <PageContent width="record">
        <div className="space-y-6">
          <RecordHeader
            title={c.title || "Evento senza titolo"}
            badge={<EventStatusBadge event={e} />}
            meta={
              direttivo
                ? `Organizzato da ${e.associationName} · preparato dal Direttivo (${e.createdByName})`
                : `${e.associationName} · proposto da ${e.createdByName}`
            }
            actions={
              <>
                {e.canEdit && (
                  <Button
                    variant={e.canSubmit && !needsContent && e.status === "draft" ? "outline" : "default"}
                    onClick={() => setDialog({ kind: "edit" })}
                  >
                    {e.status === "changes_requested"
                      ? "Modifica per integrare"
                      : needsContent
                        ? "Completa evento"
                        : "Modifica evento"}
                  </Button>
                )}
                {publishNow && (
                  <ConfirmDialog
                    title={unanswered.length ? "Pubblicare senza tutte le risposte?" : "Pubblicare l’evento?"}
                    description={publishDescription}
                    confirmLabel={unanswered.length ? "Pubblica comunque" : "Pubblica"}
                    cancelLabel="Annulla"
                    tone={unanswered.length ? "danger" : "primary"}
                    onConfirm={() => run({ action: "publish" }, "Evento pubblicato.")}
                    trigger={
                      <Button variant={unanswered.length ? "outline" : "default"}>
                        {unanswered.length ? "Pubblica senza attendere" : "Pubblica"}
                      </Button>
                    }
                  />
                )}
                {e.canSubmit && !needsContent && direttivo && invitations.length > 0 && (
                  <ConfirmDialog
                    title="Inviare gli inviti?"
                    description={[
                      `Invieremo un’email ai responsabili di ${names(invitations)}. L’evento andrà online appena tutte le associazioni avranno confermato.`,
                      leftOut.length
                        ? "Le risposte di prima si azzerano: anche chi aveva rifiutato riceve un nuovo invito."
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    confirmLabel="Invia inviti"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() => run({ action: "submit" }, "Inviti inviati.")}
                    trigger={
                      <Button variant={publishNow && !unanswered.length ? "outline" : "default"}>
                        Invia gli inviti
                      </Button>
                    }
                  />
                )}
                {e.canSubmit && !needsContent && !direttivo && (
                  <ConfirmDialog
                    title={
                      e.coOrganizers.length ? "Inviare la proposta e gli inviti?" : "Inviare l’evento a PoliNetwork?"
                    }
                    description={
                      e.coOrganizers.length
                        ? "Invieremo un’email ai responsabili invitati. L’evento sarà pubblicato dopo tutte le conferme e l’approvazione di PoliNetwork."
                        : "PoliNetwork riceverà la proposta per approvarne la pubblicazione nel calendario."
                    }
                    confirmLabel="Invia evento"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() => run({ action: "submit" }, "Evento inviato.")}
                    trigger={
                      <Button variant={e.status === "changes_requested" ? "outline" : "default"}>
                        {e.status === "changes_requested"
                          ? "Invia di nuovo"
                          : e.coOrganizers.length
                            ? "Invia proposta e inviti"
                            : "Invia a PoliNetwork"}
                      </Button>
                    }
                  />
                )}
                {e.canWithdraw && (
                  <ConfirmDialog
                    title="Ritirare l’evento?"
                    description={[
                      direttivo && invitations.length
                        ? "L’evento torna in bozza. Le associazioni che hanno rifiutato restano segnate così, le altre risposte si azzerano: per chiederle di nuovo invia gli inviti."
                        : invitations.length
                          ? "L’evento torna in bozza. Potrai modificarlo e inviare nuovi inviti."
                          : "L’evento torna in bozza e potrai modificarlo prima di inviarlo di nuovo.",
                      e.published ? "Sul sito resta la versione approvata." : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    confirmLabel="Ritira evento"
                    cancelLabel="Annulla"
                    tone="primary"
                    onConfirm={() => run({ action: "withdraw" }, "Evento ritirato.")}
                    trigger={
                      <Button variant="outline">{gate === "declined" ? "Ritira per modificare" : "Ritira"}</Button>
                    }
                  />
                )}
              </>
            }
          />
          {e.coOrganizer && (e.status === "draft" || e.status === "changes_requested") && (
            <InlineAlert tone="info">
              {direttivo
                ? "Il Direttivo di PoliNetwork sta aggiornando l’evento. Quando lo invierà di nuovo riceverai un nuovo invito a confermarlo."
                : `${e.associationName} sta aggiornando l’evento. Quando lo invierà di nuovo a PoliNetwork riceverai un nuovo invito a confermare la collaborazione.`}
            </InlineAlert>
          )}
          {e.published && changingPublished(e) && (
            <InlineAlert tone="info">
              {direttivo
                ? `Sul sito resta la versione pubblicata il ${formatMoment(e.published.approvedAt)} finché le associazioni coinvolte non confermano le modifiche.`
                : `Sul sito resta la versione approvata il ${formatMoment(e.published.approvedAt)} finché PoliNetwork non approva le modifiche.`}
            </InlineAlert>
          )}
          {gate === "declined" && e.canWithdraw && (
            <InlineAlert tone="warning">
              {direttivo
                ? organizerDecision === "declined"
                  ? `${e.associationName} ha rifiutato l’evento: ritiralo per cambiarlo, oppure eliminalo.`
                  : e.canPublish
                    ? "Un co-organizzatore ha rifiutato: pubblica l’evento senza di lui, oppure ritiralo per aggiornare gli inviti."
                    : "Un co-organizzatore ha rifiutato: quando le altre associazioni avranno risposto potrai pubblicare l’evento senza di lui. Oppure ritiralo per aggiornare gli inviti."
                : "Ritira l’evento per aggiornare i co-organizzatori e inviare una nuova proposta."}
            </InlineAlert>
          )}
          {e.status === "draft" && e.canSubmit && (
            <InlineAlert tone="info">
              {needsContent
                ? "Per inviare l’evento servono un titolo, le due descrizioni, la data d’inizio e un luogo o l’opzione online."
                : direttivo
                  ? invitations.length
                    ? e.canPublish && !unanswered.length
                      ? "La bozza è pronta e le associazioni coinvolte hanno già risposto: pubblicala, senza chi ha rifiutato, oppure invia di nuovo gli inviti per chiedere a tutte."
                      : "La bozza è pronta. Invia gli inviti: l’evento andrà online appena tutte le associazioni avranno confermato."
                    : "La bozza è pronta. Pubblicala per inserirla nel calendario."
                  : e.coOrganizers.length
                    ? "La bozza è pronta. Invia la proposta per chiedere la conferma ai co-organizzatori."
                    : "La bozza è pronta. Inviala a PoliNetwork per la pubblicazione nel calendario."}
            </InlineAlert>
          )}
          {e.status === "changes_requested" && !e.coOrganizer && (e.operator || e.canEdit) && (
            <InlineAlert tone="warning">
              <p>
                {e.operator
                  ? "In attesa che l’associazione invii le modifiche."
                  : e.canSubmit
                    ? "PoliNetwork ha chiesto delle modifiche. Aggiorna l’evento e invialo di nuovo."
                    : "PoliNetwork ha chiesto delle modifiche. Aggiorna l’evento: un responsabile potrà poi inviarlo di nuovo."}
              </p>
              {feedback && <p className="mt-1 whitespace-pre-wrap">{feedback}</p>}
            </InlineAlert>
          )}
          {e.status === "rejected" && !e.operator && feedback && (
            <InlineAlert tone="danger">
              <p className="whitespace-pre-wrap">{feedback}</p>
            </InlineAlert>
          )}
          {e.status === "cancelled" && (
            <InlineAlert tone="neutral">
              L’evento è annullato: finché non è finito, il calendario del sito lo mostra segnato come “Annullato”.
            </InlineAlert>
          )}
          {invitations.length > 0 && (
            <section className={panelClass} aria-labelledby="event-collaboration">
              <h2 id="event-collaboration" className="font-medium">
                {e.organizerConsent ? "Associazioni coinvolte" : "Co-organizzatori"}
              </h2>
              {gate === "pending" && (
                <p className="text-sm text-(--pn-fg-muted)">
                  {direttivo
                    ? e.canPublish
                      ? "L’evento va online appena tutte le associazioni confermano. Pubblicarlo prima è una deroga riservata al Master Admin."
                      : "L’evento va online appena tutte le associazioni confermano."
                    : "Per pubblicare l’evento servono tutte le conferme."}
                </p>
              )}
              <ul className="divide-y divide-(--pn-line)">
                {invitations.map(({ id, name, decision, canRespond, organizer }) => (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{name}</span>
                      <span className="text-[13px] text-(--pn-fg-muted)">
                        {organizer ? "Organizzatrice" : "Co-organizzatrice"}
                      </span>
                      {e.status !== "draft" && e.status !== "changes_requested" ? (
                        <CollaborationStatus decision={decision} />
                      ) : (
                        // A withdrawn Direttivo's event keeps the refusals until it is sent again.
                        decision === "declined" && <StatusBadge tone="danger">Ha rifiutato</StatusBadge>
                      )}
                    </div>
                    {canRespond && (
                      <div className="flex flex-wrap gap-2">
                        <ConfirmDialog
                          title={organizer ? "Confermare l’evento?" : "Confermare la collaborazione?"}
                          description={
                            organizer
                              ? `${name} sarà indicata sul sito come organizzatrice. L’evento va online quando tutte le associazioni coinvolte hanno confermato.`
                              : direttivo
                                ? `${name} sarà indicata come co-organizzatrice. L’evento va online quando tutte le associazioni coinvolte hanno confermato.`
                                : `${name} sarà indicata come co-organizzatrice se PoliNetwork pubblica l’evento.`
                          }
                          confirmLabel={organizer ? "Conferma evento" : "Conferma collaborazione"}
                          cancelLabel="Torna all’evento"
                          tone="primary"
                          onConfirm={() =>
                            run(
                              { action: "respondCollaboration", associationId: id, accept: true },
                              organizer ? "Evento confermato." : "Collaborazione confermata."
                            )
                          }
                          trigger={<Button>{organizer ? "Conferma evento" : "Conferma collaborazione"}</Button>}
                        />
                        <ConfirmDialog
                          title={organizer ? "Rifiutare l’evento?" : "Rifiutare la collaborazione?"}
                          description={
                            direttivo
                              ? "Il Direttivo di PoliNetwork riceverà un’email con la risposta."
                              : `${e.associationName} riceverà un’email con la risposta.`
                          }
                          confirmLabel="Rifiuta invito"
                          cancelLabel="Torna all’evento"
                          onConfirm={() =>
                            run(
                              { action: "respondCollaboration", associationId: id, accept: false },
                              "Invito rifiutato."
                            )
                          }
                          trigger={<Button variant="outline">Rifiuta invito</Button>}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
            <EventWebsitePreview
              id="anteprima-sul-sito"
              content={c}
              cancelled={e.status === "cancelled"}
              organizers={[
                e.associationName,
                // What is online credits only the co-organizers that consented (an override can leave some out).
                ...(e.published && !changingPublished(e)
                  ? e.published.coOrganizers
                  : e.coOrganizers.filter(({ decision }) => decision !== "declined")
                ).map(({ name }) => name),
              ]}
            />
            <section className={panelClass} aria-label="Dati dell’evento">
              <h2 className="font-medium">Dati dell’evento</h2>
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
                ]}
              />
            </section>
          </div>
          {e.published && changingPublished(e) && (
            <details className={panelClass}>
              <summary className="cursor-pointer font-medium">Versione online</summary>
              <div className="pt-3">
                <EventWebsitePreview
                  content={e.published.content}
                  organizers={[e.associationName, ...e.published.coOrganizers.map(({ name }) => name)]}
                />
              </div>
            </details>
          )}
          {decide && !direttivo && (
            <section className={panelClass} aria-label="Valuta evento">
              <h2 className="font-medium">{e.published ? "Valuta le modifiche" : "Valuta evento"}</h2>
              {gate === "declined" && (
                <p className="text-sm text-(--pn-fg-muted)">
                  Un co-organizzatore ha rifiutato: per pubblicarlo con tutti serve una nuova proposta
                  dell’associazione.
                </p>
              )}
              {gate === "pending" && (
                <p className="text-sm text-(--pn-fg-muted)">Mancano alcune conferme dei co-organizzatori.</p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={gate !== null}
                  onClick={() =>
                    setDialog({
                      kind: "note",
                      title: "Approva l’evento",
                      description:
                        "L’evento compare subito nel calendario del sito, se l’associazione ha un profilo pubblicato.",
                      label: "Approva e pubblica",
                      required: false,
                      done: "Evento approvato.",
                      action: (note) => ({ action: "approve", note }),
                    })
                  }
                >
                  Approva e pubblica
                </Button>
                {gate !== null && (
                  <Button
                    variant="outline"
                    onClick={() =>
                      setDialog({
                        kind: "note",
                        title: "Pubblicare senza tutte le conferme?",
                        description:
                          "Una precauzione per i casi in cui un co-organizzatore non può rispondere. Chi non ha confermato non sarà indicato sul sito come co-organizzatore. Spiega perché pubblichi comunque: la nota è visibile ai referenti.",
                        label: "Pubblica senza conferme",
                        required: true,
                        danger: true,
                        done: "Evento approvato senza tutte le conferme.",
                        action: (note) => ({ action: "approve", note, overrideConsent: true }),
                      })
                    }
                  >
                    Pubblica senza tutte le conferme
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() =>
                    setDialog({
                      kind: "note",
                      title: "Chiedi modifiche",
                      description: e.published
                        ? "I referenti ricevono la motivazione e possono aggiornare l’evento. Sul sito resta la versione approvata."
                        : "I referenti ricevono la motivazione e possono aggiornare l’evento.",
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
                    setDialog(
                      e.published
                        ? {
                            kind: "note",
                            title: "Respingi le modifiche",
                            description:
                              "Le modifiche non saranno pubblicate: l’evento torna alla versione approvata, che resta sul sito. I referenti ricevono la motivazione.",
                            label: "Respingi modifiche",
                            required: true,
                            danger: true,
                            done: "Modifiche respinte.",
                            action: (note) => ({ action: "reject", note }),
                          }
                        : {
                            kind: "note",
                            title: "Respingi l’evento",
                            description: "L’evento non sarà pubblicato. I referenti ricevono la motivazione.",
                            label: "Respingi",
                            required: true,
                            danger: true,
                            done: "Evento respinto.",
                            action: (note) => ({ action: "reject", note }),
                          }
                    )
                  }
                >
                  {e.published ? "Respingi modifiche" : "Respingi"}
                </Button>
              </div>
            </section>
          )}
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
                      : t.kind === "collaboration"
                        ? "Risposta all’invito"
                        : t.kind === "restored"
                          ? "Modifiche respinte: resta la versione approvata"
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
                        description: [
                          "Finché non è finito, l’evento resta nel calendario del sito segnato come “Annullato”. Non si può riattivare.",
                          changingPublished(e)
                            ? "Si annulla la versione approvata; le modifiche in corso vengono scartate."
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" "),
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
          associationName={e.associationName}
          initial={c}
          known={e.coOrganizers}
          approved={e.status === "approved"}
          direttivo={direttivo}
          asksNew={(coOrganizerIds) => namesNewAssociation(e, coOrganizerIds)}
          onClose={() => setDialog(null)}
          onSave={async (content) => {
            await run(
              { action: "save", content },
              e.status !== "approved"
                ? "Evento salvato."
                : !direttivo
                  ? "Evento salvato e inviato a PoliNetwork."
                  : namesNewAssociation(e, content.coOrganizerIds)
                    ? "Modifiche salvate: la versione online resta finché le nuove associazioni confermano."
                    : "Evento salvato e pubblicato."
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
              // The event is gone: leave its page, then reload the list it returns to and the shell's counts. A failed
              // reload doesn't undo the deletion.
              await send(action)
              await leave()
              try {
                await router.invalidate({ sync: true })
              } catch (error) {
                console.error(error)
              }
              appToast.success(dialog.done)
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
          direttivo={direttivo}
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
  const create = useServerFn(createPoliNetworkEvent)
  const [query, setQuery] = useState("")
  // A fresh ID per dialog: a retry after an uncertain failure finds the event the first attempt made.
  const [creating, setCreating] = useState<string | null>(null)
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
          <span className="truncate text-xs text-(--pn-fg-muted)">
            {byDirettivo(e) && e.associationId ? `${e.associationName} · dal Direttivo` : e.associationName}
          </span>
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
    { id: "status", label: "Stato", mobile: "end", minWidth: 150, cell: (e) => <EventStatusBadge event={e} /> },
  ]
  return (
    <>
      <PageBar
        title="Eventi"
        description="Valuta le proposte delle associazioni e pubblica gli eventi di PoliNetwork."
        right={
          <Button className={buttonMotion} onClick={() => setCreating(crypto.randomUUID())}>
            <Plus data-icon="inline-start" aria-hidden />
            Nuovo evento
          </Button>
        }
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
                  label: value === "all" ? "Tutti" : value === "submitted" ? "Da valutare" : eventStatusLabel[value],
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
          rowLabel={untitled}
          empty={
            <EmptyState
              icon={CalendarDays}
              title={
                events.length
                  ? "Nessun evento corrisponde"
                  : status === "submitted"
                    ? "Nessun evento da valutare"
                    : "Nessun evento"
              }
              text={
                events.length
                  ? "Prova con un’altra ricerca."
                  : status === "submitted"
                    ? "Gli eventi che le associazioni inviano a PoliNetwork compaiono qui. Con Nuovo evento ne prepari uno di PoliNetwork."
                    : "Scegli un altro stato per vedere gli altri eventi."
              }
            />
          }
        />
      </PageContent>
      {creating && (
        <EventDialog
          title="Nuovo evento"
          associationId={null}
          associationName="PoliNetwork"
          initial={EMPTY_EVENT}
          known={[]}
          direttivo
          chooseOrganizer
          onClose={() => setCreating(null)}
          onSave={async (content, organizerId) => {
            const data = parseForm(eventCreateAsPoliNetworkSchema, {
              id: creating,
              associationId: organizerId,
              content,
            })
            const { id } = await create({ data })
            // The queue and the shell's counts; the event's page loads fresh. A failed reload doesn't undo the save.
            let refreshed = true
            try {
              await router.invalidate({ sync: true })
            } catch (error) {
              console.error(error)
              refreshed = false
            }
            setCreating(null)
            if (refreshed) appToast.success("Bozza salvata.")
            else appToast.warning("Bozza salvata. Non è stato possibile aggiornare la pagina: ricaricala.")
            await router.navigate({ to: "/dashboard/associations/events/$eventId", params: { eventId: id } })
          }}
        />
      )}
    </>
  )
}
