import { getRouteApi, Link, useRouteContext, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import {
  Activity,
  ArrowLeft,
  CalendarDays,
  ChevronDown,
  CircleCheck,
  ClipboardList,
  Coins,
  Globe2,
  House,
  Mail,
  Megaphone,
  UsersRound,
} from "lucide-react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import {
  buttonTones,
  ConfirmDialog,
  DataTable,
  type DataTableColumn,
  FormDialog,
  FormField,
  InlineAlert,
  KeyValueList,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
  MenuTrigger,
  RecordHeader,
  SectionHeading,
  SelectField,
  sensitive,
  Sensitive,
  SensitiveLink,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast, PageBar, PageContent } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { EventsTab } from "./portal-calendar"
import { accessMessage, mailtoHref, SupportContactsLine, whatsappHref } from "./portal-contacts"
import { ContactsTab } from "./portal-contacts-tab"
import { CreditsTab } from "./portal-credits-ui"
import { portalSubmissionError } from "./portal-errors"
import { eventDetail, eventLabel } from "./portal-events"
import {
  cleanProfile,
  linkNumbers,
  parseForm,
  type ProfileSubmission,
  readAssociationEmail,
  reusableProfileAttempt,
  StaleProfileSubmission,
  submitProfile,
  validAssociationEmail,
  withAssociationEmail,
} from "./portal-form"
import { handoverView } from "./portal-handover"
import { HandoverCard, HandoverNotice, HandoverStartButton } from "./portal-handover-card"
import { eventActions, type LoadedHome } from "./portal-home"
import { AssociationMark } from "./portal-media"
import { AssociationOverview } from "./portal-overview"
import { ProfileComparison } from "./portal-profile-comparison"
import { PromotionsTab } from "./portal-promotion-page"
import { awaitsResponsible } from "./portal-queue"
import { reviewPortalAssociation } from "./portal-review.functions"
import {
  AssociationEmailField,
  isOpenRequest,
  panelClass,
  PortalTabs,
  ProfileFields,
  ProfileNameField,
  ProfilePreview,
  ReasonDialog,
  listStatusWidth,
  PortalBadge,
  RequestStatus,
  requestTitle,
  roleOptions,
  statusLabel,
  TextField,
} from "./portal-ui"
import {
  commandSchema,
  isOperatorAction,
  isReviewAction,
  saveProfileSchema,
  type Command,
  type CalendarEvent,
  type CreditAccount,
  type CreditRules,
  type Detail,
  type Profile,
  type Promotion,
  type Request,
  type SupportContacts,
} from "./portal.contract"
import { changePortalAssociation, getPortal, getPortalAssociation } from "./portal.functions"

const detailRoute = getRouteApi("/dashboard/associations/$id")

const dateFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })
const dateTimeFormat = new Intl.DateTimeFormat("it-IT", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Rome",
})

type Action = Command extends infer T ? (T extends Command ? Omit<T, "id" | "revision" | "commandId"> : never) : never
/** What the Direttivo's direct changes confirm once done. */
const directDone: Partial<Record<Action["action"], string>> = {
  publish: "Scheda pubblicata.",
  role: "Ruolo cambiato.",
  add: "Referente aggiunto.",
  confirmAccess: "Risposta registrata.",
  delete: "Associazione eliminata.",
  restore: "Associazione ripristinata.",
  handoverStart: "Passaggio di consegne avviato.",
  handoverConfirm: "Passo confermato.",
  handoverComplete: "Passaggio di consegne completato.",
  handoverCancel: "Passaggio di consegne chiuso.",
}
/**
 * `events`: the association's calendar events, null when the viewer can't read them (an applicant), "unavailable" when
 * they could not be loaded; `promotions`, its promotion requests, the same way. `credits`: the rules and its credit
 * account while credits are on, null otherwise (no Crediti tab). `home`: "Da fare" across the
 * account's associations, which Home and Eventi filter to this one.
 */
export function PortalDetail({
  association: a,
  events,
  promotions,
  credits,
  home,
  contacts,
}: {
  association: Detail
  events: CalendarEvent[] | "unavailable" | null
  promotions: Promotion[] | "unavailable" | null
  credits: { rules: CreditRules; account: CreditAccount | "unavailable" } | null
  home: LoadedHome
  contacts: SupportContacts
}) {
  const router = useRouter()
  const unlessPrivate = useUnlessPrivate()
  const { user } = useRouteContext({ from: "/dashboard" })
  const change = useServerFn(changePortalAssociation)
  const registry = useServerFn(getPortal)
  const loadAssociation = useServerFn(getPortalAssociation)
  const [destinations, setDestinations] = useState<{ id: string; name: string }[]>([])
  const [redirecting, setRedirecting] = useState<{ id: string; revision: number } | null>(null)
  const redirectAttempt = useRef<{ key: string; id: string } | null>(null)
  const [destination, setDestination] = useState<string | null>(null)
  const [redirectReason, setRedirectReason] = useState("")
  const review = useServerFn(reviewPortalAssociation)
  const { tab: selectedTab, request, created, contact: highlightedContact } = detailRoute.useSearch()
  const navigate = detailRoute.useNavigate()
  const fullRecord = a.operator || !!a.role
  // As the backend: the profile of an association not registered yet goes to PoliNetwork with or after its registration.
  const profileCanFollow =
    a.registered || a.requests.some((q) => q.kind === "registration" && ["submitted", "changes"].includes(q.status))
  // Fall back from a tab the association doesn't offer (from an old link), like the nav below.
  const availableTab =
    (selectedTab === "events" && !events) ||
    (selectedTab === "promozioni" && !promotions) ||
    (selectedTab === "crediti" && !credits) ||
    (selectedTab === "contacts" && !a.registered) ||
    ((selectedTab === "home" || selectedTab === "members") && !a.registered) ||
    (selectedTab === "home" && a.deletedAt)
      ? undefined
      : selectedTab
  // A deleted association opens on its history, which says why.
  const tab = !fullRecord
    ? "requests"
    : (availableTab ?? (request || !a.registered ? "requests" : a.deletedAt ? "activity" : "home"))
  const focused = tab === "requests" ? a.requests.find((q) => q.id === request) : undefined
  const openRequests = a.requests.filter(isOpenRequest).reverse()
  const closedRequests = a.requests.filter((q) => !isOpenRequest(q)).reverse()
  const listedRequests = [...openRequests, ...closedRequests]
  function setTab(next: typeof tab) {
    void navigate({ search: { tab: next } })
  }
  const [edit, setEdit] = useState<{
    requestId: string | null
    profile: Profile
    explanation: string
    associationEmail: string
    revision: number
    canSend: boolean
    /** The registration itself, not the public profile prepared beside it. */
    registration: boolean
    /** The Direttivo's own change: published at once, `explanation` its note. */
    direct: boolean
  } | null>(null)
  const profileAttempt = useRef<ProfileSubmission | null>(null)
  // A logo upload in the open edit dialog: saving meanwhile would send the previous logo.
  const [logoUploading, setLogoUploading] = useState(false)
  const [reasonAction, setReasonAction] = useState<{
    title: string
    description?: ReactNode
    danger?: boolean
    label?: string
    initial?: string
    required?: boolean
    revision?: number
    initialRole?: Request["role"]
    confirmName?: string
    action: (reason: string, role?: Request["role"]) => Action
  } | null>(null)
  // The Direttivo adds a representative who already has an account, or merges this association into another.
  const [adding, setAdding] = useState(false)
  const addAttempt = useRef<{ key: string; id: string } | null>(null)
  /** The Direttivo's direct publication: a retry of the same profile and note reuses its command ID. */
  const publishAttempt = useRef<{ key: string; id: string } | null>(null)
  const [addEmail, setAddEmail] = useState("")
  const [addRole, setAddRole] = useState<"responsible" | "collaborator">("collaborator")
  const [addReason, setAddReason] = useState("")
  const [merging, setMerging] = useState(false)
  const mergeAttempt = useRef<{ key: string; id: string } | null>(null)
  const [mergeDestination, setMergeDestination] = useState<string | null>(null)
  const [mergeReason, setMergeReason] = useState("")
  const [inviting, setInviting] = useState(false)
  const inviteAttempt = useRef<{ key: string; id: string } | null>(null)
  /** A responsible's answer to an access request: a retry after an uncertain response reuses its command ID. */
  const confirmAttempt = useRef<{ key: string; id: string } | null>(null)
  const answerAccess = (requestId: string, decision: "confirm" | "decline") => {
    const key = `${requestId}:${decision}`
    if (confirmAttempt.current?.key !== key) confirmAttempt.current = { key, id: crypto.randomUUID() }
    return run({ action: "confirmAccess", requestId, decision }, { commandId: confirmAttempt.current.id })
  }
  const [submittingDialog, setSubmittingDialog] = useState(false)
  const [draftError, setDraftError] = useState<string | null>(null)
  const [email, setEmail] = useState("")
  const [role, setRole] = useState<"responsible" | "collaborator">("collaborator")
  const [explanation, setExplanation] = useState("")
  const savedNotes = a.notes ?? ""
  const [notes, setNotes] = useState(savedNotes)
  // The saved notes the draft started from. Another operator may save notes meanwhile, and the revision moves on with
  // any change to the record, so it can't tell: without edits (or with the same text) follow the loader, otherwise
  // show the conflict until the operator keeps one version.
  const [notesBase, setNotesBase] = useState(savedNotes)
  if (savedNotes !== notesBase && (notes === notesBase || notes === savedNotes)) {
    setNotes(savedNotes)
    setNotesBase(savedNotes)
  }
  const notesConflict = savedNotes !== notesBase
  const [lookingUp, setLookingUp] = useState(false)
  const [busy, setBusy] = useState(false)
  /**
   * `links`: the profile's link numbers in the form (`linkNumbers`), for a save that dropped empty rows. `done`: the
   * confirmation to show, in place of the action's own.
   */
  async function run(
    action: Action,
    {
      links,
      commandId = crypto.randomUUID(),
      revision = a.revision,
      done,
    }: { links?: number[]; commandId?: string; revision?: number; done?: string } = {}
  ) {
    const command = parseForm(
      commandSchema,
      {
        ...action,
        id: a.id,
        revision,
        commandId,
      },
      links
    )
    await send(command)
    if (await reload()) {
      appToast.success(
        done ??
          (action.action === "submit" || action.action === "reply" || action.action === "membership"
            ? "Richiesta inviata a PoliNetwork."
            : action.action === "review"
              ? "Decisione registrata."
              : (directDone[action.action] ?? "Modifica salvata."))
      )
    }
  }
  /**
   * An operator action goes through `reviewPortalAssociation`, and so does an applicant action the Direttivo shares
   * (closing a stuck handover) when the viewer isn't acting as the association's representative.
   */
  function send(command: Command) {
    return isOperatorAction(command.action) || (a.operator && !a.role && isReviewAction(command.action))
      ? review({ data: command })
      : change({ data: command })
  }
  async function reload() {
    try {
      await router.invalidate({ sync: true })
      if (router.state.matches.some((match) => match.status === "error" || match.status === "notFound"))
        throw new Error("Impossibile ricaricare l’associazione.")
    } catch (error) {
      console.error(error)
      appToast.warning(
        "La modifica è salvata, ma la pagina non si è aggiornata. Ricaricala senza ripetere l’operazione."
      )
      return false
    }
    return true
  }
  async function immediate(action: Action) {
    if (busy) return
    setBusy(true)
    try {
      await run(action)
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof Error ? error.message : "Operazione non riuscita")
    } finally {
      setBusy(false)
    }
  }
  const destinationOptions = destinations.filter((d) => d.id !== a.id).map((d) => ({ value: d.id, label: d.name }))
  /** Loads the registry for a destination, then opens its dialog: a redirect's or a merge's. */
  async function chooseDestination(
    include: (item: Awaited<ReturnType<typeof registry>>["associations"][number]) => boolean,
    open: () => void
  ) {
    if (lookingUp) return
    setLookingUp(true)
    try {
      setDestinations((await registry()).associations.filter(include))
      open()
    } catch (error) {
      console.error(error)
      appToast.error("Impossibile caricare il registro")
    } finally {
      setLookingUp(false)
    }
  }
  function openMerge() {
    void chooseDestination(
      (item) => item.registered && !item.deletedAt && item.status !== "archived",
      () => {
        // Each merge starts empty: never the destination or reason of one discarded before.
        setMergeDestination(null)
        setMergeReason("")
        mergeAttempt.current = null
        setMerging(true)
      }
    )
  }
  function openAdd() {
    addAttempt.current = null
    setAddEmail("")
    setAddRole("collaborator")
    setAddReason("")
    setAdding(true)
  }
  function askStatus(next: "active" | "suspended" | "archived", hide: boolean) {
    setReasonAction(
      next === "active"
        ? {
            title: "Riattiva associazione",
            description:
              a.status === "archived"
                ? "Le rappresentanze terminate restano revocate. La scheda non viene ripubblicata automaticamente."
                : "I referenti già autorizzati potranno modificare di nuovo la scheda.",
            action: (reason) => ({ action: "status", status: "active", hide: false, reason }),
          }
        : next === "archived"
          ? {
              title: "Archivia associazione",
              description:
                "Termina tutte le rappresentanze e chiude le richieste di accesso e gli inviti. Conserva lo storico e rimuove la scheda pubblica.",
              danger: true,
              action: (reason) => ({ action: "status", status: "archived", hide: true, reason }),
            }
          : {
              title: hide ? "Sospendi e oscura" : "Sospendi la gestione",
              description: hide
                ? "Blocca la gestione e rimuove la scheda dal sito."
                : "I referenti non potranno modificare la scheda. La versione pubblicata resta online.",
              danger: true,
              action: (reason) => ({ action: "status", status: "suspended", hide, reason }),
            }
    )
  }
  const manageable = a.registered && !a.deletedAt && a.status !== "archived"
  // As for approving a proposed profile, the backend publishes one only for an association that is not suspended.
  const publishable = manageable && a.status !== "suspended"
  const management = a.operator && !(a.deletedAt && a.mergedInto) && (
    <Menu>
      <MenuTrigger render={<Button variant="outline" />}>
        Gestione
        <ChevronDown aria-hidden data-icon="inline-end" className="text-(--pn-fg-muted)" />
      </MenuTrigger>
      <MenuContent className="w-64">
        {a.deletedAt ? (
          <MenuItem
            onClick={() =>
              setReasonAction({
                title: a.registered ? "Ripristina associazione" : "Ripristina domanda",
                description: a.registered
                  ? "Torna nel registro come archiviata: le rappresentanze terminate restano revocate e la scheda non torna sul sito. I suoi eventi tornano visibili."
                  : "La domanda di registrazione torna com’era: le richieste che l’eliminazione aveva chiuso si riaprono, nello stato in cui erano.",
                label: "Ripristina",
                action: (reason) => ({ action: "restore", reason }),
              })
            }
          >
            {a.registered ? "Ripristina associazione" : "Ripristina domanda"}
          </MenuItem>
        ) : (
          <>
            {publishable && (
              <MenuItem onClick={() => editProfile(undefined, true)}>Modifica e pubblica la scheda</MenuItem>
            )}
            {manageable && <MenuItem onClick={openAdd}>Aggiungi referente</MenuItem>}
            {/* Whoever started it closes it from its card: a reason would be dropped. */}
            {a.handover && handoverView(a, user.sub) !== "outgoing" && (
              <MenuItem
                onClick={() =>
                  setReasonAction({
                    title: "Chiudi il passaggio di consegne",
                    description:
                      "Per un passaggio fermo: si chiude senza cambiare ruoli né referenti, e chi l’ha avviato potrà avviarne uno nuovo. Il motivo resta nello storico dell’associazione.",
                    label: "Chiudi il passaggio",
                    action: (reason) => ({ action: "handoverCancel", reason }),
                  })
                }
              >
                Chiudi il passaggio di consegne
              </MenuItem>
            )}
            {a.registered && (
              <>
                <MenuSeparator />
                {a.status !== "active" && <MenuItem onClick={() => askStatus("active", false)}>Riattiva</MenuItem>}
                {a.status === "active" && (
                  <>
                    <MenuItem onClick={() => askStatus("suspended", false)}>Sospendi gestione</MenuItem>
                    <MenuItem onClick={() => askStatus("suspended", true)}>Sospendi e oscura</MenuItem>
                  </>
                )}
                {a.published && (
                  <MenuItem
                    onClick={() =>
                      setReasonAction({
                        title: "Rimuovi dal sito",
                        description: "Il record e i referenti rimangono nel registro.",
                        danger: true,
                        action: (reason) => ({ action: "unpublish", reason }),
                      })
                    }
                  >
                    Oscura scheda
                  </MenuItem>
                )}
                {a.status !== "archived" && <MenuItem onClick={() => askStatus("archived", true)}>Archivia</MenuItem>}
                <MenuSeparator />
                <MenuItem disabled={lookingUp} onClick={openMerge}>
                  Unisci a un’altra associazione
                </MenuItem>
              </>
            )}
            <MenuItem
              variant="destructive"
              onClick={() =>
                setReasonAction({
                  title: a.registered ? "Eliminare l’associazione?" : "Eliminare la domanda?",
                  description: a.registered
                    ? "Sparisce dal registro, dal sito e dagli elenchi dei referenti. Le rappresentanze terminano, le richieste aperte si chiudono e i suoi eventi vengono nascosti. Lo storico resta e il Direttivo può ripristinarla dalle associazioni eliminate."
                    : "La domanda di registrazione si chiude e sparisce dagli elenchi. Lo storico resta e il Direttivo può ripristinarla dalle associazioni eliminate.",
                  label: a.registered ? "Elimina associazione" : "Elimina domanda",
                  danger: true,
                  confirmName: a.name,
                  action: (reason) => ({ action: "delete", reason }),
                })
              }
            >
              {a.registered ? "Elimina associazione" : "Elimina domanda"}
            </MenuItem>
          </>
        )}
      </MenuContent>
    </Menu>
  )
  const working = a.requests.find((q) => q.kind === "content" && ["draft", "changes", "submitted"].includes(q.status))
  // A link to the proposal on Scheda pubblica (`?tab=profile&request=`, from "Da fare") opens on it, marked.
  const proposalFocused = tab === "profile" && !!working && request === working.id
  const proposalRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (proposalFocused) proposalRef.current?.scrollIntoView({ block: "nearest" })
  }, [proposalFocused])
  const publishLabel = a.publishedProfile ? "Proponi modifiche" : "Prepara la scheda da pubblicare"
  // Registration and publication are two requests: once the first is sent, the second is suggested as the next step.
  // A registration PoliNetwork asked to complete has been sent too: only one never sent keeps the next step back.
  const registrationSent =
    a.registered || a.requests.some((q) => q.kind === "registration" && ["submitted", "changes"].includes(q.status))
  const suggestPublication =
    !a.deletedAt &&
    !a.publishedProfile &&
    !working &&
    registrationSent &&
    (a.operator ? publishable : a.canEdit && (!a.registered || a.status === "active")) &&
    (tab === "home" || tab === "requests")
  const activeMembers = a.members.filter((member) => member.active)
  const handover = handoverView(a, user.sub)
  /** A new invitation starts empty, `role` preset; a failed send keeps its fields, since the dialog stays open. */
  function openInvite(nextRole: "responsible" | "collaborator", reason = "") {
    inviteAttempt.current = null
    setEmail("")
    setRole(nextRole)
    setExplanation(reason)
    setInviting(true)
  }
  /**
   * Completes the handover. Leaving ends the viewer's representation, so the page lands back on Associazioni, which
   * reloads; staying reloads this page.
   */
  async function completeHandover(leave: boolean) {
    if (!leave) return run({ action: "handoverComplete", leave }, { done: "Passaggio di consegne completato." })
    await send(
      parseForm(commandSchema, {
        action: "handoverComplete",
        leave,
        id: a.id,
        revision: a.revision,
        commandId: crypto.randomUUID(),
      })
    )
    try {
      await router.navigate({ to: "/dashboard/associations" })
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      appToast.warning(
        "Il passaggio è completato, ma la pagina non si è aggiornata. Ricaricala senza ripetere l’operazione."
      )
      return
    }
    appToast.success(`Passaggio di consegne completato: non rappresenti più ${a.name}.`)
  }
  const responsibleCount = activeMembers.filter((member) => member.role === "responsible").length
  /** `direct`: the Direttivo changes the registry's profile and publishes it at once, without a request. */
  function editProfile(q?: Request, direct = false) {
    const evidence =
      q?.kind === "registration"
        ? readAssociationEmail(q.explanation)
        : { email: "", explanation: q?.explanation ?? "" }
    profileAttempt.current = null
    setEdit({
      revision: a.revision,
      requestId: direct ? null : (q?.id ?? null),
      profile: direct ? a.profile : (q?.profile ?? a.profile),
      // A first profile needs no other reason: the field stays editable.
      explanation: direct ? "" : q || a.publishedProfile ? evidence.explanation : "Prima pubblicazione della scheda.",
      associationEmail: direct ? "" : evidence.email,
      canSend: !direct && (q?.kind === "registration" ? q.by === user.sub : a.canSubmit && profileCanFollow),
      registration: q?.kind === "registration",
      direct,
    })
  }
  async function saveDraftOnly() {
    setDraftError(null)
    try {
      await saveEditedProfile(true)
    } catch (error) {
      console.error(error)
      setDraftError(error instanceof Error ? error.message : "Impossibile salvare la bozza. Riprova.")
    }
  }
  function closeEditor() {
    setDraftError(null)
    profileAttempt.current = null
    setEdit(null)
    setLogoUploading(false)
  }
  function readyToSend(profile: Profile | null, explanation: string, registration = false) {
    return !!explanation.trim() && (registration || (!!profile?.descriptionIt.trim() && !!profile.descriptionEn.trim()))
  }
  /** `draftOnly`: a responsible saves without sending, as a collaborator always does. */
  async function saveEditedProfile(draftOnly = false) {
    if (!edit || submittingDialog || logoUploading) return
    const payload = {
      action: "save" as const,
      requestId: edit.requestId,
      profile: cleanProfile(edit.profile),
      explanation: withAssociationEmail(edit.explanation, edit.associationEmail),
    }
    const links = linkNumbers(edit.profile)
    setSubmittingDialog(true)
    try {
      if (edit.direct) {
        const action = { action: "publish" as const, profile: payload.profile, note: edit.explanation.trim() }
        // A publication saved whose answer was lost is confirmed by the same command ID, not refused as stale.
        const key = JSON.stringify([a.id, edit.revision, action.profile, action.note])
        if (publishAttempt.current?.key !== key) publishAttempt.current = { key, id: crypto.randomUUID() }
        await run(action, { links, revision: edit.revision, commandId: publishAttempt.current.id })
      } else if (!edit.canSend || draftOnly) {
        await run(payload, { links, revision: edit.revision })
      } else {
        const save = parseForm(
          saveProfileSchema,
          { ...payload, id: a.id, revision: edit.revision, commandId: crypto.randomUUID() },
          links
        )
        // An unsaved attempt is reused only while the form is unchanged, so a refused save never locks the fields.
        const attempt = reusableProfileAttempt(profileAttempt.current, save) ?? {
          save,
          submitId: crypto.randomUUID(),
          saved: false,
        }
        profileAttempt.current = attempt
        try {
          await submitProfile(
            attempt,
            (data) => change({ data }),
            (id) => loadAssociation({ data: { id } })
          )
        } catch (error) {
          console.error(error)
          if (attempt.saved) await reload()
          if (error instanceof StaleProfileSubmission) {
            // The edits are saved, but someone changed the draft since: it is sent from the page once reviewed.
            closeEditor()
            appToast.error(
              "Le modifiche sono state salvate, ma nel frattempo la bozza è cambiata. Controllala e inviala dalla pagina."
            )
            return
          }
          const message = portalSubmissionError(
            error instanceof Error ? error.message : "",
            "Impossibile confermare l’invio. Riprova."
          )
          throw new Error(attempt.saved ? `Le modifiche sono state salvate. ${message}` : message, { cause: error })
        }
        if (await reload()) appToast.success("Richiesta inviata a PoliNetwork.")
      }
      closeEditor()
    } finally {
      setSubmittingDialog(false)
    }
  }
  function submitButton(q: Request) {
    const label = q.status === "changes" ? "Invia integrazioni" : "Invia a PoliNetwork"
    return (
      <Button
        variant={q.status === "changes" ? "outline" : "default"}
        disabled={busy || !readyToSend(q.profile, q.explanation, q.kind === "registration")}
        onClick={() => void immediate({ action: "submit", requestId: q.id })}
      >
        {label}
      </Button>
    )
  }
  function askReview(q: Request, decision: "approve" | "changes" | "reject") {
    setReasonAction({
      revision: a.revision,
      title:
        decision === "approve"
          ? `Approva ${statusLabel[q.kind].toLowerCase()}`
          : decision === "changes"
            ? "Richiedi integrazioni"
            : "Rifiuta richiesta",
      description:
        q.kind === "registration"
          ? "L’approvazione crea il collegamento al primo responsabile. La scheda non viene pubblicata."
          : q.kind === "content"
            ? "L’approvazione sostituisce la versione pubblicata con questa proposta."
            : "Verifica la persona e il suo ruolo prima di concedere o cambiare l’accesso.",
      label:
        decision === "approve"
          ? q.kind === "content"
            ? "Approva e pubblica"
            : "Approva richiesta"
          : decision === "changes"
            ? "Invia richiesta di integrazione"
            : "Rifiuta richiesta",
      danger: decision === "reject",
      initialRole: q.kind === "access" && decision === "approve" ? q.role : undefined,
      action: (reason, role) => ({ action: "review", requestId: q.id, decision, reason, role }),
    })
  }
  return (
    <>
      <PageBar
        back={{
          label: focused ? (a.operator ? "Richieste del Direttivo" : "Le mie richieste") : "Associazioni",
          link: { to: "/dashboard/associations", search: { view: focused ? "requests" : "registry" } },
        }}
        crumb="Associazioni"
        context={a.name}
      />
      <PageContent width="record">
        <div className="space-y-6">
          <RecordHeader
            title={a.name}
            avatar={a.registered && <AssociationMark name={a.name} logo={a.publishedProfile?.logo ?? null} />}
            badge={a.operator && a.handover && <PortalBadge tone="warning">Passaggio in corso</PortalBadge>}
            meta={
              a.deletedAt ? "Eliminata" : a.registered ? statusLabel[a.role ?? a.status] : "Domanda di registrazione"
            }
            actions={management}
          />
          {a.deletedAt && (
            <InlineAlert tone="danger">
              {a.mergedInto ? (
                <>
                  Associazione unita a un’altra il {dateFormat.format(new Date(a.deletedAt))}: referenti ed eventi sono
                  passati lì.{" "}
                  <Link to="/dashboard/associations/$id" params={{ id: a.mergedInto }} className="underline">
                    Apri l’associazione
                  </Link>
                </>
              ) : (
                `Associazione eliminata il ${dateFormat.format(new Date(a.deletedAt))}. La vede solo il Direttivo, che può ripristinarla da Gestione.`
              )}
            </InlineAlert>
          )}
          {a.unrepresented && a.registered && a.operator && tab === "members" && (
            <InlineAlert tone="warning">
              Nessun responsabile attivo. Invita un referente o esamina una richiesta di accesso.
            </InlineAlert>
          )}
          {a.status === "suspended" && (
            <InlineAlert tone="warning">
              {a.operator
                ? "La gestione è sospesa. Riattiva l’associazione da Gestione prima di approvare richieste."
                : "La gestione è sospesa. Puoi consultare le richieste e contattare PoliNetwork per la riattivazione."}
            </InlineAlert>
          )}
          {created && registrationSent && (
            <p role="status" className="flex items-center gap-2 text-sm font-medium">
              <CircleCheck aria-hidden className="size-4 text-(--pn-success-fg)" />
              {a.registered
                ? "Associazione aggiunta al registro."
                : "Richiesta di registrazione inviata a PoliNetwork."}
            </p>
          )}
          {suggestPublication && (
            <section className={panelClass}>
              <h2 className="font-semibold">Prossimo passo: metti online l’associazione</h2>
              <p className="text-sm text-(--pn-fg-muted)">
                {a.operator
                  ? "È nel registro interno ma non compare sul sito di PoliNetwork. Completa la scheda con descrizioni, logo e link e pubblicala."
                  : a.registered
                    ? "È nel registro interno ma non compare sul sito di PoliNetwork. Prepara la scheda con descrizioni, logo e link: PoliNetwork la controlla e la pubblica."
                    : "Intanto puoi preparare la scheda per il sito, con descrizioni, logo e link. È una richiesta separata: PoliNetwork la pubblica dopo aver approvato la registrazione."}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button size="lg" onClick={() => (a.operator ? editProfile(undefined, true) : editProfile())}>
                  <Globe2 data-icon="inline-start" aria-hidden />
                  {a.operator ? "Prepara e pubblica la scheda" : "Prepara la scheda per il sito"}
                </Button>
                <span className="text-sm text-(--pn-fg-muted)">Puoi farlo anche più tardi.</span>
              </div>
            </section>
          )}
          {fullRecord && (
            <PortalTabs
              label="Sezioni dell’associazione"
              current={tab}
              tabs={[
                ...(a.registered && !a.deletedAt ? [{ id: "home", label: "Home", icon: House } as const] : []),
                { id: "profile", label: "Scheda pubblica", icon: Globe2 },
                ...(a.registered ? [{ id: "contacts", label: "Contatti", icon: Mail } as const] : []),
                ...(events ? [{ id: "events", label: "Eventi", icon: CalendarDays } as const] : []),
                ...(promotions ? [{ id: "promozioni", label: "Promozioni", icon: Megaphone } as const] : []),
                ...(credits ? [{ id: "crediti", label: "Crediti", icon: Coins } as const] : []),
                { id: "requests", label: "Richieste", icon: ClipboardList },
                ...(a.registered ? [{ id: "members", label: "Referenti", icon: UsersRound } as const] : []),
                { id: "activity", label: "Attività", icon: Activity },
              ]}
              renderLink={(id, props) => (
                <Link
                  to="/dashboard/associations/$id"
                  params={{ id: a.id }}
                  search={{ tab: id }}
                  activeOptions={{ exact: true }}
                  {...props}
                />
              )}
            />
          )}
          {tab === "home" && a.registered && (
            <AssociationOverview association={a} events={events ?? []} promotions={promotions ?? []} home={home} />
          )}
          {tab === "profile" && (
            <div className="space-y-5">
              <section className="space-y-4">
                <SectionHeading
                  title="Scheda sul sito"
                  action={
                    a.operator
                      ? publishable && <Button onClick={() => editProfile(undefined, true)}>Modifica e pubblica</Button>
                      : !working && a.canEdit && <Button onClick={() => editProfile()}>{publishLabel}</Button>
                  }
                />
                {a.publishedProfile ? (
                  <ProfilePreview
                    profile={a.publishedProfile}
                    badge={<PortalBadge tone="success">Pubblicata</PortalBadge>}
                  />
                ) : (
                  <div className={panelClass}>
                    <PortalBadge tone="neutral">Non pubblicata</PortalBadge>
                    <p className="text-sm text-(--pn-fg-muted)">
                      La scheda sarà visibile dopo l’approvazione di PoliNetwork.
                    </p>
                    {a.registered && (
                      <details className="border-t border-(--pn-line) pt-3">
                        <summary className="cursor-pointer text-sm font-medium">Dati interni del registro</summary>
                        <div className="pt-3">
                          <ProfilePreview profile={a.profile} />
                        </div>
                      </details>
                    )}
                  </div>
                )}
              </section>
              {working && (
                <section
                  ref={proposalRef}
                  className={cn(panelClass, proposalFocused && "border-(--pn-accent) bg-(--pn-accent-soft)")}
                >
                  <SectionHeading title="Proposta di aggiornamento" action={<RequestStatus request={working} />} />
                  {working.response && working.status === "changes" && (
                    <InlineAlert tone="warning">
                      <p className="whitespace-pre-wrap">
                        <Sensitive>{working.response}</Sensitive>
                      </p>
                    </InlineAlert>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {a.canEdit && working.status !== "submitted" && (
                      <Button
                        variant={
                          a.canSubmit && working.status === "draft" && readyToSend(working.profile, working.explanation)
                            ? "outline"
                            : "default"
                        }
                        onClick={() => editProfile(working)}
                      >
                        {working.status === "changes" ? "Modifica per integrare" : "Modifica bozza"}
                      </Button>
                    )}
                    {working.status === "draft" &&
                      a.canSubmit &&
                      readyToSend(working.profile, working.explanation) &&
                      submitButton(working)}
                    <Button
                      variant={working.status === "submitted" && a.operator ? "default" : "outline"}
                      onClick={() => void navigate({ search: { tab: "requests", request: working.id } })}
                    >
                      {working.status === "submitted" && a.operator ? "Valuta proposta" : "Apri richiesta"}
                    </Button>
                  </div>
                  {working.profile && (
                    <details className="border-t border-(--pn-line) pt-3">
                      <summary className="cursor-pointer text-sm font-medium">Vedi anteprima della proposta</summary>
                      <div className="pt-3">
                        <ProfilePreview profile={working.profile} />
                      </div>
                    </details>
                  )}
                </section>
              )}
            </div>
          )}
          {tab === "contacts" && a.registered && (
            <ContactsTab
              association={a}
              // As the backend: its representatives and the Direttivo, only while the association is active.
              editable={!a.deletedAt && a.status === "active" && (a.operator || !!a.role)}
              collaborate={!a.deletedAt && a.status === "active" && !!a.role}
              highlight={highlightedContact}
              onSaveContacts={(contacts, done, revision) => run({ action: "contacts", contacts }, { done, revision })}
              onCollaboration={(open, contactId) =>
                run(
                  { action: "collaboration", open, contactId },
                  {
                    done:
                      open === a.collaboration.open
                        ? "Contatto per le collaborazioni salvato."
                        : open
                          ? "Associazione aperta a collaborazioni."
                          : "Collaborazioni chiuse.",
                  }
                )
              }
            />
          )}
          {tab === "events" && events === "unavailable" && (
            <InlineAlert tone="danger">Impossibile caricare gli eventi. Ricarica la pagina tra poco.</InlineAlert>
          )}
          {tab === "events" && events && events !== "unavailable" && (
            <EventsTab
              associationId={a.id}
              events={events}
              actions={home === "unavailable" ? "unavailable" : eventActions(home.items, a.id)}
              canCreate={!!a.role && a.status === "active"}
            />
          )}
          {tab === "promozioni" && promotions === "unavailable" && (
            <InlineAlert tone="danger">
              Impossibile caricare le richieste di promozione. Ricarica la pagina tra poco.
            </InlineAlert>
          )}
          {tab === "promozioni" && promotions && promotions !== "unavailable" && (
            <PromotionsTab
              associationId={a.id}
              promotions={promotions}
              canCreate={!!a.role && a.status === "active"}
              canSend={a.role === "responsible"}
            />
          )}
          {tab === "crediti" && credits && <CreditsTab account={credits.account} rules={credits.rules} />}
          {tab === "requests" && (
            <div className="space-y-4">
              {focused && (
                <Button variant="outline" size="sm" onClick={() => setTab("requests")}>
                  <ArrowLeft data-icon="inline-start" aria-hidden />
                  Tutte le richieste dell’associazione
                </Button>
              )}
              {!a.requests.length && <p className="text-sm text-(--pn-fg-muted)">Non ci sono richieste.</p>}
              {/* The list is a table: each request opens on its own, with its details and actions. */}
              {!focused && a.requests.length > 0 && (
                <AssociationRequestTable associationId={a.id} requests={listedRequests} />
              )}
              {focused &&
                [focused].map((q) => {
                  const evidence =
                    q.kind === "registration" || q.kind === "access"
                      ? readAssociationEmail(q.explanation)
                      : { email: "", explanation: q.explanation }
                  const inReview = a.operator && q.status === "submitted"
                  const awaitingAcceptance = (q.kind === "membership" || q.kind === "access") && !q.accepted
                  const personName = [q.requesterIdentity?.givenName, q.requesterIdentity?.familyName]
                    .filter(Boolean)
                    .join(" ")
                  const accountEmail = q.kind === "membership" && q.accepted ? q.targetEmail : q.email
                  const nameProvenance = q.requesterIdentity?.nameVerified
                  const showIdentity = q.kind === "access" || q.kind === "registration" || !!q.requesterIdentity
                  const canChangeProfile =
                    q.kind === "content" ? a.canEdit : q.kind === "registration" && q.by === user.sub
                  const showProfile = inReview || focused || (canChangeProfile && isOpenRequest(q))
                  const compareTo = q.kind === "content" && isOpenRequest(q) ? a.publishedProfile : null
                  const changedMember =
                    q.kind === "membership" && (q.membershipSource === "member" || q.remove) && isOpenRequest(q)
                      ? a.members.find((member) => member.active && member.sub === q.targetSub)
                      : undefined
                  // A profile sent with a registration is published only once the association is registered.
                  const unregisteredProfile = q.kind === "content" && !a.registered
                  const approvalBlocked =
                    a.status === "archived" || a.status === "suspended" || awaitingAcceptance || unregisteredProfile
                  const canSend =
                    (q.status === "draft" || q.status === "changes") &&
                    (q.kind === "content"
                      ? a.canSubmit && profileCanFollow
                      : q.kind === "registration" && q.by === user.sub)
                  return (
                    <section key={q.id} className={panelClass}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-semibold">{requestTitle(q)}</h2>
                        <RequestStatus request={q} className={listStatusWidth} />
                      </div>
                      <KeyValueList
                        items={[
                          { key: "Inviata da", value: <Sensitive>{q.byName}</Sensitive> },
                          ...(showIdentity
                            ? [
                                // On a proposal, these describe the invited person, not who sent it.
                                ...(personName
                                  ? [
                                      {
                                        key: q.kind === "membership" ? "Persona invitata" : "Nome e cognome",
                                        value: <Sensitive>{personName}</Sensitive>,
                                      },
                                    ]
                                  : []),
                                ...(nameProvenance === undefined
                                  ? []
                                  : [{ key: "Nome in Auth", value: nameProvenance ? "Verificato" : "Dichiarato" }]),
                                {
                                  key:
                                    q.kind !== "membership"
                                      ? "Email dell’account"
                                      : q.accepted
                                        ? "Email dell’account che ha accettato"
                                        : "Email invitata",
                                  value: accountEmail ? (
                                    <SensitiveLink
                                      className="break-all underline"
                                      href={`mailto:${encodeURIComponent(accountEmail)}`}
                                    >
                                      <Sensitive>{accountEmail}</Sensitive>
                                    </SensitiveLink>
                                  ) : (
                                    "Non disponibile"
                                  ),
                                },
                              ]
                            : []),
                          { key: "Data", value: dateFormat.format(new Date(q.createdAt)) },
                          ...((q.kind === "membership" || q.kind === "access") &&
                          (q.targetName || q.email) &&
                          (q.targetName || q.email) !== q.byName
                            ? [{ key: "Per", value: <Sensitive>{q.targetName || q.email}</Sensitive> }]
                            : []),
                          ...((q.kind === "membership" || q.kind === "access") && !q.remove && !changedMember
                            ? [{ key: "Ruolo richiesto", value: statusLabel[q.role] }]
                            : []),
                          ...(evidence.email
                            ? [
                                {
                                  key: "Email dell’associazione dichiarata",
                                  value: (
                                    <span className="break-all">
                                      <Sensitive>{evidence.email}</Sensitive>
                                    </span>
                                  ),
                                },
                              ]
                            : []),
                          ...(q.verification?.method === "email"
                            ? [
                                {
                                  key: "Recapito indicato",
                                  value: (
                                    <SensitiveLink
                                      className="break-all underline"
                                      href={`mailto:${encodeURIComponent(q.verification.email)}`}
                                    >
                                      <Sensitive>{q.verification.email}</Sensitive>
                                    </SensitiveLink>
                                  ),
                                },
                              ]
                            : []),
                          ...(q.verification?.method === "message"
                            ? [
                                {
                                  key: "Verifica",
                                  value:
                                    // The applicant writes from here too, if they closed the request before writing.
                                    q.by === user.sub && isOpenRequest(q) ? (
                                      <SensitiveLink
                                        className="break-all underline"
                                        href={
                                          q.verification.channel === "email"
                                            ? mailtoHref(q.verification.to, accessMessage(a.profile.name).subject)
                                            : whatsappHref(q.verification.to, accessMessage(a.profile.name).text)
                                        }
                                        {...(q.verification.channel === "whatsapp" && {
                                          target: "_blank",
                                          rel: "noreferrer",
                                        })}
                                      >
                                        {q.verification.channel === "email"
                                          ? sensitive`Scrivi a ${q.verification.to}`
                                          : sensitive`Scrivi su WhatsApp al ${q.verification.to}`}
                                      </SensitiveLink>
                                    ) : q.verification.channel === "email" ? (
                                      <span className="break-all">
                                        Email a <Sensitive>{q.verification.to}</Sensitive>
                                      </span>
                                    ) : (
                                      sensitive`Messaggio WhatsApp al ${q.verification.to}`
                                    ),
                                },
                              ]
                            : []),
                          ...(q.verification?.method === "phone"
                            ? [
                                {
                                  key: "Telefono indicato",
                                  value: (
                                    <SensitiveLink
                                      className="break-all underline"
                                      href={`tel:${q.verification.phone.replace(/[^+\d]/g, "")}`}
                                    >
                                      <Sensitive>{q.verification.phone}</Sensitive>
                                    </SensitiveLink>
                                  ),
                                },
                              ]
                            : []),
                        ]}
                      />
                      {q.canConfirmAccess && (
                        <p className="text-sm text-(--pn-fg-muted)">
                          Conferma se conosci la persona e può rappresentare la tua associazione. Con la conferma
                          ottiene subito l’accesso.
                        </p>
                      )}
                      {/* What happens next, for the applicant: a responsible asked to confirm reads their own line above. */}
                      {!a.operator && q.status === "submitted" && (q.kind !== "access" || q.by === user.sub) && (
                        <p className="text-sm text-(--pn-fg-muted)">
                          {awaitingAcceptance
                            ? "La persona invitata deve accettare con il proprio account prima della verifica di PoliNetwork."
                            : awaitsResponsible(q)
                              ? "La richiesta è in attesa della conferma di un responsabile dell’associazione."
                              : q.kind === "registration"
                                ? "PoliNetwork sta verificando l’associazione e il tuo ruolo. Dopo l’approvazione potrai gestire l’associazione."
                                : q.kind === "access"
                                  ? q.verification?.method === "message"
                                    ? "PoliNetwork verifica il tuo ruolo quando riceve il tuo messaggio: se non l’hai ancora mandato, usa il link qui sopra."
                                    : "PoliNetwork sta verificando il tuo ruolo. Potrai gestire l’associazione quando la richiesta sarà approvata."
                                  : "La richiesta è in attesa di una decisione di PoliNetwork."}
                        </p>
                      )}
                      {!a.operator &&
                        a.role &&
                        q.status === "approved" &&
                        (q.kind === "registration" || (q.kind === "access" && q.targetSub === user.sub)) && (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-sm text-(--pn-fg-muted)">
                              Ora puoi gestire l’associazione con il tuo account.
                            </p>
                            <Button variant="outline" onClick={() => setTab("profile")}>
                              Vai alla scheda
                            </Button>
                          </div>
                        )}
                      {q.profile && showProfile && compareTo && (
                        <ProfileComparison
                          published={compareTo}
                          proposed={q.profile}
                          personal={a.operator || !!a.role}
                        />
                      )}
                      {evidence.explanation && (
                        <div className="space-y-1.5">
                          <p className="text-[13px] font-medium text-(--pn-fg-muted)">Motivazione</p>
                          <p className="rounded-lg bg-(--pn-muted) p-3 text-sm whitespace-pre-wrap">
                            <Sensitive>{evidence.explanation}</Sensitive>
                          </p>
                        </div>
                      )}
                      {changedMember && (
                        <dl className="grid gap-3 rounded-lg border border-(--pn-line) bg-(--pn-muted) p-3 text-sm sm:grid-cols-2">
                          <div>
                            <dt className="text-xs text-(--pn-fg-muted)">Ruolo attuale</dt>
                            <dd>{statusLabel[changedMember.role]}</dd>
                          </div>
                          <div>
                            <dt className="text-xs text-(--pn-fg-muted)">Ruolo proposto</dt>
                            <dd className="font-medium">{q.remove ? "Rimozione dell’accesso" : statusLabel[q.role]}</dd>
                          </div>
                        </dl>
                      )}
                      {q.kind === "membership" && q.targetEmail && (
                        <p className="text-sm text-(--pn-fg-muted)">
                          Invito inviato a <Sensitive>{q.email}</Sensitive> · accettato dall’account{" "}
                          <Sensitive>{q.targetEmail}</Sensitive>
                        </p>
                      )}
                      {q.kind === "membership" &&
                        q.targetEmail &&
                        q.targetEmail.toLowerCase() !== q.email.toLowerCase() && (
                          <InlineAlert tone="warning">
                            L’invito è stato accettato da un account con un indirizzo diverso da quello invitato.
                            Verifica l’identità prima di approvare.
                          </InlineAlert>
                        )}
                      {q.response && (
                        <div className="rounded-lg bg-(--pn-muted) p-3 text-sm">
                          <p className="font-medium">
                            {q.responsibleResponse
                              ? "Risposta di un responsabile"
                              : q.activatedByInvite
                                ? "Accesso attivato con l’invito"
                                : "Risposta di PoliNetwork"}
                            {q.decidedBy && sensitive` · ${q.decidedBy}`}
                          </p>
                          <p className="whitespace-pre-wrap">
                            <Sensitive>{q.response}</Sensitive>
                          </p>
                        </div>
                      )}
                      {q.profile && showProfile && !compareTo && (
                        <div className="space-y-3 rounded-lg border border-(--pn-line) p-4">
                          <h3 className="font-semibold">
                            {q.kind === "registration" ? "Dati della registrazione" : "Scheda proposta"}
                          </h3>
                          {q.kind === "content" && isOpenRequest(q) && (
                            <p className="text-sm text-(--pn-fg-muted)">
                              Al momento sul sito non c’è una scheda per questa associazione. La proposta sarà la
                              versione pubblicata se approvata.
                            </p>
                          )}
                          <ProfilePreview profile={q.profile} />
                        </div>
                      )}
                      {q.profile && !showProfile && (
                        <Link
                          to="/dashboard/associations/$id"
                          params={{ id: a.id }}
                          search={{ tab: "requests", request: q.id }}
                          className="text-sm underline"
                        >
                          Vedi i dati della richiesta
                        </Link>
                      )}
                      {inReview && approvalBlocked && (
                        <InlineAlert tone="warning">
                          {awaitingAcceptance
                            ? "Potrai approvare quando la persona invitata avrà accettato."
                            : unregisteredProfile
                              ? "Approva prima la registrazione: la scheda si pubblica solo per un’associazione registrata."
                              : "Riattiva l’associazione prima di approvare."}
                        </InlineAlert>
                      )}
                      {q.redirectId && (
                        <Link
                          to="/dashboard/associations/$id"
                          params={{ id: q.redirectId }}
                          search={{ tab: "requests" }}
                          className="text-sm underline"
                        >
                          Apri la richiesta sul record esistente
                        </Link>
                      )}
                      {canSend && (
                        <p className="text-sm text-(--pn-fg-muted)">
                          {q.kind === "content"
                            ? "Per inviare la proposta servono entrambe le descrizioni e una motivazione per PoliNetwork."
                            : "Verifica i dati e spiega il tuo ruolo prima di inviare la registrazione a PoliNetwork."}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2 border-t border-(--pn-line) pt-4 empty:hidden">
                        {q.canConfirmAccess && (
                          <>
                            <ConfirmDialog
                              tone="primary"
                              title={unlessPrivate(
                                `Concedere l’accesso a ${q.targetName ?? q.byName}?`,
                                "Concedere l’accesso?"
                              )}
                              description="Diventa subito collaboratore dell’associazione e la richiesta si chiude."
                              confirmLabel="Concedi accesso"
                              cancelLabel="Annulla"
                              onConfirm={() => answerAccess(q.id, "confirm")}
                              trigger={<Button disabled={busy}>Conferma e concedi accesso</Button>}
                            />
                            <ConfirmDialog
                              title={unlessPrivate(
                                `Respingere la richiesta di ${q.targetName ?? q.byName}?`,
                                "Respingere la richiesta?"
                              )}
                              description="La richiesta si chiude come respinta e la persona riceve un’email. Non si può annullare."
                              confirmLabel="Respingi"
                              cancelLabel="Annulla"
                              onConfirm={() => answerAccess(q.id, "decline")}
                              trigger={
                                <Button variant="outline" disabled={busy}>
                                  Non confermare
                                </Button>
                              }
                            />
                          </>
                        )}
                        {inReview && (
                          <>
                            <Button disabled={approvalBlocked} onClick={() => askReview(q, "approve")}>
                              {q.kind === "content"
                                ? "Approva e pubblica"
                                : q.kind === "registration"
                                  ? "Approva registrazione"
                                  : "Approva richiesta"}
                            </Button>
                            <Button variant="outline" onClick={() => askReview(q, "changes")}>
                              Chiedi integrazioni
                            </Button>
                            <Button
                              variant="outline"
                              className={buttonTones.dangerOutline}
                              onClick={() => askReview(q, "reject")}
                            >
                              Rifiuta
                            </Button>
                          </>
                        )}
                        {inReview && q.kind === "registration" && (
                          <Button
                            variant="outline"
                            disabled={lookingUp}
                            onClick={async () => {
                              if (lookingUp) return
                              setLookingUp(true)
                              try {
                                setDestinations(
                                  (await registry()).associations.filter(
                                    (item) => item.registered && item.status === "active"
                                  )
                                )
                                // Each transfer starts empty: never the destination or reason of one discarded before.
                                setDestination(null)
                                setRedirectReason("")
                                redirectAttempt.current = null
                                setRedirecting({ id: q.id, revision: a.revision })
                              } catch (error) {
                                console.error(error)
                                appToast.error("Impossibile caricare il registro")
                              } finally {
                                setLookingUp(false)
                              }
                            }}
                          >
                            Collega a un record esistente
                          </Button>
                        )}
                        {canChangeProfile && (q.status === "draft" || q.status === "changes") && (
                          <Button
                            variant={
                              q.status === "changes" || (q.kind === "content" && !a.canSubmit) ? "default" : "outline"
                            }
                            onClick={() => editProfile(q)}
                          >
                            {q.status === "changes" ? "Modifica per integrare" : "Modifica bozza"}
                          </Button>
                        )}
                        {canSend && submitButton(q)}
                        {q.status === "changes" &&
                          !q.profile &&
                          (q.kind === "membership"
                            ? (q.by === user.sub && a.canManage) ||
                              // As the backend: only an invitation's invitee answers, never an older request without its source.
                              (q.membershipSource === "invite" && q.accepted && q.targetSub === user.sub)
                            : q.by === user.sub) &&
                          ((q.kind !== "membership" && q.kind !== "access") || a.status === "active" || a.operator) && (
                            <Button
                              onClick={() =>
                                setReasonAction({
                                  title: "Rispondi a PoliNetwork",
                                  label: "Invia risposta",
                                  initial: q.reply ?? "",
                                  action: (reason) => ({ action: "reply", requestId: q.id, explanation: reason }),
                                })
                              }
                            >
                              Invia le integrazioni
                            </Button>
                          )}
                        {/* Only whoever sent it withdraws a request, or for a profile the association's referenti:
                          the Direttivo answers it instead. */}
                        {!a.operator &&
                          ["draft", "submitted", "changes"].includes(q.status) &&
                          (q.kind === "content" ? a.canSubmit && (!!a.role || q.by === user.sub) : q.by === user.sub) &&
                          (q.kind !== "membership" || a.canManage) && (
                            <Button
                              variant="outline"
                              className={buttonTones.dangerOutline}
                              onClick={() =>
                                setReasonAction({
                                  title: "Ritira richiesta",
                                  description:
                                    "Per inviarla di nuovo sarà necessaria una nuova richiesta. Gli inviti collegati non saranno più validi.",
                                  danger: true,
                                  required: false,
                                  action: () => ({ action: "withdraw", requestId: q.id }),
                                })
                              }
                            >
                              Ritira richiesta
                            </Button>
                          )}
                      </div>
                      {q.kind === "access" && q.by === user.sub && isOpenRequest(q) && (
                        <SupportContactsLine contacts={contacts} associationName={a.profile.name} />
                      )}
                    </section>
                  )
                })}
            </div>
          )}
          {tab === "members" && handover === "outgoing" && (
            <HandoverCard
              association={a}
              onInvite={() => openInvite("responsible", "Passaggio di consegne: nuovo responsabile dell’associazione.")}
              onSaveContacts={(contacts, done, revision) => run({ action: "contacts", contacts }, { done, revision })}
              onConfirm={(step) =>
                run(
                  { action: "handoverConfirm", contactIds: [], ...step },
                  { done: step.step === "contacts" ? "Contatti personali confermati." : "Lavori aperti confermati." }
                )
              }
              onComplete={completeHandover}
              onCancel={() =>
                run({ action: "handoverCancel", reason: "" }, { done: "Passaggio di consegne annullato." })
              }
            />
          )}
          {tab === "members" && (handover === "responsible" || handover === "operator") && (
            <HandoverNotice association={a} operator={handover === "operator"} />
          )}
          {tab === "members" && (
            <section className={panelClass}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-medium">Referenti autorizzati</h2>
                <div className="flex flex-wrap gap-2">
                  {handover === "start" && <HandoverStartButton onStart={() => run({ action: "handoverStart" })} />}
                  {a.operator && manageable && <Button onClick={openAdd}>Aggiungi referente</Button>}
                  {a.canManage && a.registered && a.status === "active" && (
                    <Button variant={a.operator ? "outline" : "default"} onClick={() => openInvite("collaborator")}>
                      Invita referente
                    </Button>
                  )}
                </div>
              </div>
              <p className="text-sm text-(--pn-fg-muted)">
                {a.operator
                  ? "Il Direttivo aggiunge subito chi ha già un account, oppure invita per email chi deve ancora accedere. Ruoli e revoche cambiano subito. I collaboratori preparano le schede, i responsabili le inviano."
                  : "Chi inviti ottiene subito l’accesso se accetta con l’indirizzo invitato; con un altro account, PoliNetwork verifica il collegamento. I cambi di ruolo e le rimozioni passano da PoliNetwork. I collaboratori preparano le schede, i responsabili le inviano."}
              </p>
              {activeMembers.map((m) => {
                const self = m.sub === user.sub
                const lastResponsible = m.role === "responsible" && responsibleCount === 1
                // As in the backend: any open request blocks a role change, only another removal blocks a removal.
                const open = a.requests.filter(
                  (q) =>
                    (q.kind === "membership" || q.kind === "access") &&
                    q.targetSub === m.sub &&
                    (q.status === "submitted" || q.status === "changes")
                )
                const pending = open.length > 0
                const canPropose =
                  !a.operator && a.canManage && a.registered && a.status === "active" && !self && !lastResponsible
                const canChangeRole = canPropose && !pending
                const canRemove = canPropose && !open.some((q) => q.remove)
                const nextRole = m.role === "responsible" ? "collaborator" : "responsible"
                // The Direttivo changes a role at once; the last responsible steps down only once another is named.
                const canSetRole = a.operator && manageable && !(lastResponsible && nextRole === "collaborator")
                const changeRoleLabel = nextRole === "collaborator" ? "Rendi collaboratore" : "Rendi responsabile"
                return (
                  <div
                    key={m.sub}
                    className="flex flex-wrap items-center justify-between gap-3 border-t border-(--pn-line) pt-4"
                  >
                    <div>
                      <p className="font-medium">
                        <Sensitive>{m.name}</Sensitive>
                        {self && " (tu)"}
                      </p>
                      <p className="text-sm text-(--pn-fg-muted)">
                        {lastResponsible ? "Unico responsabile" : statusLabel[m.role]}
                        {pending && " · Richiesta in corso"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {canSetRole && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setReasonAction({
                              title: changeRoleLabel,
                              description: (
                                <>
                                  <Sensitive>{m.name}</Sensitive>{" "}
                                  {[
                                    `diventa subito ${statusLabel[nextRole].toLowerCase()}.`,
                                    // As in the backend: only a pending change of this person's role is closed.
                                    open.some((q) => q.kind === "membership" && !q.remove) &&
                                      "La proposta di cambio di ruolo in corso per questa persona viene chiusa.",
                                    open.some((q) => q.remove) && "La richiesta di rimozione in corso resta aperta.",
                                    m.role === "responsible" &&
                                      a.requests.some(
                                        (q) =>
                                          q.kind === "membership" &&
                                          q.by === m.sub &&
                                          !q.staffProposal &&
                                          (q.status === "submitted" || q.status === "changes")
                                      ) &&
                                      "Le proposte sui referenti fatte da questa persona e ancora aperte vengono chiuse.",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                </>
                              ),
                              label: "Cambia ruolo",
                              action: (reason) => ({ action: "role", sub: m.sub, role: nextRole, reason }),
                            })
                          }
                        >
                          {changeRoleLabel}
                        </Button>
                      )}
                      {canChangeRole && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            setReasonAction({
                              title: changeRoleLabel,
                              description: (
                                <>
                                  Invii a PoliNetwork una proposta per rendere <Sensitive>{m.name}</Sensitive>{" "}
                                  {statusLabel[nextRole].toLowerCase()}.
                                </>
                              ),
                              label: "Invia proposta",
                              action: (reason) => ({
                                action: "membership",
                                sub: m.sub,
                                role: nextRole,
                                remove: false,
                                explanation: reason,
                              }),
                            })
                          }
                        >
                          {changeRoleLabel}
                        </Button>
                      )}
                      {canRemove && (
                        <Button
                          variant="outline"
                          className={buttonTones.dangerOutline}
                          onClick={() =>
                            setReasonAction({
                              title: "Proponi rimozione",
                              description: sensitive`${m.name} perderà l’accesso dopo l’approvazione di PoliNetwork.`,
                              label: "Invia proposta",
                              danger: true,
                              action: (reason) => ({
                                action: "membership",
                                sub: m.sub,
                                role: m.role,
                                remove: true,
                                explanation: reason,
                              }),
                            })
                          }
                        >
                          Proponi rimozione
                        </Button>
                      )}
                      {a.operator && !self && (
                        <Button
                          variant="outline"
                          className={buttonTones.dangerOutline}
                          onClick={() =>
                            setReasonAction({
                              title: "Revoca accesso immediatamente",
                              description:
                                "La revoca è immediata anche se è l’ultimo responsabile. Lo storico viene conservato.",
                              danger: true,
                              action: (reason) => ({ action: "revoke", sub: m.sub, reason }),
                            })
                          }
                        >
                          Revoca
                        </Button>
                      )}
                      {self && (
                        <Button
                          variant="outline"
                          className={buttonTones.dangerOutline}
                          onClick={() =>
                            setReasonAction({
                              title: "Rinuncia all’accesso",
                              description:
                                "Per tornare a gestire questa associazione dovrai richiedere nuovamente accesso.",
                              danger: true,
                              action: (reason) => ({ action: "leave", reason }),
                            })
                          }
                        >
                          Rinuncia all’accesso
                        </Button>
                      )}
                    </div>
                  </div>
                )
              })}
            </section>
          )}
          {tab === "activity" && (
            <div className="space-y-5">
              <section className={panelClass}>
                <h2 className="font-medium">Storico</h2>
                {[...a.events].reverse().map((e) => (
                  <div key={e.id} className="border-t border-(--pn-line) pt-3 text-sm">
                    <p>{eventLabel(e.action)}</p>
                    <p className="text-(--pn-fg-muted)">
                      <Sensitive>{e.actor}</Sensitive> · {dateTimeFormat.format(new Date(e.at))}
                    </p>
                    {e.detail && (
                      <p>
                        <Sensitive>{eventDetail(e.action, e.detail)}</Sensitive>
                      </p>
                    )}
                  </div>
                ))}
              </section>
              {a.operator && (
                <section className={panelClass}>
                  <h2 className="font-medium">Note riservate al Direttivo</h2>
                  <fieldset disabled={busy}>
                    <TextField label="Note interne" value={notes} onChange={setNotes} multiline />
                  </fieldset>
                  {notesConflict && (
                    <InlineAlert tone="warning">
                      <p>
                        Un’altra persona del Direttivo ha cambiato le note mentre le modificavi. Le note salvate ora
                        sono:
                      </p>
                      <p className="whitespace-pre-wrap">
                        {savedNotes ? <Sensitive>{savedNotes}</Sensitive> : "(vuote)"}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setNotes(savedNotes)
                            setNotesBase(savedNotes)
                          }}
                        >
                          Usa le note salvate
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => setNotesBase(savedNotes)}>
                          Tieni le mie modifiche
                        </Button>
                      </div>
                    </InlineAlert>
                  )}
                  <Button
                    disabled={busy || notesConflict || notes === savedNotes}
                    onClick={() => void immediate({ action: "note", note: notes })}
                  >
                    Salva note
                  </Button>
                </section>
              )}
            </div>
          )}
        </div>
        {edit && (
          <FormDialog
            open
            onOpenChange={(open) => {
              // Stays open while "Salva bozza" saves: its completion closes the editor, which must still be this one.
              if (!open && !submittingDialog) closeEditor()
            }}
            title={
              edit.registration
                ? "Modifica la registrazione"
                : a.publishedProfile
                  ? "Modifica la scheda per il sito"
                  : "Metti online l’associazione"
            }
            description={
              edit.direct
                ? working
                  ? "Le modifiche vanno subito sul sito. C’è una proposta dei referenti in corso: se la approvi dopo, sostituirà questa versione."
                  : "Le modifiche vanno subito sul sito, senza una richiesta da approvare."
                : edit.registration
                  ? "Invia la registrazione aggiornata a PoliNetwork per la verifica."
                  : !edit.canSend
                    ? "Un responsabile potrà inviare a PoliNetwork le modifiche che salvi."
                    : a.registered
                      ? "Questi dati compaiono sul sito di PoliNetwork. Servono le descrizioni in italiano e in inglese. PoliNetwork controlla la scheda prima di pubblicarla."
                      : "Questi dati compaiono sul sito di PoliNetwork. Servono le descrizioni in italiano e in inglese. È una richiesta separata dalla registrazione: PoliNetwork pubblica la scheda dopo aver approvato la registrazione."
            }
            noun="scheda"
            locale="it"
            size="lg"
            dirty
            submitLabel={
              edit.direct
                ? "Salva e pubblica"
                : profileAttempt.current?.saved
                  ? "Riprova l’invio"
                  : !edit.canSend
                    ? "Salva bozza"
                    : edit.registration
                      ? "Invia a PoliNetwork"
                      : "Invia per la pubblicazione"
            }
            canSubmit={
              !logoUploading &&
              validAssociationEmail(edit.associationEmail) &&
              (edit.direct
                ? !!edit.profile.descriptionIt.trim() && !!edit.profile.descriptionEn.trim()
                : !edit.canSend || readyToSend(edit.profile, edit.explanation, edit.registration))
            }
            error={draftError ?? undefined}
            footerStart={
              !edit.registration &&
              edit.canSend &&
              !profileAttempt.current?.saved && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingDialog || logoUploading || !validAssociationEmail(edit.associationEmail)}
                  onClick={() => void saveDraftOnly()}
                >
                  Salva bozza
                </Button>
              )
            }
            onSubmit={() => {
              setDraftError(null)
              return saveEditedProfile()
            }}
          >
            <fieldset disabled={submittingDialog || !!profileAttempt.current?.saved} className="flex flex-col gap-4">
              {edit.registration ? (
                // The registration asks only for the name: the public profile is a request of its own.
                <ProfileNameField
                  value={edit.profile}
                  onChange={(profile) => setEdit((current) => current && { ...current, profile })}
                />
              ) : (
                <ProfileFields
                  associationId={a.id}
                  onUploadingChange={setLogoUploading}
                  disabled={submittingDialog || !!profileAttempt.current?.saved}
                  value={edit.profile}
                  onChange={(profile) => setEdit((current) => current && { ...current, profile })}
                />
              )}
              <TextField
                label={
                  edit.direct
                    ? "Nota (facoltativa)"
                    : edit.registration
                      ? "Il tuo ruolo nell’associazione"
                      : "Motivazione per PoliNetwork"
                }
                hint={
                  edit.direct
                    ? "Resta nello storico dell’associazione, visibile al Direttivo."
                    : edit.registration
                      ? "Spiega perché puoi rappresentare l’associazione e come verificare il tuo ruolo."
                      : "Spiega cosa cambia nella scheda. La motivazione è richiesta per inviarla e resta privata."
                }
                maxLength={4000}
                value={edit.explanation}
                onChange={(explanation) => setEdit((current) => current && { ...current, explanation })}
                multiline
              />
              {edit.registration && (
                <AssociationEmailField
                  value={edit.associationEmail}
                  onChange={(associationEmail) => setEdit((current) => current && { ...current, associationEmail })}
                />
              )}
            </fieldset>
          </FormDialog>
        )}
        <FormDialog
          open={!!redirecting}
          onOpenChange={(open) => {
            if (!open) setRedirecting(null)
          }}
          title="Associazione già nel registro"
          description="La registrazione verrà chiusa e diventerà una richiesta di accesso al record esistente, da approvare separatamente."
          noun="richiesta"
          locale="it"
          dirty={!!destination || !!redirectReason}
          submitLabel="Trasferisci richiesta"
          canSubmit={
            !!destination && destinationOptions.some((d) => d.value === destination) && !!redirectReason.trim()
          }
          onSubmit={async () => {
            if (!redirecting || !destination || !destinationOptions.some((d) => d.value === destination)) return
            const action = {
              action: "redirect" as const,
              requestId: redirecting.id,
              destinationId: destination,
              reason: redirectReason,
            }
            const key = JSON.stringify([a.id, redirecting.id, destination, redirectReason.trim()])
            if (redirectAttempt.current?.key !== key) redirectAttempt.current = { key, id: crypto.randomUUID() }
            setSubmittingDialog(true)
            try {
              await run(action, { commandId: redirectAttempt.current.id, revision: redirecting.revision })
              setRedirecting(null)
            } finally {
              setSubmittingDialog(false)
            }
          }}
        >
          <fieldset disabled={submittingDialog} className="flex flex-col gap-4">
            <FormField label="Associazione esistente" htmlFor="destination-association">
              <SelectField
                id="destination-association"
                value={destination}
                onChange={setDestination}
                options={destinationOptions}
              />
            </FormField>
            <TextField label="Motivazione" value={redirectReason} onChange={setRedirectReason} multiline />
          </fieldset>
        </FormDialog>
        {reasonAction && (
          <ReasonDialog
            {...reasonAction}
            onClose={() => setReasonAction(null)}
            onSubmit={(reason, role) => run(reasonAction.action(reason, role), { revision: reasonAction.revision })}
          />
        )}
        <FormDialog
          open={inviting}
          onOpenChange={setInviting}
          title="Invita un referente"
          noun="invito"
          locale="it"
          dirty={!!email || !!explanation}
          submitLabel="Invia invito"
          canSubmit={!!email.trim() && !!explanation.trim()}
          onSubmit={async () => {
            const action = { action: "invite" as const, email, role, explanation }
            const key = JSON.stringify([a.id, email.trim(), role, explanation.trim()])
            if (inviteAttempt.current?.key !== key) inviteAttempt.current = { key, id: crypto.randomUUID() }
            setSubmittingDialog(true)
            try {
              await run(action, { commandId: inviteAttempt.current.id })
              setInviting(false)
            } finally {
              setSubmittingDialog(false)
            }
          }}
        >
          <fieldset disabled={submittingDialog} className="flex flex-col gap-4">
            <TextField
              label="Email del referente"
              value={email}
              onChange={setEmail}
              type="email"
              hint={
                a.operator
                  ? "Serve a recapitare l’invito, non sarà pubblicata."
                  : "Chi accetta con questo indirizzo ottiene subito l’accesso. Non sarà pubblicata."
              }
            />
            <FormField label="Ruolo proposto" htmlFor="invite-role">
              <SelectField id="invite-role" value={role} options={roleOptions} onChange={setRole} />
            </FormField>
            <TextField label="Motivazione" value={explanation} onChange={setExplanation} multiline />
          </fieldset>
        </FormDialog>
        <FormDialog
          open={adding}
          onOpenChange={setAdding}
          title="Aggiungi un referente"
          description="Per chi ha già un account PoliNetwork o Google con cui ha fatto l’accesso: diventa subito referente e riceve un’email. Chi non ha ancora un account va invitato."
          noun="referente"
          locale="it"
          dirty={!!addEmail || !!addReason}
          submitLabel="Aggiungi referente"
          canSubmit={!!addEmail.trim() && !!addReason.trim()}
          onSubmit={async () => {
            const action = { action: "add" as const, email: addEmail.trim(), role: addRole, reason: addReason }
            const key = JSON.stringify([a.id, addEmail.trim(), addRole, addReason.trim()])
            if (addAttempt.current?.key !== key) addAttempt.current = { key, id: crypto.randomUUID() }
            setSubmittingDialog(true)
            try {
              await run(action, { commandId: addAttempt.current.id })
              setAdding(false)
            } finally {
              setSubmittingDialog(false)
            }
          }}
        >
          <fieldset disabled={submittingDialog} className="flex flex-col gap-4">
            <TextField
              label="Email dell’account"
              value={addEmail}
              onChange={setAddEmail}
              type="email"
              hint="L’indirizzo con cui la persona accede al portale."
            />
            <FormField label="Ruolo" htmlFor="add-role">
              <SelectField id="add-role" value={addRole} options={roleOptions} onChange={setAddRole} />
            </FormField>
            <TextField label="Motivazione" value={addReason} onChange={setAddReason} multiline />
          </fieldset>
        </FormDialog>
        <FormDialog
          open={merging}
          onOpenChange={setMerging}
          title="Unisci a un’altra associazione"
          description={`${a.name} viene eliminata: i suoi referenti e i suoi eventi passano all’associazione che scegli, che tiene la propria scheda. I suoi contatti vengono cancellati, anche dalle proposte già chiuse. Non si può annullare.`}
          noun="unione"
          locale="it"
          tone="danger"
          dirty={!!mergeDestination || !!mergeReason}
          submitLabel="Unisci"
          canSubmit={
            !!mergeDestination && destinationOptions.some((d) => d.value === mergeDestination) && !!mergeReason.trim()
          }
          onSubmit={async () => {
            if (!mergeDestination || !destinationOptions.some((d) => d.value === mergeDestination)) return
            const destinationId = mergeDestination
            const action = { action: "merge" as const, destinationId, reason: mergeReason }
            const key = JSON.stringify([a.id, destinationId, mergeReason.trim()])
            if (mergeAttempt.current?.key !== key) mergeAttempt.current = { key, id: crypto.randomUUID() }
            setSubmittingDialog(true)
            try {
              await review({
                data: parseForm(commandSchema, {
                  ...action,
                  id: a.id,
                  revision: a.revision,
                  commandId: mergeAttempt.current.id,
                }),
              })
              // The index, this page and the shell's counts reload first; `reload` warns if they could not.
              const reloaded = await reload()
              setMerging(false)
              // What remains is the destination: its page shows the merged representatives and events.
              try {
                await router.navigate({ to: "/dashboard/associations/$id", params: { id: destinationId } })
              } catch (error) {
                console.error(error)
              }
              if (reloaded) appToast.success("Associazioni unite.")
            } finally {
              setSubmittingDialog(false)
            }
          }}
        >
          <fieldset disabled={submittingDialog} className="flex flex-col gap-4">
            <FormField label="Associazione che resta" htmlFor="merge-destination">
              <SelectField
                id="merge-destination"
                value={mergeDestination}
                onChange={setMergeDestination}
                options={destinationOptions}
              />
            </FormField>
            <TextField label="Motivazione" value={mergeReason} onChange={setMergeReason} multiline />
          </fieldset>
        </FormDialog>
      </PageContent>
    </>
  )
}

function AssociationRequestTable({ associationId, requests }: { associationId: string; requests: Request[] }) {
  const unlessPrivate = useUnlessPrivate()
  const columns: DataTableColumn<Request>[] = [
    {
      id: "request",
      label: "Richiesta",
      fill: true,
      mobile: "main",
      cell: (request) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate font-medium">{requestTitle(request)}</span>
          <span className="truncate text-xs text-(--pn-fg-muted)">
            <Sensitive>{request.byName}</Sensitive>
          </span>
        </span>
      ),
    },
    {
      id: "date",
      label: "Data",
      priority: 1,
      minWidth: 120,
      className: "w-px whitespace-nowrap",
      cell: (request) => dateFormat.format(new Date(request.createdAt)),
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
      label="Richieste dell’associazione"
      locale="it"
      columns={columns}
      rows={requests}
      getRowId={(request) => request.id}
      rowHref={(request) => `/dashboard/associations/${associationId}?tab=requests&request=${request.id}`}
      rowLabel={(request) => unlessPrivate(`${requestTitle(request)} · ${request.byName}`, requestTitle(request))}
      empty={null}
    />
  )
}
