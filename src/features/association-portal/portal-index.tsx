import { Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { UsersRound } from "lucide-react"
import { useState } from "react"
import type { z } from "zod"

import { EmptyState, FormDialog, SegmentedControl } from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { cleanProfile, linkNumbers, parseForm } from "./portal-form"
import { EMPTY_PROFILE, panelClass, ProfileFields, ReasonDialog, statusLabel, TextField } from "./portal-ui"
import { createSchema, type dashboardSchema, type directorySchema } from "./portal.contract"
import { createPortalAssociation, changePortalAssociation } from "./portal.functions"

export function PortalIndex({
  portal,
  directory,
}: {
  portal: z.infer<typeof dashboardSchema>
  directory: z.infer<typeof directorySchema>
}) {
  const router = useRouter()
  const create = useServerFn(createPortalAssociation)
  const change = useServerFn(changePortalAssociation)
  const [view, setView] = useState<"registry" | "requests" | "directory">("registry")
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
  const associations = portal.associations.filter((a) => matches(a.name))
  const requests = portal.requests.filter((r) => matches(r.associationName))
  const found = directory.filter((a) => matches(a.name))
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
                { value: "directory", label: "Richiedi accesso" },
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
                Richiedi il collegamento al record esistente. PoliNetwork verificherà il tuo ruolo prima di concedere
                accesso.
              </p>
              {found.map((a) => (
                <div key={a.id} className={`${panelClass} flex flex-wrap items-center justify-between gap-3`}>
                  <span className="font-medium">{a.name}</span>
                  <Button
                    variant="outline"
                    disabled={portal.associations.some((own) => own.id === a.id && own.role)}
                    onClick={() => setClaim(a)}
                  >
                    Richiedi accesso
                  </Button>
                </div>
              ))}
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
            <ProfileFields value={profile} onChange={setProfile} />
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
