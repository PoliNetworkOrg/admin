import { getRouteApi, Link, useRouteContext, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  ClipboardList,
  Mail,
  Plus,
  Search,
  Trash2,
  UsersRound,
  UserPlus,
} from "lucide-react"
import { useCallback, useRef, useState } from "react"
import type { z } from "zod"

import {
  buttonMotion,
  Chip,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  FormDialog,
  RadioCard,
  RadioCardGroup,
  SectionHeading,
  Sensitive,
  SensitiveLink,
  sensitive,
  ToggleFilter,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { openToCollaborations } from "./portal-association-contacts"
import { accessMessage, mailtoHref, SupportContactsDialog, whatsappHref } from "./portal-contacts"
import { CROSS_FILTER_LABEL, CourseFilterMenu } from "./portal-course-fields"
import { courseFilterOptions, type CourseFilter, offeredCourseFilter, searchByNameAndPlace } from "./portal-courses"
import { DirectoryContacts } from "./portal-directory-contacts"
import { cleanProfile, linkNumbers, parseForm, validAssociationEmail, withAssociationEmail } from "./portal-form"
import {
  homeHasContent,
  inRequestQueue,
  type LoadedHome,
  type RequestQueueKind,
  type reviewFilters,
} from "./portal-home"
import { HomePanel } from "./portal-home-ui"
import { AssociationMark } from "./portal-media"
import { readyRequests } from "./portal-queue"
import {
  AssociationEmailField,
  EMPTY_PROFILE,
  isOpenRequest,
  panelClass,
  PortalBadge,
  ProfileNameField,
  RequestStatus,
  requestTitle,
  statusLabel,
  PortalTabs,
  TextField,
} from "./portal-ui"
import {
  accessVerificationSchema,
  type AccessVerification,
  type CourseCatalogue,
  createSchema,
  type Dashboard,
  type DashboardRequest,
  type Directory,
  type DirectoryEntry,
  type SupportContacts,
} from "./portal.contract"
import { createPortalAssociation, changePortalAssociation } from "./portal.functions"

const indexRoute = getRouteApi("/dashboard/associations/")
const muted = "text-sm text-(--pn-fg-muted)"
const secondaryAction = `${buttonMotion} border-(--pn-line-strong) bg-(--pn-surface-raised)`
const outlineLink = cn(buttonVariants({ variant: "outline" }), secondaryAction)
const manageLink = cn(outlineLink, "border-(--pn-hover-line) bg-(--pn-accent-soft) text-(--pn-accent)")
const associationIcon = "size-10 shrink-0 rounded-lg bg-(--pn-accent-soft) p-2.5 text-(--pn-accent)"
const reviewFilterOptions: { value: (typeof reviewFilters)[number]; label: string }[] = [
  { value: "ready", label: "Da valutare" },
  { value: "waiting", label: "In attesa" },
  { value: "closed", label: "Archivio" },
]
const requestKindOptions: { value: RequestQueueKind; label: string }[] = [
  { value: "registration", label: "Registrazioni" },
  { value: "access", label: "Accessi e referenti" },
  { value: "content", label: "Schede" },
]

const requestDate = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })

/** Requests as a table: the association (logo first), the request, when it was sent and its status. */
function RequestTable({
  requests,
  operator,
  logoOf,
}: {
  requests: DashboardRequest[]
  operator: boolean
  logoOf: (associationId: string) => string | null | undefined
}) {
  const columns: DataTableColumn<DashboardRequest>[] = [
    {
      id: "association",
      label: "Associazione",
      fill: true,
      mobile: "main",
      cell: (request) => (
        <span className="flex min-w-0 items-center gap-3">
          <AssociationMark
            name={request.associationName}
            logo={logoOf(request.associationId) ?? null}
            className="size-8 shrink-0 rounded-md"
          />
          <span className="truncate font-medium">{request.associationName}</span>
        </span>
      ),
    },
    {
      id: "request",
      label: "Richiesta",
      mobile: "meta",
      minWidth: 220,
      cell: (request) => {
        const detail = operator
          ? request.byName
          : request.status === "changes" && request.response
            ? request.response
            : null
        return (
          <span className="flex min-w-0 flex-col">
            <span className="truncate">{requestTitle(request)}</span>
            {detail && (
              <span className="truncate text-xs text-(--pn-fg-muted)">
                <Sensitive>{detail}</Sensitive>
              </span>
            )}
          </span>
        )
      },
    },
    {
      id: "date",
      label: "Data",
      priority: 1,
      minWidth: 120,
      // Date and status take only the width they need, the association the rest.
      className: "w-px whitespace-nowrap",
      cell: (request) => requestDate.format(new Date(request.createdAt)),
    },
    {
      id: "status",
      label: "Stato",
      mobile: "end",
      minWidth: 180,
      className: "w-px whitespace-nowrap",
      cell: (request) => <RequestStatus request={request} className="shell:w-full" />,
    },
  ]
  return (
    <DataTable
      label="Richieste"
      locale="it"
      columns={columns}
      rows={requests}
      getRowId={(request) => request.id}
      rowHref={(request) => `/dashboard/associations/${request.associationId}?tab=requests&request=${request.id}`}
      rowLabel={(request) => `${requestTitle(request)} · ${request.associationName}`}
      // Callers show their own empty state and render the table only with rows.
      empty={null}
    />
  )
}

function AssociationOnboarding({ onSearch }: { onSearch: () => void }) {
  return (
    <section className={`${panelClass} space-y-0`}>
      <div className="flex flex-col items-start gap-4 sm:flex-row">
        <Building2 className={associationIcon} aria-hidden />
        <div className="max-w-xl space-y-3">
          <div className="space-y-1">
            <h2 className="text-[17px] font-semibold">Aggiungi la tua associazione</h2>
            <p className={muted}>
              Cercala nel registro per chiedere accesso come referente. Se manca, puoi chiederne la registrazione dai
              risultati della ricerca.
            </p>
          </div>
          <Button className={buttonMotion} size="lg" onClick={onSearch}>
            Cerca nel registro
            <ArrowRight data-icon="inline-end" aria-hidden />
          </Button>
        </div>
      </div>
    </section>
  )
}

function AccessRequestDialog({
  name,
  accountEmail,
  canAskResponsible,
  contacts,
  onClose,
  onSubmit,
}: {
  name: string
  accountEmail: string
  canAskResponsible: boolean
  contacts: SupportContacts
  onClose: () => void
  onSubmit: (explanation: string, verification: AccessVerification) => Promise<void>
}) {
  const [reason, setReason] = useState("")
  const [choice, setChoice] = useState<string | null>(null)
  const [email, setEmail] = useState(accountEmail)
  const [phone, setPhone] = useState("")
  const [submitting, setSubmitting] = useState(false)
  // The contact detail is checked when sending, then again when leaving the field, never while typing.
  const [contactError, setContactError] = useState<string | null>(null)
  // Writing to PoliNetwork: one choice per contact the Direttivo set.
  const message = accessMessage(name)
  const writeTo = [
    ...contacts.emails.map((to) => ({ key: `write-email:${to}`, channel: "email" as const, to })),
    ...contacts.whatsapp.map((to) => ({ key: `write-whatsapp:${to}`, channel: "whatsapp" as const, to })),
  ]
  const written = writeTo.find((item) => item.key === choice)
  const verify = () =>
    accessVerificationSchema.safeParse(
      written
        ? { method: "message", channel: written.channel, to: written.to }
        : { method: choice, email: email.trim(), phone }
    )
  const contactProblem =
    choice === "phone"
      ? "Controlla il numero di telefono: da 6 a 15 cifre, con il prefisso se è estero."
      : "Controlla l’email di contatto."
  const recheck = () => {
    if (contactError) setContactError(verify().success ? null : contactProblem)
  }
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Richiedi accesso a ${name}`}
      description="Indica il tuo ruolo e scegli come verificarlo. Puoi seguire la richiesta dal portale."
      noun="richiesta"
      locale="it"
      dirty={!!reason || choice !== null}
      submitLabel="Invia richiesta"
      canSubmit={!!reason.trim() && choice !== null}
      onSubmit={async () => {
        const verification = verify()
        if (!verification.success) {
          setContactError(contactProblem)
          return
        }
        setContactError(null)
        setSubmitting(true)
        try {
          await onSubmit(reason.trim(), verification.data)
          onClose()
        } finally {
          setSubmitting(false)
        }
      }}
    >
      <fieldset disabled={submitting} className="space-y-4">
        <TextField
          label="Che ruolo hai nell’associazione?"
          hint="Se c’è una pagina dell’associazione che indica il tuo ruolo, inserisci il link."
          value={reason}
          onChange={setReason}
          multiline
          maxLength={4000}
        />
        <RadioCardGroup
          label="Come possiamo verificare il tuo ruolo?"
          value={choice}
          onValueChange={(value) => {
            setChoice(value)
            setContactError(null)
          }}
        >
          {/* Offered only when the association has an active responsible who can be asked. */}
          {canAskResponsible && (
            <RadioCard
              value="responsible"
              label="Fatti riconoscere da un responsabile"
              description="I responsabili vedranno nel portale il nome, il cognome e l’email del tuo account. Appena uno conferma, l’accesso si attiva."
              end={
                <PortalBadge tone="success" className="shrink-0 px-2.5 py-1 text-[13px] font-semibold">
                  Consigliato
                </PortalBadge>
              }
            />
          )}
          {writeTo.map((item) => (
            <RadioCard
              key={item.key}
              value={item.key}
              label={
                item.channel === "email" ? sensitive`Scrivo a ${item.to}` : sensitive`Scrivo su WhatsApp al ${item.to}`
              }
              description={
                item.channel === "email"
                  ? "Ti prepariamo un’email: scrivi il tuo ruolo e come possiamo verificarlo."
                  : "Ti prepariamo un messaggio WhatsApp: scrivi il tuo ruolo e come possiamo verificarlo."
              }
            />
          ))}
          <RadioCard
            value="email"
            label="Contattami via email"
            description="Ti scriviamo all’indirizzo che indichi per verificare il tuo ruolo."
          />
          <RadioCard
            value="phone"
            label="Contattami al mio numero"
            description="Ti scriviamo al numero che indichi per verificare il tuo ruolo."
          />
        </RadioCardGroup>
        {/* Outside the radio: a link inside it would navigate without selecting the option. */}
        {written && (
          <p className="text-sm text-(--pn-fg-muted)">
            La verifica parte quando PoliNetwork riceve il tuo messaggio: scrivilo dal link qui sotto. Lo trovi anche
            nella pagina della richiesta.
          </p>
        )}
        {written && (
          <SensitiveLink
            className="inline-block text-sm break-all underline"
            href={
              written.channel === "email"
                ? mailtoHref(written.to, message.subject)
                : whatsappHref(written.to, message.text)
            }
            {...(written.channel === "whatsapp" && { target: "_blank", rel: "noreferrer" })}
          >
            {written.channel === "email"
              ? sensitive`Apri l’email per ${written.to}`
              : sensitive`Apri WhatsApp per ${written.to}`}
          </SensitiveLink>
        )}
        {choice === "email" && (
          <TextField
            label="Email di contatto"
            type="email"
            value={email}
            onChange={setEmail}
            onBlur={recheck}
            error={contactError ?? undefined}
            maxLength={320}
          />
        )}
        {choice === "phone" && (
          <TextField
            label="Numero di telefono"
            type="tel"
            value={phone}
            onChange={setPhone}
            onBlur={recheck}
            error={contactError ?? undefined}
            maxLength={40}
          />
        )}
      </fieldset>
    </FormDialog>
  )
}

const deletedDate = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })
const NO_COURSE_FILTER: CourseFilter = { course: null, campus: null }
const CROSS_FILTER = "cross"

export function PortalIndex({
  portal,
  directory,
  home,
  contacts,
  courses,
}: {
  portal: Dashboard
  directory: Directory
  /** "Da fare" and the approvers' counters; "unavailable" when they could not be read. */
  home: LoadedHome
  /** Politecnico's courses, for the course filter's names; null when they could not be read. */
  courses: CourseCatalogue | null
  /** Null when they could not be read: the page opens, but the editor does not, lest it save over them. */
  contacts: SupportContacts | null
}) {
  const router = useRouter()
  const { user } = useRouteContext({ from: "/dashboard" })
  // The request queue's filters live in the URL, so the counters of "Da fare" can link to them.
  const { view: selectedView, filter = null, kind = null, handover = false } = indexRoute.useSearch()
  const navigate = indexRoute.useNavigate()
  const view =
    portal.operator && selectedView === "directory"
      ? "registry"
      : (selectedView ?? (portal.operator ? "requests" : "registry"))
  // Null shows every request, those waiting for a decision first.
  const setFilter = (next: (typeof reviewFilters)[number] | null) =>
    void navigate({ search: (search) => ({ ...search, filter: next ?? undefined }), replace: true })
  const setKind = (next: RequestQueueKind | null) =>
    void navigate({ search: (search) => ({ ...search, kind: next ?? undefined }), replace: true })
  // Only the registry's associations with a handover in progress (`?handover=true`, the counter's link).
  const setHandover = (next: boolean) =>
    void navigate({ search: (search) => ({ ...search, handover: next || undefined }), replace: true })
  const create = useServerFn(createPortalAssociation)
  const change = useServerFn(changePortalAssociation)
  const [query, setQuery] = useState("")
  // By the published profile's courses and campuses, applied to the list already loaded.
  const [chosenPlaces, setPlaces] = useState(NO_COURSE_FILTER)
  // "Solo aperte a collaborazioni": by the flag the directory carries.
  const [collaborating, setCollaborating] = useState(false)
  // What the lists were narrowed by: dropped whenever a tab or a counter tile opens another view or queue.
  const resetSearch = () => {
    setQuery("")
    setPlaces(NO_COURSE_FILTER)
    setCollaborating(false)
  }
  const focusSearch = useRef(false)
  const attachDirectorySearch = useCallback((input: HTMLInputElement | null) => {
    if (input && focusSearch.current) {
      focusSearch.current = false
      if (window.matchMedia("(pointer: fine)").matches) input.focus()
    }
  }, [])
  const [creating, setCreating] = useState(false)
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [explanation, setExplanation] = useState("")
  const [associationEmail, setAssociationEmail] = useState("")
  const canRegister = !!profile.name.trim() && !!explanation.trim() && validAssociationEmail(associationEmail)
  const [attempt, setAttempt] = useState<z.output<typeof createSchema> | null>(null)
  const [claim, setClaim] = useState<(typeof directory)[number] | null>(null)
  const [editingContacts, setEditingContacts] = useState(false)
  // "Salva bozza" and "Invia richiesta" share one command ID: only one of them may run at a time.
  const [saving, setSaving] = useState(false)
  async function reload() {
    try {
      await router.invalidate({ sync: true })
      if (router.state.matches.some((match) => match.status === "error" || match.status === "notFound"))
        throw new Error("Impossibile ricaricare le associazioni.")
    } catch (error) {
      console.error(error)
      appToast.warning("Salvato. Non è stato possibile aggiornare la pagina: ricaricala.")
    }
  }
  // Held until the saved draft closes: during the reload the form must not send a second create with a new key.
  async function save(submit: boolean) {
    if (saving || (attempt && attempt.submit !== submit)) return
    const data =
      attempt ??
      parseForm(
        createSchema,
        {
          profile: cleanProfile(profile),
          explanation: withAssociationEmail(explanation, associationEmail),
          submit,
          commandId: crypto.randomUUID(),
        },
        linkNumbers(profile)
      )
    setAttempt(data)
    setSaving(true)
    try {
      const result = await create({ data })
      if (result.status === "rejected") {
        setAttempt(null)
        throw new Error(result.message)
      }
      setAttempt(null)
      await reload()
      setCreating(false)
      await router.navigate({
        to: "/dashboard/associations/$id",
        params: { id: result.id },
        search: submit ? { created: true } : {},
      })
    } finally {
      setSaving(false)
    }
  }
  function setView(next: typeof view) {
    setQuery("")
    setPlaces(NO_COURSE_FILTER)
    setCollaborating(false)
    void navigate({ search: { view: next } })
  }
  function searchDirectory() {
    focusSearch.current = true
    setView("directory")
  }
  function startRegistration(name = "") {
    if (!attempt) {
      setProfile({ ...EMPTY_PROFILE, name })
      setExplanation("")
      setAssociationEmail("")
    }
    setCreating(true)
  }
  const matches = (name: string) => name.toLocaleLowerCase("it").includes(query.trim().toLocaleLowerCase("it"))
  const registry = portal.associations.filter((a) => !a.deletedAt && (portal.operator ? a.registered : a.role))
  // Only approvers receive deleted associations: kept apart, to restore one or to follow where it was merged.
  const deleted = portal.associations.filter((a) => a.deletedAt)
  const byId = new Map(portal.associations.map((a) => [a.id, a]))
  const nameOf = (id: string | null) => (id ? byId.get(id)?.name : undefined)
  const logoOf = (id: string) => byId.get(id)?.logo
  // A responsible also receives the access requests they were asked to confirm; once answered, those stay on the
  // association's page, not among their own requests.
  const requests = portal.operator
    ? portal.requests
    : portal.requests.filter((r) => r.kind !== "access" || r.by === user.sub || r.canConfirmAccess)
  const open = requests.filter(isOpenRequest)
  const ready = readyRequests({ associations: portal.associations, requests: open })
  const waiting = open.filter((r) => !ready.includes(r))
  const closed = requests.filter((r) => !isOpenRequest(r))
  const needsAction = open.filter((r) => r.status === "changes" || r.status === "draft" || r.canConfirmAccess)
  const activeRequests = [...needsAction, ...open.filter((r) => !needsAction.includes(r))]
  const ofKind = (list: DashboardRequest[]) => (kind ? list.filter((r) => inRequestQueue(kind, r)) : list)
  const buckets = { ready: ofKind(ready), waiting: ofKind(waiting), closed: ofKind(closed) }
  const requestResults = (
    portal.operator
      ? filter
        ? buckets[filter]
        : [...buckets.ready, ...buckets.waiting, ...buckets.closed]
      : [...activeRequests, ...closed]
  ).filter((r) => matches(r.associationName) || matches(requestTitle(r)) || (portal.operator && matches(r.byName)))
  // The registry search field is rendered for operators only, so only they filter it. Its courses and campuses are
  // those of the published profile, which the directory carries.
  const placesOf = new Map(directory.map((a) => [a.id, a]))
  const placeOptions = courseFilterOptions(
    view === "directory" ? directory : registry.flatMap((a) => placesOf.get(a.id) ?? []),
    courses
  )
  const places = offeredCourseFilter(chosenPlaces, placeOptions)
  // "Solo aperte a collaborazioni" filters as the course and campus do: a name it hides is still in the registry.
  const searchOf = <T,>(
    entries: readonly T[],
    name: (entry: T) => string,
    placed: (entry: T) => DirectoryEntry | undefined
  ) => {
    const search = searchByNameAndPlace(entries, (entry) => matches(name(entry)), placed, places, placeOptions.courses)
    return collaborating
      ? { ...search, results: search.results.filter((entry) => openToCollaborations(placed(entry))) }
      : search
  }
  const registryMatches = searchOf(
    registry,
    (a) => a.name,
    (a) => placesOf.get(a.id)
  )
  // "Solo passaggi in corso" (`?handover=true`) narrows the registry the same way.
  const registrySearch = handover
    ? { ...registryMatches, results: registryMatches.results.filter((a) => a.handoverOngoing) }
    : registryMatches
  const visibleAssociations = portal.operator ? registrySearch.results : registry
  // A name the course, campus or collaboration filters hide is in the registry all the same: the directory says so, and
  // does not offer to register it again.
  const directorySearch = searchOf(
    directory,
    (a) => a.name,
    (a) => a
  )
  const directoryResults = directorySearch.results
  const hiddenByPlaces = (search: { byName: unknown[]; results: unknown[] }) =>
    !!query.trim() && !search.results.length && search.byName.length > 0
  const filtering = !!query.trim() || places.course !== null || places.campus !== null || collaborating
  const placeFilters = (view === "directory" || (portal.operator && view === "registry")) && (
    <>
      {placeOptions.courses ? (
        <CourseFilterMenu
          courses={placeOptions.courses}
          cross={placeOptions.cross}
          value={places.course}
          onChange={(course) => setPlaces((current) => ({ ...current, course }))}
        />
      ) : (
        // Without the catalogue, only the courses the published profiles name, by code.
        (placeOptions.codes.length > 0 || placeOptions.cross) && (
          <FilterMenu<string>
            label="Corso"
            allLabel="Tutti i corsi"
            value={places.course === null ? null : String(places.course)}
            onChange={(value) =>
              setPlaces((current) => ({
                ...current,
                course: value === null ? null : value === CROSS_FILTER ? CROSS_FILTER : Number(value),
              }))
            }
            options={[
              ...(placeOptions.cross ? [{ value: CROSS_FILTER, label: CROSS_FILTER_LABEL }] : []),
              ...placeOptions.codes.map((code) => ({ value: String(code), label: `Corso ${code}` })),
            ]}
          />
        )
      )}
      {placeOptions.campuses.length > 0 && (
        <FilterMenu<string>
          label="Sede"
          allLabel="Tutte le sedi"
          value={places.campus}
          onChange={(campus) => setPlaces((current) => ({ ...current, campus }))}
          options={placeOptions.campuses.map((campus) => ({ value: campus, label: campus }))}
        />
      )}
      <ToggleFilter label="Solo aperte a collaborazioni" pressed={collaborating} onPressedChange={setCollaborating} />
      {portal.operator && view === "registry" && (
        <ToggleFilter label="Solo passaggi in corso" pressed={handover} onPressedChange={setHandover} />
      )}
    </>
  )
  const onboarding = !portal.operator && !registry.length && !open.length
  // "Da fare" on the account's own lists, once it deals with an association or has something to review: not over the
  // directory, nor for someone who is only looking for theirs.
  const showHome = (view === "registry" || view === "requests") && (!onboarding || homeHasContent(home))
  const showEntryPoints = view === "registry" && onboarding
  const hiddenMatch =
    collaborating || (view === "registry" && handover)
      ? sensitive`Ci sono associazioni che corrispondono a «${query.trim()}», ma non ai filtri scelti.`
      : sensitive`Ci sono associazioni che corrispondono a «${query.trim()}», ma non al corso o alla sede scelti.`
  const noMatch = (
    <p className={muted}>
      {view === "registry" && hiddenByPlaces(registrySearch)
        ? hiddenMatch
        : query.trim()
          ? sensitive`Nessun risultato per «${query.trim()}».`
          : "Nessuna associazione corrisponde ai filtri."}
    </p>
  )
  function registerFromDirectory() {
    const name = query.trim()
    startRegistration(!directorySearch.byName.length && name.length <= 200 ? name : "")
  }
  function clearFilters() {
    setQuery("")
    setPlaces(NO_COURSE_FILTER)
    setCollaborating(false)
  }
  const registerFromSearch = !portal.operator && (
    <Button
      variant={directoryResults.length ? "outline" : "default"}
      className={directoryResults.length ? secondaryAction : buttonMotion}
      onClick={registerFromDirectory}
    >
      <Plus data-icon="inline-start" aria-hidden />
      Registra un’associazione
    </Button>
  )
  const portalViews = (
    <PortalTabs
      label="Viste associazioni"
      current={view}
      tabs={[
        ...(portal.operator
          ? [
              { id: "requests" as const, label: "Richieste", icon: ClipboardList, count: ready.length },
              { id: "registry" as const, label: "Registro", icon: Building2 },
              ...(deleted.length || view === "deleted"
                ? [{ id: "deleted" as const, label: "Eliminate", icon: Trash2, count: deleted.length }]
                : []),
            ]
          : [
              { id: "registry" as const, label: "Associazioni", icon: Building2 },
              { id: "requests" as const, label: "Richieste", icon: ClipboardList, count: open.length },
            ]),
        // The Direttivo has the whole registry and adds representatives itself: the directory is for applicants, and
        // for representatives the list of the other associations, with the contacts they share with them.
        ...(showEntryPoints || portal.operator
          ? []
          : [
              {
                id: "directory" as const,
                label: registry.length ? "Elenco associazioni" : "Trova la tua associazione",
                icon: Search,
              },
            ]),
      ]}
      renderLink={(id, props) => (
        <Link to="/dashboard/associations" search={{ view: id }} onClick={resetSearch} {...props} />
      )}
    />
  )
  return (
    <>
      <PageBar
        title={
          portal.operator
            ? "Registro e richieste"
            : view === "directory"
              ? registry.length
                ? "Elenco associazioni"
                : "Trova la tua associazione"
              : view === "requests"
                ? "Le mie richieste"
                : "Le mie associazioni"
        }
        description={
          portal.operator
            ? "Valuta registrazioni, accessi e proposte per il sito."
            : view === "directory"
              ? registry.length
                ? "Le associazioni registrate, con i contatti che condividono con te. Puoi anche richiedere l’accesso come referente."
                : "Cerca un’associazione registrata per richiedere l’accesso come referente."
              : view === "requests"
                ? "Segui le richieste che hai inviato e le eventuali integrazioni chieste da PoliNetwork."
                : registry.length
                  ? "Apri un’associazione per gestirne scheda, eventi e referenti."
                  : undefined
        }
        left={
          showEntryPoints && !portal.requests.length ? undefined : (
            <div className="flex w-full min-w-0 flex-col gap-4">
              {portalViews}
              {(view !== "registry" || portal.operator) && (
                <Toolbar
                  filters={
                    portal.operator && view === "requests" ? (
                      <>
                        <FilterMenu<(typeof reviewFilters)[number]>
                          label="Stato"
                          allLabel="Tutte"
                          value={filter}
                          onChange={setFilter}
                          options={reviewFilterOptions.map((item) => ({ ...item, count: buckets[item.value].length }))}
                        />
                        <FilterMenu<RequestQueueKind>
                          label="Tipo"
                          allLabel="Tutti i tipi"
                          value={kind}
                          onChange={setKind}
                          options={requestKindOptions}
                        />
                      </>
                    ) : (
                      placeFilters || undefined
                    )
                  }
                  search={{
                    value: query,
                    onChange: setQuery,
                    inputRef: view === "directory" ? attachDirectorySearch : undefined,
                    className: "max-w-none",
                    placeholder: view === "requests" ? "Cerca richieste…" : "Cerca per nome…",
                  }}
                />
              )}
            </div>
          )
        }
        right={
          portal.operator ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                className={secondaryAction}
                onClick={() =>
                  contacts
                    ? setEditingContacts(true)
                    : appToast.error("Impossibile leggere i recapiti salvati. Ricarica la pagina e riprova.")
                }
              >
                <Mail data-icon="inline-start" aria-hidden />
                Recapiti
              </Button>
              <Button className={buttonMotion} onClick={() => startRegistration()}>
                <Plus data-icon="inline-start" aria-hidden />
                Aggiungi al registro
              </Button>
            </div>
          ) : undefined
        }
      />
      <PageContent width="wide">
        <div className="space-y-6">
          {showHome && <HomePanel home={home} onNavigate={resetSearch} />}
          {view === "registry" && (
            <>
              {onboarding && <AssociationOnboarding onSearch={searchDirectory} />}
              {!portal.operator && activeRequests.length > 0 && (
                <section className="space-y-3">
                  <SectionHeading
                    title="Richieste aperte"
                    description={
                      registry.length
                        ? undefined
                        : "Le associazioni compariranno qui quando PoliNetwork ti avrà dato accesso."
                    }
                    action={
                      activeRequests.length > 3 && (
                        <Button
                          variant="outline"
                          className={secondaryAction}
                          size="sm"
                          onClick={() => setView("requests")}
                        >
                          Vedi tutte
                        </Button>
                      )
                    }
                  />
                  <RequestTable requests={activeRequests.slice(0, 3)} operator={false} logoOf={logoOf} />
                </section>
              )}
              {registry.length > 0 ? (
                <section className="space-y-3">
                  {!portal.operator && <SectionHeading title="Associazioni che gestisci" />}
                  <div className="grid gap-4 lg:grid-cols-2">
                    {!visibleAssociations.length && noMatch}
                    {visibleAssociations.map((a) => (
                      <article key={a.id} className={panelClass}>
                        <div className="flex items-start gap-3">
                          <AssociationMark name={a.name} logo={a.logo} className="size-10 rounded-lg" />
                          <div className="min-w-0 space-y-1">
                            <h3 className="font-semibold break-words">{a.name}</h3>
                            <p className={muted}>
                              {a.published ? "Scheda pubblicata sul sito" : "Scheda non pubblicata sul sito"}
                            </p>
                            {a.unrepresented && portal.operator && <p className={muted}>Nessun responsabile attivo</p>}
                            {a.handoverOngoing && (
                              <PortalBadge tone="warning" className="mt-1">
                                Passaggio in corso
                              </PortalBadge>
                            )}
                          </div>
                          <Chip className="ml-auto shrink-0">{statusLabel[a.role ?? a.status]}</Chip>
                        </div>
                        {portal.operator && <DirectoryContacts entry={placesOf.get(a.id)} />}
                        <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                          <Link
                            className={manageLink}
                            to="/dashboard/associations/$id"
                            params={{ id: a.id }}
                            search={{ tab: "home" }}
                          >
                            Apri associazione
                            <ArrowRight data-icon="inline-end" aria-hidden />
                          </Link>
                          {!portal.operator && (
                            <Link
                              className={outlineLink}
                              to="/dashboard/associations/$id"
                              params={{ id: a.id }}
                              search={{ tab: "events" }}
                            >
                              <CalendarDays data-icon="inline-start" aria-hidden />
                              Eventi
                            </Link>
                          )}
                          {!portal.operator && (
                            <Link
                              className={outlineLink}
                              to="/dashboard/associations/$id"
                              params={{ id: a.id }}
                              search={{ tab: "members" }}
                            >
                              <UsersRound data-icon="inline-start" aria-hidden />
                              Referenti
                            </Link>
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : (
                portal.operator && (
                  <EmptyState
                    icon={UsersRound}
                    title="Il registro è vuoto"
                    text="Le associazioni registrate compariranno qui."
                  />
                )
              )}
            </>
          )}
          {view === "deleted" && portal.operator && (
            <section className="space-y-3">
              <p className={muted}>
                Le associazioni eliminate non compaiono altrove: solo il Direttivo le vede, e può ripristinarle da
                Gestione. Quelle unite a un’altra restano unite.
              </p>
              {deleted.filter((a) => matches(a.name)).length ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {deleted
                    .filter((a) => matches(a.name))
                    .map((a) => (
                      <article key={a.id} className={panelClass}>
                        <div className="min-w-0 space-y-1">
                          <h3 className="font-semibold break-words">{a.name}</h3>
                          <p className={muted}>
                            {a.mergedInto
                              ? `Unita a ${nameOf(a.mergedInto) ?? "un’altra associazione"}`
                              : a.registered
                                ? "Associazione eliminata"
                                : "Domanda di registrazione eliminata"}
                            {a.deletedAt && ` · ${deletedDate.format(new Date(a.deletedAt))}`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                          <Link
                            className={manageLink}
                            to="/dashboard/associations/$id"
                            params={{ id: a.mergedInto ?? a.id }}
                            search={{ tab: a.mergedInto ? "home" : "activity" }}
                          >
                            {a.mergedInto ? "Apri l’associazione che resta" : "Apri associazione"}
                            <ArrowRight data-icon="inline-end" aria-hidden />
                          </Link>
                        </div>
                      </article>
                    ))}
                </div>
              ) : query.trim() ? (
                noMatch
              ) : (
                <EmptyState icon={Trash2} title="Nessuna associazione eliminata" text="Il registro è al completo." />
              )}
            </section>
          )}
          {view === "requests" && (
            <section className="space-y-4">
              {requestResults.length > 0 ? (
                <RequestTable requests={requestResults} operator={portal.operator} logoOf={logoOf} />
              ) : query.trim() ? (
                noMatch
              ) : (
                <EmptyState
                  icon={portal.operator && filter === "ready" ? Check : ClipboardList}
                  title={portal.operator && filter === "ready" ? "Nessuna richiesta da valutare" : "Nessuna richiesta"}
                  text={
                    portal.operator && filter === "ready"
                      ? "Le nuove richieste pronte per una decisione compariranno qui."
                      : undefined
                  }
                />
              )}
            </section>
          )}
          {view === "directory" && (
            <div className="space-y-4">
              {directoryResults.length > 0 ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {directoryResults.map((a) => {
                    const existing = open.find(
                      (r) =>
                        r.associationId === a.id &&
                        (r.by === user.sub || r.targetSub === user.sub) &&
                        (r.kind === "access" || r.kind === "membership")
                    )
                    const role = registry.find((own) => own.id === a.id)?.role
                    return (
                      <article key={a.id} className={panelClass}>
                        <div className="flex items-start gap-3">
                          <AssociationMark name={a.name} logo={a.logo} className="size-10 rounded-lg" />
                          <div className="min-w-0 space-y-1">
                            <h3 className="font-semibold break-words">{a.name}</h3>
                            <p className={muted}>
                              {role
                                ? "Fai parte dei referenti"
                                : existing?.kind === "membership"
                                  ? existing.accepted
                                    ? "Hai accettato l’invito a diventare referente"
                                    : "Hai un invito a diventare referente"
                                  : existing
                                    ? "Hai chiesto di diventare referente"
                                    : "Non fai ancora parte dei referenti"}
                            </p>
                          </div>
                          {role ? (
                            <Chip className="ml-auto shrink-0">{statusLabel[role]}</Chip>
                          ) : (
                            existing && <RequestStatus request={existing} className="ml-auto shrink-0" />
                          )}
                        </div>
                        <DirectoryContacts entry={a} />
                        <div className="flex flex-wrap items-center gap-2 border-t border-(--pn-line) pt-3">
                          {role ? (
                            <Link
                              className={manageLink}
                              to="/dashboard/associations/$id"
                              params={{ id: a.id }}
                              search={{ tab: "home" }}
                            >
                              Apri associazione
                              <ArrowRight data-icon="inline-end" aria-hidden />
                            </Link>
                          ) : existing ? (
                            <Link
                              className={manageLink}
                              to="/dashboard/associations/$id"
                              params={{ id: a.id }}
                              search={{ tab: "requests", request: existing.id }}
                            >
                              Segui richiesta
                              <ArrowRight data-icon="inline-end" aria-hidden />
                            </Link>
                          ) : (
                            <Button variant="outline" className={secondaryAction} onClick={() => setClaim(a)}>
                              <UserPlus data-icon="inline-start" aria-hidden />
                              Richiedi accesso
                            </Button>
                          )}
                        </div>
                      </article>
                    )
                  })}
                </div>
              ) : (
                <EmptyState
                  icon={Search}
                  title={filtering ? "Nessuna associazione corrispondente" : "Nessuna associazione registrata"}
                  text={
                    hiddenByPlaces(directorySearch)
                      ? hiddenMatch
                      : query.trim()
                        ? sensitive`Nessun risultato per «${query.trim()}». Se l’associazione manca dal registro, puoi chiederne la registrazione a PoliNetwork.`
                        : filtering
                          ? "Nessuna associazione pubblicata corrisponde ai filtri."
                          : "Se la tua associazione manca dal registro, puoi chiederne la registrazione a PoliNetwork."
                  }
                  action={
                    hiddenByPlaces(directorySearch) ? (
                      // Keeps the name: the associations the filters hid appear.
                      <Button
                        variant="outline"
                        className={secondaryAction}
                        onClick={() => {
                          setPlaces(NO_COURSE_FILTER)
                          setCollaborating(false)
                        }}
                      >
                        Togli i filtri
                      </Button>
                    ) : filtering && !query.trim() ? (
                      <Button variant="outline" className={secondaryAction} onClick={clearFilters}>
                        Togli i filtri
                      </Button>
                    ) : (
                      registerFromSearch
                    )
                  }
                />
              )}
              {directoryResults.length > 0 && !portal.operator && (
                <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <p className={muted}>La tua associazione non è nell’elenco?</p>
                  {registerFromSearch}
                </div>
              )}
            </div>
          )}
        </div>
        <FormDialog
          open={creating}
          // "Salva bozza" runs outside the dialog's own submit: while it is pending the dialog stays open.
          onOpenChange={(open) => {
            if (!saving) setCreating(open)
          }}
          title={portal.operator ? "Aggiungi un’associazione al registro" : "Registra un’associazione"}
          description={
            portal.operator
              ? "L’associazione entra nel registro interno. Subito dopo potrai preparare e pubblicare la sua scheda sul sito."
              : "Indica il nome e il tuo ruolo. PoliNetwork verifica la richiesta. Subito dopo l’invio potrai preparare anche la scheda per il sito."
          }
          noun="associazione"
          locale="it"
          size="lg"
          dirty={
            JSON.stringify(profile) !== JSON.stringify(EMPTY_PROFILE) || explanation !== "" || associationEmail !== ""
          }
          submitLabel={
            attempt?.submit ? "Riprova l’invio" : portal.operator ? "Aggiungi al registro" : "Invia registrazione"
          }
          canSubmit={!saving && (attempt ? attempt.submit : canRegister)}
          onSubmit={() => save(true)}
          footerStart={
            <Button
              variant="outline"
              className={secondaryAction}
              disabled={saving || (attempt ? attempt.submit : !canRegister)}
              onClick={async () => {
                try {
                  await save(false)
                } catch (error) {
                  console.error(error)
                  appToast.error(error instanceof Error ? error.message : "Salvataggio non riuscito")
                }
              }}
            >
              {attempt && !attempt.submit ? "Riprova a salvare la bozza" : "Salva bozza"}
            </Button>
          }
        >
          {attempt && !saving && (
            <p role="status">
              Il tentativo precedente è in attesa di conferma. Ripeti la stessa operazione per verificarne l’esito.
            </p>
          )}
          <fieldset disabled={saving || !!attempt} className="space-y-4">
            <ProfileNameField value={profile} onChange={setProfile} />
            <TextField
              label={portal.operator ? "Motivazione per il registro" : "Il tuo ruolo nell’associazione"}
              value={explanation}
              onChange={setExplanation}
              multiline
              hint={
                portal.operator
                  ? "Indica perché l’associazione viene aggiunta al registro."
                  : "Spiega perché puoi rappresentarla e indica riferimenti utili alla verifica. La motivazione resta privata."
              }
              maxLength={4000}
            />
            {!portal.operator && <AssociationEmailField value={associationEmail} onChange={setAssociationEmail} />}
          </fieldset>
        </FormDialog>
        {claim && (
          <AccessRequestDialog
            name={claim.name}
            accountEmail={user.email ?? ""}
            canAskResponsible={claim.canAskResponsible === true}
            contacts={contacts ?? { emails: [], whatsapp: [] }}
            onClose={() => setClaim(null)}
            onSubmit={async (explanation, verification) => {
              const result = await change({
                data: {
                  id: claim.id,
                  revision: claim.revision,
                  commandId: crypto.randomUUID(),
                  action: "access",
                  explanation,
                  verification,
                },
              })
              await reload()
              await router.navigate({ to: "/dashboard/associations/$id", params: { id: result.id } })
            }}
          />
        )}
        {editingContacts && contacts && (
          <SupportContactsDialog contacts={contacts} onClose={() => setEditingContacts(false)} />
        )}
      </PageContent>
    </>
  )
}
