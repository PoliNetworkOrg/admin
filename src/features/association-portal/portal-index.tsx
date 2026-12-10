import { getRouteApi, Link, useRouteContext, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  ClipboardList,
  Plus,
  Search,
  Trash2,
  UsersRound,
} from "lucide-react"
import { useCallback, useRef, useState } from "react"
import type { z } from "zod"

import { buttonMotion, Chip, EmptyState, FormDialog, SectionHeading, SegmentedControl } from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { cleanProfile, linkNumbers, parseForm, validAssociationEmail, withAssociationEmail } from "./portal-form"
import { AssociationMark } from "./portal-media"
import {
  AssociationEmailField,
  EMPTY_PROFILE,
  isOpenRequest,
  panelClass,
  ProfileFields,
  ProfileNameFields,
  RequestStatus,
  requestTitle,
  statusLabel,
  PortalTabs,
  TextField,
} from "./portal-ui"
import { createSchema, type dashboardSchema, type directorySchema } from "./portal.contract"
import { createPortalAssociation, changePortalAssociation } from "./portal.functions"

const indexRoute = getRouteApi("/dashboard/associations/")
const muted = "text-sm text-(--pn-fg-muted)"
const secondaryAction = `${buttonMotion} border-(--pn-line-strong) bg-(--pn-surface-raised)`
const outlineLink = cn(buttonVariants({ variant: "outline" }), secondaryAction)
const manageLink = cn(outlineLink, "border-(--pn-hover-line) bg-(--pn-accent-soft) text-(--pn-accent)")
const associationIcon = "size-10 shrink-0 rounded-lg bg-(--pn-accent-soft) p-2.5 text-(--pn-accent)"
const reviewFilters = [
  { value: "ready", label: "Da valutare" },
  { value: "waiting", label: "In attesa" },
  { value: "closed", label: "Archivio" },
] as const

type PortalRequest = z.infer<typeof dashboardSchema>["requests"][number]

function RequestRows({ requests, operator }: { requests: PortalRequest[]; operator: boolean }) {
  return (
    <ul className="divide-y divide-(--pn-line) overflow-hidden rounded-xl border border-(--pn-line) bg-(--pn-surface)">
      {requests.map((request) => {
        const action =
          operator && request.status === "submitted" && (request.kind !== "membership" || request.accepted)
            ? "Valuta richiesta"
            : !operator && request.status === "draft"
              ? "Riprendi bozza"
              : "Apri richiesta"
        return (
          <li key={request.id}>
            <Link
              to="/dashboard/associations/$id"
              params={{ id: request.associationId }}
              search={{ tab: "requests", request: request.id }}
              aria-label={`${action} · ${requestTitle(request)} · ${request.associationName} · ${request.byName}`}
              className="group flex flex-col gap-3 px-4 py-4 outline-none hover:bg-(--pn-hover) focus-visible:ring-2 focus-visible:ring-(--pn-focus) focus-visible:ring-inset sm:flex-row sm:items-center sm:justify-between sm:px-5"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-semibold break-words">
                  {operator ? request.associationName : requestTitle(request)}
                </p>
                <p className={muted}>
                  {operator ? `${requestTitle(request)} · ${request.byName}` : request.associationName}
                </p>
                {request.status === "changes" && request.response && !operator && (
                  <p className="line-clamp-2 text-sm">{request.response}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:gap-4">
                <RequestStatus request={request} />
                <span className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-(--pn-line-strong) bg-(--pn-surface) px-2.5 text-sm font-medium group-hover:border-(--pn-hover-line) group-hover:text-(--pn-accent)">
                  {action}
                  <ArrowRight className="size-4" aria-hidden />
                </span>
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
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
  onClose,
  onSubmit,
}: {
  name: string
  onClose: () => void
  onSubmit: (explanation: string) => Promise<void>
}) {
  const [reason, setReason] = useState("")
  const [associationEmail, setAssociationEmail] = useState("")
  const [submitting, setSubmitting] = useState(false)
  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={`Richiedi accesso a ${name}`}
      description="Spiega il tuo ruolo. Se il Direttivo approva la richiesta, potrai gestire l’associazione dalla tua area."
      noun="richiesta"
      locale="it"
      dirty={!!reason || !!associationEmail}
      submitLabel="Invia richiesta"
      canSubmit={!!reason.trim() && validAssociationEmail(associationEmail)}
      onSubmit={async () => {
        const explanation = withAssociationEmail(reason, associationEmail)
        setSubmitting(true)
        try {
          await onSubmit(explanation)
          onClose()
        } finally {
          setSubmitting(false)
        }
      }}
    >
      <fieldset disabled={submitting} className="space-y-4">
        <TextField
          label="Il tuo ruolo nell’associazione"
          value={reason}
          onChange={setReason}
          multiline
          maxLength={4000}
        />
        <AssociationEmailField value={associationEmail} onChange={setAssociationEmail} />
      </fieldset>
    </FormDialog>
  )
}

const deletedDate = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })

export function PortalIndex({
  portal,
  directory,
}: {
  portal: z.infer<typeof dashboardSchema>
  directory: z.infer<typeof directorySchema>
}) {
  const router = useRouter()
  const { user } = useRouteContext({ from: "/dashboard" })
  const { view: selectedView } = indexRoute.useSearch()
  const navigate = indexRoute.useNavigate()
  const view = selectedView ?? (portal.operator ? "requests" : "registry")
  const [filter, setFilter] = useState<(typeof reviewFilters)[number]["value"]>("ready")
  const create = useServerFn(createPortalAssociation)
  const change = useServerFn(changePortalAssociation)
  const [query, setQuery] = useState("")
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
  // "Salva bozza" and "Invia richiesta" share one command ID: only one of them may run at a time.
  const [saving, setSaving] = useState(false)
  async function reload() {
    try {
      await router.invalidate({ sync: true })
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
      await router.navigate({ to: "/dashboard/associations/$id", params: { id: result.id } })
    } finally {
      setSaving(false)
    }
  }
  function setView(next: typeof view) {
    setQuery("")
    setFilter("ready")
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
  const nameOf = (id: string | null) => portal.associations.find((a) => a.id === id)?.name
  const open = portal.requests.filter(isOpenRequest)
  const ready = open.filter((r) => r.status === "submitted" && (r.kind !== "membership" || r.accepted))
  const waiting = open.filter((r) => !ready.includes(r))
  const closed = portal.requests.filter((r) => !isOpenRequest(r))
  const needsAction = open.filter((r) => r.status === "changes" || r.status === "draft")
  const activeRequests = [...needsAction, ...open.filter((r) => !needsAction.includes(r))]
  const buckets = { ready, waiting, closed }
  const requestResults = (portal.operator ? buckets[filter] : [...activeRequests, ...closed]).filter(
    (r) => matches(r.associationName) || matches(requestTitle(r)) || (portal.operator && matches(r.byName))
  )
  // The registry search field is rendered for operators only, so only they filter it.
  const visibleAssociations = portal.operator ? registry.filter((a) => matches(a.name)) : registry
  const directoryResults = directory.filter((a) => matches(a.name))
  const onboarding = !portal.operator && !registry.length && !open.length
  const showEntryPoints = view === "registry" && onboarding
  const noMatch = <p className={muted}>Nessun risultato per «{query.trim()}».</p>
  function registerFromDirectory() {
    const name = query.trim()
    startRegistration(!directoryResults.length && name.length <= 200 ? name : "")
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
        ...(showEntryPoints ? [] : [{ id: "directory" as const, label: "Cerca nel registro", icon: Search }]),
      ]}
      renderLink={(id, props) => (
        <Link
          to="/dashboard/associations"
          search={{ view: id }}
          onClick={() => {
            setQuery("")
            setFilter("ready")
          }}
          {...props}
        />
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
              ? "Cerca la tua associazione"
              : view === "requests"
                ? "Le mie richieste"
                : "Le mie associazioni"
        }
        description={
          portal.operator
            ? "Valuta registrazioni, accessi e proposte per il sito."
            : view === "directory"
              ? "Cerca un’associazione pubblicata per richiedere l’accesso come referente."
              : view === "requests"
                ? "Segui le richieste che hai inviato e le eventuali integrazioni chieste dal Direttivo."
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
                  search={{
                    value: query,
                    onChange: setQuery,
                    inputRef: view === "directory" ? attachDirectorySearch : undefined,
                    placeholder: view === "requests" ? "Cerca richieste…" : "Cerca per nome…",
                  }}
                />
              )}
            </div>
          )
        }
        right={
          portal.operator && view === "registry" ? (
            <Button className={buttonMotion} onClick={() => startRegistration()}>
              <Plus data-icon="inline-start" aria-hidden />
              Aggiungi al registro
            </Button>
          ) : undefined
        }
      />
      <PageContent width="wide">
        <div className="space-y-6">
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
                        : "Le associazioni compariranno qui quando il Direttivo ti avrà dato accesso."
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
                  <RequestRows requests={activeRequests.slice(0, 3)} operator={false} />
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
                          </div>
                          <Chip className="ml-auto shrink-0">{statusLabel[a.role ?? a.status]}</Chip>
                        </div>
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
              {portal.operator && (
                <div className="max-w-full overflow-x-auto">
                  <SegmentedControl
                    label="Stato delle richieste"
                    value={filter}
                    onValueChange={setFilter}
                    items={reviewFilters.map((item) => ({ ...item, count: buckets[item.value].length }))}
                  />
                </div>
              )}
              {requestResults.length > 0 ? (
                <RequestRows requests={requestResults} operator={portal.operator} />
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
                <ul className="divide-y divide-(--pn-line) rounded-xl border border-(--pn-line) bg-(--pn-surface)">
                  {directoryResults.map((a) => {
                    const existing = open.find(
                      (r) =>
                        r.associationId === a.id &&
                        (r.by === user.sub || r.targetSub === user.sub) &&
                        (r.kind === "access" || r.kind === "membership")
                    )
                    const role = registry.find((own) => own.id === a.id)?.role
                    return (
                      <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
                        <div className="flex min-w-0 items-center gap-3">
                          <AssociationMark name={a.name} logo={a.logo} className="size-10 rounded-lg" />
                          <span className="font-semibold break-words">{a.name}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {role ? (
                            <>
                              <Chip>{statusLabel[role]}</Chip>
                              <Link
                                className={outlineLink}
                                to="/dashboard/associations/$id"
                                params={{ id: a.id }}
                                search={{ tab: "home" }}
                              >
                                Apri associazione
                                <ArrowRight data-icon="inline-end" aria-hidden />
                              </Link>
                            </>
                          ) : existing ? (
                            <>
                              <RequestStatus request={existing} />
                              <Link
                                className={outlineLink}
                                to="/dashboard/associations/$id"
                                params={{ id: a.id }}
                                search={{ tab: "requests", request: existing.id }}
                              >
                                Segui richiesta
                                <ArrowRight data-icon="inline-end" aria-hidden />
                              </Link>
                            </>
                          ) : (
                            <Button variant="outline" className={secondaryAction} onClick={() => setClaim(a)}>
                              Richiedi accesso
                              <ArrowRight data-icon="inline-end" aria-hidden />
                            </Button>
                          )}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <EmptyState
                  icon={Search}
                  title={query.trim() ? "Nessuna associazione corrispondente" : "Nessuna associazione pubblicata"}
                  text={
                    query.trim()
                      ? `Nessun risultato per «${query.trim()}». Se l’associazione manca dal registro, puoi chiederne la registrazione al Direttivo.`
                      : "Se la tua associazione manca dal registro, puoi chiederne la registrazione al Direttivo."
                  }
                  action={registerFromSearch}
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
              ? "L’associazione viene aggiunta al registro senza pubblicare la scheda sul sito."
              : "Indica il nome e il tuo ruolo. Il Direttivo verifica la richiesta e, se approvata, l’associazione compare in Le mie associazioni."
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
            <ProfileNameFields value={profile} onChange={setProfile} />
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
            <details className="rounded-lg border border-(--pn-line) px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium">
                Dati per la futura scheda pubblica (facoltativi)
              </summary>
              <div className="mt-4">
                <ProfileFields value={profile} onChange={setProfile} includeName={false} />
              </div>
            </details>
          </fieldset>
        </FormDialog>
        {claim && (
          <AccessRequestDialog
            name={claim.name}
            onClose={() => setClaim(null)}
            onSubmit={async (explanation) => {
              const result = await change({
                data: {
                  id: claim.id,
                  revision: claim.revision,
                  commandId: crypto.randomUUID(),
                  action: "access",
                  explanation,
                },
              })
              await reload()
              await router.navigate({ to: "/dashboard/associations/$id", params: { id: result.id } })
            }}
          />
        )}
      </PageContent>
    </>
  )
}
