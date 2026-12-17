import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"
import { z } from "zod"

import { AppMark } from "@/components/app-mark"
import { Button } from "@/components/ui/button"
import { TextField } from "@/features/association-portal/portal-ui"
import { getDashboardAccess } from "@/features/auth/auth.functions"
import { acceptProjectInvitation, getProjectInvitation } from "@/features/project-portal/project-invitation.functions"
import { claimMessage, formatDate, muted, ProjectMark } from "@/features/project-portal/project-portal-ui"
import { getProjectSupportContacts } from "@/features/project-portal/project-portal.functions"
import { VerificationFields, verificationOf, verificationState } from "@/features/project-portal/project-verification"
import { signInRedirect } from "@/lib/sign-in"

/** The backend's limit for a claim's message. */
const MESSAGE_MAX_LENGTH = 1000
const noContacts = { emails: [], whatsapp: [] }

/**
 * `/projects/invite`, outside the dashboard shell: an invitation to manage a project, from the backend's email. The
 * server has already exchanged the email's `?token=` for `?invite=` and a sealed one-hour cookie (`src/start.ts`), so the
 * sign-in returns here without the token. The page shows the signed-in account before accepting: with the invited
 * address the account becomes an owner at once, with another one accepting opens a claim the IT Lead verifies.
 */
export const Route = createFileRoute("/projects/invite")({
  validateSearch: z.object({
    invite: z
      .string()
      .optional()
      .transform((value) => {
        const parsed = z.uuid().safeParse(value)
        return parsed.success ? parsed.data : undefined
      }),
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, location }) => {
    if (!deps.invite) return { invitation: null, account: "", accountEmail: "", contacts: noContacts }
    const access = await getDashboardAccess()
    // Sign-in returns to the opaque handle, which is usable only with this browser’s cookie.
    if (access.status === "unauthenticated") throw signInRedirect(location.href)
    const invitation = await getProjectInvitation({ data: { invite: deps.invite } })
    // Another account's acceptance is a claim: it chooses how the IT Lead verifies it, possibly writing to a Recapito.
    const contacts =
      invitation && !invitation.addressMatches && !invitation.mine
        ? await getProjectSupportContacts().catch((error) => {
            console.error(error)
            return noContacts
          })
        : noContacts
    return {
      invitation,
      account: access.user.email || access.user.name,
      accountEmail: access.user.email ?? "",
      contacts,
    }
  },
  head: () => ({
    meta: [{ title: "Invito progetto — PoliNetwork" }, { name: "referrer", content: "no-referrer" }],
  }),
  component: Invitation,
})

function Invitation() {
  const { invitation, account, accountEmail, contacts } = Route.useLoaderData()
  const { invite: handle } = Route.useSearch()
  const accept = useServerFn(acceptProjectInvitation)
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [accepted, setAccepted] = useState<{ projectId: number; outcome: "owner" | "claim" } | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [message, setMessage] = useState("")
  const [verifying, setVerifying] = useState(() => verificationState(null, contacts, accountEmail))
  // The contact detail is checked when sending, then again when leaving the field, never while typing.
  const [contactError, setContactError] = useState<string | null>(null)
  const claiming = !!invitation && !invitation.addressMatches

  async function confirm() {
    if (!handle || !invitation || pending) return
    let verification = null
    if (claiming) {
      const chosen = verificationOf(verifying, contacts)
      if (!chosen.verification) {
        setContactError(chosen.problem)
        return
      }
      setContactError(null)
      verification = chosen.verification
    }
    setPending(true)
    setError("")
    let result: { projectId: number; outcome: "owner" | "claim" }
    try {
      const answer = await accept({
        data: claiming
          ? { invite: handle, verification, ...(message.trim() && { message: message.trim() }) }
          : { invite: handle },
      })
      if (answer.status === "unavailable") {
        setUnavailable(true)
        setPending(false)
        return
      }
      result = answer
    } catch (error) {
      console.error(error)
      setError(error instanceof Error ? error.message : "Impossibile accettare l’invito.")
      setPending(false)
      return
    }
    setAccepted(result)
    // Replace the spent invitation before invalidating loaders. A navigation/reload error must never invite a second acceptance.
    try {
      await router.navigate({
        to: "/dashboard/projects/$projectId",
        params: { projectId: String(result.projectId) },
        replace: true,
      })
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      setError(
        result.outcome === "owner"
          ? "Invito accettato: ora gestisci il progetto. Aprilo dal collegamento qui sotto."
          : "Richiesta inviata all’IT Lead. Seguila dalla pagina del progetto, qui sotto."
      )
    }
  }

  return (
    <main className="min-h-dvh bg-background p-6">
      <AppMark />
      <section className="mx-auto mt-16 max-w-lg space-y-5 rounded-xl border bg-card p-6">
        {!invitation || (unavailable && !accepted) ? (
          <>
            <h1 className="text-2xl font-semibold">Invito non disponibile</h1>
            <p>
              L’invito è scaduto, è stato revocato o è già stato usato. Chiedi a chi ti ha invitato di inviarti un nuovo
              collegamento.
            </p>
            <Link to="/dashboard/projects" className="text-sm underline">
              Vai ai progetti
            </Link>
          </>
        ) : (
          <>
            <div className="flex items-center gap-3">
              <ProjectMark
                title={invitation.title}
                logo={invitation.logo}
                className="size-12 shrink-0 rounded-(--pn-r-4)"
              />
              <h1 className="text-2xl font-semibold">Gestisci {invitation.title}</h1>
            </div>
            {invitation.mine ? (
              <p>Gestisci già questo progetto con l’account {account}: l’invito non ti serve.</p>
            ) : invitation.addressMatches ? (
              <p>
                {invitation.invitedBy} ti ha invitato a gestire {invitation.title} nel portale Progetti. Accettando con
                questo account ne diventi subito owner: puoi proporre modifiche alla scheda e invitare altri owner. Il
                sito cambia solo quando l’IT Lead approva una proposta.
              </p>
            ) : (
              <>
                <p>
                  {invitation.invitedBy} ha invitato {invitation.email} a gestire {invitation.title}, ma hai fatto
                  l’accesso con un altro indirizzo. Se hai un account con l’indirizzo invitato, esci e accedi con
                  quello: diventerai subito owner.
                </p>
                <p>
                  Se accetti con questo account, l’IT Lead valuta l’invito come una richiesta di gestione: scegli come
                  può verificare che sei tu.
                </p>
              </>
            )}
            <p className={muted}>
              Account: {account}. L’invito scade il {formatDate(invitation.expiresAt)}.
            </p>
            {claiming && !invitation.mine && !accepted && (
              <fieldset disabled={pending} className="space-y-4">
                <TextField
                  label="Messaggio per l’IT Lead (facoltativo)"
                  hint="Chi sei e che ruolo hai nel progetto. Lo legge solo l’IT Lead."
                  value={message}
                  onChange={setMessage}
                  multiline
                  maxLength={MESSAGE_MAX_LENGTH}
                />
                <VerificationFields
                  state={verifying}
                  onChange={(next) => {
                    if (next.choice !== verifying.choice) setContactError(null)
                    setVerifying(next)
                  }}
                  contacts={contacts}
                  message={claimMessage(invitation.title)}
                  error={contactError}
                  onBlur={() => {
                    if (contactError) setContactError(verificationOf(verifying, contacts).problem)
                  }}
                />
              </fieldset>
            )}
            {error && <p role="alert">{error}</p>}
            {accepted || invitation.mine ? (
              <Link
                to="/dashboard/projects/$projectId"
                params={{ projectId: String(accepted?.projectId ?? invitation.projectId) }}
                className="block underline"
              >
                Apri il progetto
              </Link>
            ) : (
              <Button disabled={pending || (claiming && verifying.choice === null)} onClick={() => void confirm()}>
                {claiming ? "Accetta e invia la richiesta" : "Accetta con questo account"}
              </Button>
            )}
            {(!pending || accepted) && (
              <Link to="/dashboard/projects" className="block text-sm underline">
                Vai ai progetti
              </Link>
            )}
          </>
        )}
      </section>
    </main>
  )
}
