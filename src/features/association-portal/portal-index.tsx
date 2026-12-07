import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { UsersRound } from "lucide-react"
import { useState } from "react"
import type { z } from "zod"

import { Chip, ConfirmDialog, EmptyState, FormDialog, SegmentedControl } from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { formatDateTime } from "@/lib/format"

import { cleanProfile, linkNumbers, parseForm } from "./portal-form"
import { PortalHome } from "./portal-home"
import { resolvePortalRoleIssue } from "./portal-review.functions"
import {
  catalogueName,
  contactFunctionLabel,
  EMPTY_PROFILE,
  panelClass,
  ProfileFields,
  ReasonDialog,
  statusLabel,
  TextField,
  visibilityLabel,
} from "./portal-ui"
import {
  type CatalogueEntry,
  createSchema,
  type dashboardSchema,
  type directorySchema,
  type homeSchema,
  type RoleIssue,
} from "./portal.contract"
import { createPortalAssociation, changePortalAssociation } from "./portal.functions"

/** What the Direttivo reads about a role change Auth refused or hasn't answered, and how to fix it by hand. */
function roleIssueText(issue: RoleIssue) {
  if (issue.state === "recovered")
    return "Il backend ha completato il cambio dopo altri tentativi. Segna la voce come risolta."
  const role = "il ruolo «Referente associazione»"
  if (issue.intent === "sync") {
    return issue.state === "stuck"
      ? `La sincronizzazione con PoliNetwork Auth è ancora in coda dopo ${issue.attempts} tentativi. I cambi successivi per questa persona aspettano.`
      : "PoliNetwork Auth non ha sincronizzato il ruolo dopo l’unione degli account. Risolvi il motivo e riprova."
  }
  if (issue.state === "stuck")
    return `PoliNetwork Auth non risponde dopo ${issue.attempts} tentativi: ${issue.intent === "give" ? `assegnare ${role}` : `togliere ${role}`} è ancora in coda e i cambi successivi per questa persona aspettano. Il backend continua a riprovare.`
  return issue.intent === "give"
    ? `PoliNetwork Auth non ha assegnato ${role}. Risolvi il motivo e riprova, oppure assegnalo a mano in Auth e segna come risolto.`
    : `PoliNetwork Auth non ha tolto ${role}. Risolvi il motivo e riprova, oppure toglilo a mano in Auth e segna come risolto.`
}

export function PortalIndex({
  portal,
  directory,
  catalogue,
  home,
  initialView = "registry",
}: {
  portal: z.infer<typeof dashboardSchema>
  directory: z.infer<typeof directorySchema>
  catalogue: CatalogueEntry[]
  home: z.infer<typeof homeSchema>
  initialView?: "registry" | "requests" | "directory"
}) {
  const router = useRouter()
  const create = useServerFn(createPortalAssociation)
  const change = useServerFn(changePortalAssociation)
  const resolveIssue = useServerFn(resolvePortalRoleIssue)
  const [resolving, setResolving] = useState<{ issue: RoleIssue; action: "retry" | "dismiss" } | null>(null)
  const [view, setView] = useState(initialView)
  const [query, setQuery] = useState("")
  const [creating, setCreating] = useState(false)
  const [profile, setProfile] = useState(EMPTY_PROFILE)
  const [explanation, setExplanation] = useState("")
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
        { profile: cleanProfile(profile), explanation, submit, commandId: crypto.randomUUID() },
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
  // An approved representation the viewer can't act on yet: Auth hasn't given the role, or the session predates it.
  const approved = (id: string) =>
    portal.requests.some((r) => r.associationId === id && r.status === "approved" && r.kind !== "content" && !r.remove)
  const matches = (name: string) => name.toLocaleLowerCase().includes(query.toLocaleLowerCase())
  const representative = portal.associations.some((a) => a.role && a.status === "active")
  const associations = portal.associations.filter((a) => matches(a.name))
  const requests = portal.requests.filter((r) => matches(r.associationName))
  const found = directory.filter((a) => matches(`${a.name} ${a.acronym}`))
  const noMatch = <p className="text-sm text-(--pn-fg-muted)">Nessun risultato per «{query}».</p>
  return (
    <>
      <PageBar
        title={portal.operator ? "Registro associazioni" : "Le mie associazioni"}
        description={
          portal.operator
            ? "Registro, richieste di accesso e contenuti da approvare"
            : "Gestisci le tue associazioni o chiedi di rappresentarne una"
        }
        left={<Toolbar search={{ value: query, onChange: setQuery, placeholder: "Cerca associazione…" }} />}
        right={
          <Button
            onClick={() => {
              if (!attempt) {
                setProfile(EMPTY_PROFILE)
                setExplanation("")
              }
              setCreating(true)
            }}
          >
            Registra un’associazione
          </Button>
        }
      />
      <PageContent width="wide">
        <div className="space-y-6">
          <PortalHome home={home} />
          {portal.operator &&
            portal.roleDrift &&
            (portal.roleDrift.status !== "checked" || portal.roleDrift.items.length > 0) && (
              <section className={panelClass} aria-labelledby="role-drift">
                <h2 id="role-drift" className="font-medium">
                  Verifica dei ruoli in PoliNetwork Auth
                </h2>
                {portal.roleDrift.status === "unavailable" ? (
                  <p className="text-sm">
                    Non è stato possibile verificare i ruoli in Auth. Ricarica la pagina per riprovare.
                  </p>
                ) : portal.roleDrift.status === "unconfigured" ? (
                  <p className="text-sm">In Auth manca il ruolo collegato alla rappresentanza delle associazioni.</p>
                ) : (
                  <>
                    <p className="text-sm text-(--pn-fg-muted)">
                      Controlla la rappresentanza prima di modificare il ruolo in Auth.
                    </p>
                    <ul className="space-y-2 text-sm">
                      {portal.roleDrift.items.map((item) => (
                        <li key={item.sub}>
                          <span className="font-medium">{item.name}</span> ·{" "}
                          {item.kind === "missing"
                            ? "rappresentanza attiva, ruolo mancante"
                            : "ruolo presente, nessuna rappresentanza attiva"}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </section>
            )}
          {portal.operator && portal.roleIssues.length > 0 && (
            <section className={`${panelClass} space-y-2`} aria-labelledby="role-issues">
              <h2 id="role-issues" className="font-medium">
                Ruoli da sistemare in PoliNetwork Auth
              </h2>
              <p className="text-sm text-(--pn-fg-muted)">
                Qui trovi i cambi di ruolo che richiedono attenzione o conferma da parte del Direttivo.
              </p>
              <ul className="space-y-3 text-sm">
                {portal.roleIssues.map((issue) => (
                  <li key={issue.id} className="space-y-1 border-t border-(--pn-line) pt-3">
                    <p>
                      <span className="font-medium">{issue.name}</span> ·{" "}
                      {issue.state === "recovered"
                        ? "completato"
                        : issue.intent === "give"
                          ? "da assegnare"
                          : issue.intent === "drop"
                            ? "da togliere"
                            : "da sincronizzare"}{" "}
                      · {issue.state === "stuck" ? "in coda dal" : issue.state === "recovered" ? "il" : "rifiutato il"}{" "}
                      {formatDateTime(new Date(issue.at))}
                    </p>
                    <p className="text-(--pn-fg-muted)">{roleIssueText(issue)}</p>
                    {issue.message && issue.state !== "recovered" && (
                      <p>
                        {issue.state === "stuck" ? "Ultimo errore" : "Motivo"}: {issue.message}
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {issue.state !== "recovered" && (
                        <Button variant="outline" size="sm" onClick={() => setResolving({ issue, action: "retry" })}>
                          {issue.state === "stuck" ? "Riprova ora" : "Riprova"}
                        </Button>
                      )}
                      <Button variant="ghost" size="sm" onClick={() => setResolving({ issue, action: "dismiss" })}>
                        Segna come risolto
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className="overflow-x-auto">
            <SegmentedControl
              label="Viste associazioni"
              value={view}
              onValueChange={setView}
              items={[
                { value: "registry", label: portal.operator ? "Registro" : "Le mie associazioni" },
                {
                  value: "requests",
                  label: "Richieste",
                  count: portal.requests.filter((r) => r.status === "submitted").length,
                },
                { value: "directory", label: "Elenco associazioni" },
              ]}
            />
          </div>
          {view === "registry" &&
            (portal.associations.length ? (
              <div className="grid gap-4 lg:grid-cols-2">
                {!associations.length && noMatch}
                {associations.map((a) => (
                  <Link
                    key={a.id}
                    to="/dashboard/associations/$id"
                    params={{ id: a.id }}
                    className={`${panelClass} block hover:border-(--pn-accent)`}
                  >
                    <h2 className="font-semibold">{a.name}</h2>
                    <p className="text-sm text-(--pn-fg-muted)">
                      {statusLabel[a.status]} · {a.published ? "Pubblicata" : "Non pubblicata"}
                      {a.role ? ` · ${statusLabel[a.role]}` : ""}
                    </p>
                    {a.unrepresented && a.registered && portal.operator && (
                      <p className="text-sm">Nessun responsabile attivo</p>
                    )}
                    {!!a.pending && <p className="text-sm">{a.pending} richieste in revisione</p>}
                    {!portal.operator && !a.role && approved(a.id) && (
                      <p className="text-sm">
                        Approvata: l’accesso si attiva quando PoliNetwork Auth ti assegna il ruolo di referente. Se dopo
                        qualche minuto non lo vedi, esci e rientra.
                      </p>
                    )}
                    {a.handover && <p className="text-sm">Passaggio di consegne in corso</p>}
                  </Link>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={UsersRound}
                title="Nessuna associazione collegata"
                text="Se l’associazione è già nel registro, richiedi accesso. Altrimenti invia una richiesta di registrazione."
                action={
                  <Button variant="outline" onClick={() => setView("directory")}>
                    Cerca nel registro
                  </Button>
                }
              />
            ))}
          {view === "requests" && (
            <div className="space-y-3">
              {!portal.requests.length ? (
                <p className="text-sm text-(--pn-fg-muted)">Non ci sono richieste.</p>
              ) : !requests.length ? (
                noMatch
              ) : (
                requests.map((r) => (
                  <Link
                    key={r.id}
                    to="/dashboard/associations/$id"
                    params={{ id: r.associationId }}
                    className={`${panelClass} block`}
                  >
                    <h2 className="font-medium">
                      {r.associationName} · {statusLabel[r.kind]}
                    </h2>
                    <p className="text-sm">
                      {statusLabel[r.status]} · {r.byName}
                    </p>
                    {r.response && <p className="text-sm text-(--pn-fg-muted)">{r.response}</p>}
                  </Link>
                ))
              )}
            </div>
          )}
          {view === "directory" && (
            <div className="space-y-3">
              <p className="text-sm text-(--pn-fg-muted)">
                {representative || portal.operator
                  ? "Le associazioni attive nel registro, con i contatti che condividono con te. Per collegarti a un’associazione, richiedi accesso: PoliNetwork verificherà il tuo ruolo."
                  : "Le associazioni attive nel registro. Per collegarti a una, richiedi accesso: PoliNetwork verificherà il tuo ruolo."}
              </p>
              {found.map((a) => {
                const own = portal.associations.some((mine) => mine.id === a.id && mine.role)
                const tags = [
                  ...(a.crossProgramme ? ["Trasversale a tutti i corsi"] : []),
                  ...a.programmes.map((slug) => catalogueName(catalogue, "programme", slug)),
                  ...a.campuses.map((slug) => catalogueName(catalogue, "campus", slug)),
                ]
                return (
                  <section key={a.id} className={panelClass} aria-labelledby={`directory-${a.id}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 id={`directory-${a.id}`} className="font-medium">
                          {own ? (
                            <Link to="/dashboard/associations/$id" params={{ id: a.id }} className="underline">
                              {a.name}
                            </Link>
                          ) : (
                            a.name
                          )}
                          {a.acronym ? ` (${a.acronym})` : ""}
                        </h2>
                        {a.collaboration.open && (
                          <p className="mt-2 text-sm">
                            <Chip>Aperta a collaborazioni</Chip>
                            {(() => {
                              const dedicated = a.contacts.find((c) => c.id === a.collaboration.contactId)
                              return dedicated ? (
                                <span className="ml-2">
                                  Scrivi a{" "}
                                  <a href={`mailto:${dedicated.email}`} className="underline">
                                    {dedicated.email}
                                  </a>
                                </span>
                              ) : null
                            })()}
                          </p>
                        )}
                        {tags.length > 0 && (
                          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Corsi e sedi">
                            {tags.map((tag) => (
                              <li key={tag}>
                                <Chip>{tag}</Chip>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      {!own && (
                        <Button variant="outline" onClick={() => setClaim(a)}>
                          Richiedi accesso
                        </Button>
                      )}
                    </div>
                    {a.contacts.length > 0 && (
                      <ul className="divide-y divide-(--pn-line) border-t border-(--pn-line) text-sm">
                        {a.contacts.map((c) => (
                          <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                            <span>
                              <span className="font-medium">{c.label}</span>
                              {c.label !== contactFunctionLabel[c.function] && (
                                <span className="text-(--pn-fg-muted)"> · {contactFunctionLabel[c.function]}</span>
                              )}
                            </span>
                            <span className="flex flex-wrap items-center gap-2">
                              <a href={`mailto:${c.email}`} className="break-all underline">
                                {c.email}
                              </a>
                              {(c.name || c.phone) && (
                                <span className="text-(--pn-fg-muted)">
                                  {[c.name, c.phone].filter(Boolean).join(" · ")}
                                </span>
                              )}
                              {c.visibility !== "public" && <Chip>{visibilityLabel[c.visibility]}</Chip>}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )
              })}
              {!directory.length && <p>Il registro non contiene ancora associazioni attive.</p>}
              {!!directory.length && !found.length && noMatch}
            </div>
          )}
        </div>
        <FormDialog
          open={creating}
          // "Salva bozza" runs outside the dialog's own submit: while it is pending the dialog stays open.
          onOpenChange={(open) => {
            if (!saving) setCreating(open)
          }}
          title="Registra un’associazione"
          description="L’approvazione del registro e la pubblicazione sul sito sono due passaggi distinti."
          noun="associazione"
          locale="it"
          size="lg"
          dirty={JSON.stringify(profile) !== JSON.stringify(EMPTY_PROFILE) || explanation !== ""}
          submitLabel={attempt?.submit ? "Riprova l’invio" : "Invia richiesta"}
          canSubmit={!saving && (attempt ? attempt.submit : !!profile.name.trim() && !!explanation.trim())}
          onSubmit={() => save(true)}
          footerStart={
            <Button
              variant="ghost"
              disabled={saving || (attempt ? attempt.submit : !profile.name.trim() || !explanation.trim())}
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
            <ProfileFields value={profile} onChange={setProfile} catalogue={catalogue} />
            <TextField
              label="Il tuo ruolo nell’associazione"
              value={explanation}
              onChange={setExplanation}
              multiline
              hint="Spiega perché puoi rappresentarla e indica riferimenti utili alla verifica. Non sarà pubblicato."
              maxLength={4000}
            />
          </fieldset>
        </FormDialog>
        {resolving && (
          <ConfirmDialog
            open
            onOpenChange={(open) => {
              if (!open) setResolving(null)
            }}
            tone="primary"
            cancelLabel="Annulla"
            title={
              resolving.action === "retry"
                ? `Riprovare il ruolo di ${resolving.issue.name}?`
                : `Segnare come risolto il ruolo di ${resolving.issue.name}?`
            }
            description={
              resolving.action === "dismiss"
                ? "Fallo solo dopo aver sistemato il ruolo a mano in PoliNetwork Auth: il backend smette di inviarlo e i cambi successivi per questa persona procedono."
                : resolving.issue.state === "stuck"
                  ? "Il backend invia subito di nuovo lo stesso cambio a PoliNetwork Auth."
                  : "Il cambio viene inviato di nuovo a tuo nome. Se nel frattempo la persona non ne ha più bisogno, non viene inviato nulla."
            }
            confirmLabel={resolving.action === "retry" ? "Riprova" : "Segna come risolto"}
            onConfirm={async () => {
              await resolveIssue({ data: { id: resolving.issue.id, action: resolving.action } })
              await reload()
              setResolving(null)
            }}
          />
        )}
        {claim && (
          <ReasonDialog
            title={`Richiedi accesso a ${claim.name}`}
            description="Descrivi il tuo ruolo e come PoliNetwork può verificarlo."
            label="Invia richiesta"
            onClose={() => setClaim(null)}
            onSubmit={async (reason) => {
              const result = await change({
                data: {
                  id: claim.id,
                  revision: claim.revision,
                  commandId: crypto.randomUUID(),
                  action: "access",
                  explanation: reason,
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
