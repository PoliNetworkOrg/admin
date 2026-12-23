import { createFileRoute, isRedirect, Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { LogOut } from "lucide-react"
import { type ReactNode, useState } from "react"
import { z } from "zod"

import { AppMark } from "@/components/app-mark"
import { LoadingButton } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { TextField } from "@/features/association-portal/portal-ui"
import { getDashboardAccess } from "@/features/auth/auth.functions"
import { acceptProjectInvitation, getProjectInvitation } from "@/features/project-portal/project-invitation.functions"
import { claimMessage } from "@/features/project-portal/project-message"
import { formatDate, muted, ProjectMark } from "@/features/project-portal/project-portal-ui"
import { getProjectSupportContacts } from "@/features/project-portal/project-portal.functions"
import type { ProjectInvitation, ProjectSupportContacts } from "@/features/project-portal/project-portal.types"
import { VerificationFields, verificationOf, verificationState } from "@/features/project-portal/project-verification"
import { signInRedirect } from "@/lib/sign-in"
import { submitSignOut } from "@/lib/sign-out"

/** The backend's limit for a claim's message. */
const MESSAGE_MAX_LENGTH = 1000
const noContacts: ProjectSupportContacts = { emails: [], whatsapp: [] }

/** Where another account's claim may ask to write to: without them the form only lacks that option. */
const readContacts = () =>
  getProjectSupportContacts().catch((error) => {
    console.error(error)
    return noContacts
  })

/**
 * `/projects/invite`, outside the dashboard shell: an invitation to manage a project, from the backend's email. The
 * server has already exchanged the email's `?token=` for `?invite=` and a sealed one-hour cookie (`src/start.ts`), so the
 * sign-in returns here without the token. The page shows the signed-in account before accepting: with the invited
 * address the account becomes an owner at once, with another one, or one removed from the owners since, accepting opens a
 * claim the IT Lead verifies.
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
    if (!deps.invite) return { status: "unavailable" } as const
    try {
      const access = await getDashboardAccess()
      // Sign-in returns to the opaque handle, which is usable only with this browser’s cookie.
      if (access.status === "unauthenticated") throw signInRedirect(location.href)
      const read = await getProjectInvitation({ data: { invite: deps.invite } })
      if (read.status !== "open") return read
      const { invitation } = read
      // Another account's acceptance is a claim: it chooses how the IT Lead verifies it, possibly writing to a Recapito.
      const contacts = !invitation.addressMatches && !invitation.mine ? await readContacts() : noContacts
      return {
        status: "open",
        invite: deps.invite,
        invitation,
        accountSub: access.user.sub,
        account: access.user.email || access.user.name,
        accountEmail: access.user.email ?? "",
        contacts,
      } as const
    } catch (error) {
      if (isRedirect(error)) throw error
      console.error(error)
      // Said by the page, in Italian: the router's own error page is the dashboard's, in English.
      return { status: "failed" } as const
    }
  },
  head: () => ({
    meta: [{ title: "Invito progetto — PoliNetwork" }, { name: "referrer", content: "no-referrer" }],
  }),
  component: Invitation,
})

function Invitation() {
  const data = Route.useLoaderData()
  const router = useRouter()
  const [restarts, setRestarts] = useState(0)
  // The page starts over for the account signed in now, which has to confirm for itself: from an empty form even when
  // the session went back to the account the page showed.
  async function startOver() {
    await router.invalidate({ sync: true })
    setRestarts((count) => count + 1)
  }
  return (
    <main className="min-h-dvh bg-background p-6">
      <AppMark />
      <section className="mx-auto mt-16 max-w-lg space-y-5 rounded-xl border bg-card p-6">
        {data.status === "failed" ? (
          <LoadFailed />
        ) : data.status === "unavailable" ? (
          <Unavailable />
        ) : data.status === "expired-session" ? (
          <ExpiredSession />
        ) : (
          <OpenInvitation
            key={`${data.invite}:${data.accountSub}:${restarts}`}
            {...data}
            accountChanged={restarts > 0}
            onAccountChanged={startOver}
          />
        )}
      </section>
    </main>
  )
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {children}
      <Link to="/dashboard/projects" className="block text-sm underline">
        Vai ai progetti
      </Link>
    </>
  )
}

function Unavailable() {
  return (
    <Message title="Invito non disponibile">
      <p>
        L’invito è scaduto, è stato revocato o è già stato usato. Chiedi a chi ti ha invitato di inviarti un nuovo
        collegamento.
      </p>
    </Message>
  )
}

/** The cookie this page relies on lasts an hour: the invitation itself may well be open still. */
function ExpiredSession() {
  return (
    <Message title="Riapri l’invito dall’email">
      <p>
        Per sicurezza questa pagina resta valida un’ora. Riapri il collegamento dall’email dell’invito per continuare.
        Se l’hai già accettato, trovi il progetto nel portale.
      </p>
    </Message>
  )
}

function SignOutButton() {
  const [pending, setPending] = useState(false)
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => {
        setPending(true)
        submitSignOut()
      }}
    >
      <LogOut data-icon="inline-start" aria-hidden />
      Usa un altro account
    </Button>
  )
}

function LoadFailed() {
  const router = useRouter()
  const [retrying, setRetrying] = useState(false)
  async function retry() {
    setRetrying(true)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    } finally {
      setRetrying(false)
    }
  }
  return (
    <Message title="Impossibile aprire l’invito">
      <p>Non siamo riusciti a verificare l’invito. Riprova tra poco, o riapri il collegamento dall’email.</p>
      <LoadingButton size="default" pending={retrying} onClick={() => void retry()}>
        Riprova
      </LoadingButton>
    </Message>
  )
}

function OpenInvitation({
  invite: handle,
  invitation,
  accountSub,
  account,
  accountEmail,
  contacts: loadedContacts,
  accountChanged,
  onAccountChanged,
}: {
  invite: string
  invitation: ProjectInvitation
  accountSub: string
  account: string
  accountEmail: string
  contacts: ProjectSupportContacts
  /** This page started over for `accountSub`, after another account's confirmation was not accepted. */
  accountChanged: boolean
  /** The browser is signed in with another account than `accountSub`: reads the page again for that one. */
  onAccountChanged: () => Promise<void>
}) {
  const accept = useServerFn(acceptProjectInvitation)
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [accepted, setAccepted] = useState<{ projectId: number; outcome: "owner" | "claim" } | null>(null)
  const [closed, setClosed] = useState<"unavailable" | "expired-session" | null>(null)
  // The backend no longer takes this account for the invited one: accepting becomes a claim, as with another account.
  const [unverified, setUnverified] = useState(false)
  const [contacts, setContacts] = useState(loadedContacts)
  const [message, setMessage] = useState("")
  const [verifying, setVerifying] = useState(() => verificationState(null, contacts, accountEmail))
  // The contact detail is checked when sending, then again when leaving the field, never while typing.
  const [contactError, setContactError] = useState<string | null>(null)
  const claiming = !invitation.addressMatches || unverified

  async function confirm() {
    if (pending) return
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
          ? { invite: handle, account: accountSub, verification, ...(message.trim() && { message: message.trim() }) }
          : { invite: handle, account: accountSub },
      })
      if (answer.status === "account-changed") {
        await onAccountChanged()
        setPending(false)
        return
      }
      if (answer.status === "unavailable" || answer.status === "expired-session") {
        setClosed(answer.status)
        setPending(false)
        return
      }
      if (answer.status === "unverified") {
        const listed = await readContacts()
        setContacts(listed)
        setVerifying(verificationState(null, listed, accountEmail))
        setUnverified(true)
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

  if (closed) return closed === "unavailable" ? <Unavailable /> : <ExpiredSession />
  return (
    <>
      {/* Only while there is something to confirm: not once accepted, nor for an account that owns the project already. */}
      {accountChanged && !invitation.mine && !accepted && (
        <p role="alert">
          Nel frattempo hai fatto l’accesso con un altro account, quindi non abbiamo accettato l’invito. Controlla
          l’account qui sotto e conferma di nuovo.
        </p>
      )}
      <div className="flex items-center gap-3">
        <ProjectMark title={invitation.title} logo={invitation.logo} className="size-12 shrink-0 rounded-(--pn-r-4)" />
        <h1 className="text-2xl font-semibold">Gestisci {invitation.title}</h1>
      </div>
      {invitation.mine ? (
        <p>Gestisci già questo progetto con l’account {account}: l’invito non ti serve.</p>
      ) : invitation.removedOwner ? (
        <p>
          {invitation.invitedBy} ha invitato {invitation.email} a gestire {invitation.title}, ma dopo l’invio questo
          account è stato tolto dagli owner del progetto. Puoi accettare lo stesso: l’IT Lead valuta l’invito come una
          richiesta di gestione, scegli come può verificare che sei tu.
        </p>
      ) : unverified ? (
        <p role="alert">
          Non possiamo confermare che l’indirizzo invitato sia solo di questo account. Puoi accettare lo stesso: l’IT
          Lead valuta l’invito come una richiesta di gestione, scegli come può verificare che sei tu.
        </p>
      ) : invitation.addressMatches ? (
        <p>
          {invitation.invitedBy} ti ha invitato a gestire {invitation.title} nel portale Progetti. Accettando con questo
          account ne diventi subito owner: puoi proporre modifiche alla scheda e invitare altri owner. Il sito cambia
          solo quando l’IT Lead approva una proposta.
        </p>
      ) : (
        <>
          <p>
            {invitation.invitedBy} ha invitato {invitation.email} a gestire {invitation.title}, ma hai fatto l’accesso
            con un altro indirizzo. Se hai un account con l’indirizzo invitato, esci, riapri il link nella mail e accedi
            con quello: diventerai subito owner.
          </p>
          <p>
            Se accetti con questo account, l’IT Lead valuta l’invito come una richiesta di gestione: scegli come può
            verificare che sei tu.
          </p>
        </>
      )}
      <p className={muted}>
        Account: {account}.{/* Nothing left to accept: the invitation may be closed already. */}
        {!invitation.mine && !accepted && ` L’invito scade il ${formatDate(invitation.expiresAt)}.`}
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
            message={claimMessage(invitation.title, accountEmail)}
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
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || (claiming && verifying.choice === null)} onClick={() => void confirm()}>
            {claiming ? "Accetta e invia la richiesta" : "Accetta con questo account"}
          </Button>
          {claiming && !pending && <SignOutButton />}
        </div>
      )}
      {(!pending || accepted) && (
        <Link to="/dashboard/projects" className="block text-sm underline">
          Vai ai progetti
        </Link>
      )}
    </>
  )
}
