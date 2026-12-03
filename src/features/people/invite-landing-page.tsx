import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleCheck, Link2, LinkIcon, LogOut, RefreshCw, TriangleAlert } from "lucide-react"
import { useEffect, useState } from "react"

import { AppMark } from "@/components/app-mark"
import { InlineAlert, LoadingButton } from "@/components/primitives"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { errorHasCode } from "@/lib/errors"
import { submitSignOut } from "@/lib/sign-out"

import { inviteAccessMessage, inviteRoleLabel, shouldPollInvite } from "./invite-role-status"
import { assignmentLabel } from "./people-format"
import {
  acceptPeopleInvite,
  INVITE_CLOSED,
  type InviteCheck,
  type InviteOutcome,
} from "./people-invite-landing.functions"
import { closedInviteCopy, linkedElsewhereText } from "./people-reasons"
import { RefusalText } from "./people-ui"
import type { PeopleReason } from "./people.contract"

export type InviteLandingState =
  | { step: "malformed" }
  | { step: "check"; token: string; check: InviteCheck }
  | { step: "linked"; outcome: InviteOutcome }

/**
 * The page a People invite email links to: confirm, link, and see the roles arrive. It stands outside the dashboard
 * shell, so it works for an account that can't open the dashboard yet.
 */
export function InviteLandingPage({ state }: { state: InviteLandingState }) {
  return (
    <main lang="it" className="flex min-h-dvh flex-col bg-background p-6 max-[520px]:p-3">
      <header className="flex items-center justify-between">
        <AppMark />
        <ThemeToggle />
      </header>
      <Card className="m-auto w-full max-w-[480px] [--card-spacing:--spacing(6)]">
        {state.step === "malformed" ? (
          <Invalid reason="invite_invalid" />
        ) : state.step === "check" ? (
          state.check.status === "valid" ? (
            <Confirm token={state.token} check={state.check} />
          ) : (
            <Invalid reason={state.check.reason} account={state.check.account} />
          )
        ) : (
          <Outcome outcome={state.outcome} />
        )}
      </Card>
    </main>
  )
}

function Heading({
  icon: Icon,
  title,
  text,
  announce = false,
}: {
  icon: typeof Link2
  title: string
  text?: string
  announce?: boolean
}) {
  return (
    <CardHeader>
      <span className="mb-3 flex size-11 items-center justify-center rounded-lg bg-accent text-(--pn-accent)">
        <Icon className="size-5" />
      </span>
      <CardTitle className="text-2xl tracking-[-0.035em]">{title}</CardTitle>
      {text || announce ? (
        <CardDescription role={announce ? "status" : undefined} className="leading-6">
          {text}
        </CardDescription>
      ) : null}
    </CardHeader>
  )
}

function SignedInAs({ account }: { account: string }) {
  return (
    <p className="text-xs text-muted-foreground">
      Accesso effettuato come <span className="[overflow-wrap:anywhere]">{account}</span>
    </p>
  )
}

function SignOutButton({ label = "Usa un altro account" }: { label?: string }) {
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
      <LogOut data-icon="inline-start" /> {label}
    </Button>
  )
}

/** A link that can't be used: what happened (the backend's message, with its dates), then what to do. */
function Invalid({ reason, account }: { reason: PeopleReason | null; account?: string }) {
  const copy = closedInviteCopy(reason)
  return (
    <>
      <Heading icon={copy.setUp ? CircleCheck : TriangleAlert} title={copy.title} />
      <CardContent className="space-y-4">
        <p className="text-sm leading-6 text-muted-foreground">{copy.next}</p>
        {account ? <SignedInAs account={account} /> : null}
        <div className="flex flex-wrap gap-2">
          {copy.setUp ? (
            <a href="/people/invite?linked=true" className={buttonVariants()}>
              Verifica il collegamento
            </a>
          ) : null}
          {copy.signOut ? <SignOutButton /> : null}
        </div>
      </CardContent>
    </>
  )
}

function Confirm({ token, check }: { token: string; check: Extract<InviteCheck, { status: "valid" }> }) {
  const accept = useServerFn(acceptPeopleInvite)
  const navigate = useNavigate()
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { preview, account } = check
  // Linking would fail: say so before the click
  const linkedTo = preview.account.linkedTo

  async function link() {
    setPending(true)
    setError(null)
    try {
      await accept({ data: { token } })
    } catch (caught) {
      console.error(caught)
      if (errorHasCode(caught, INVITE_CLOSED)) {
        // The link closed since the page loaded, or the account is linked elsewhere: check again, and explain
        await router.invalidate({ sync: true })
      } else {
        setError("Non è stato possibile collegare l’account. Riprova.")
      }
      setPending(false)
      return
    }
    // The token is spent: show the outcome, and keep showing it on reload.
    await navigate({ to: "/people/invite", search: { linked: true }, replace: true })
  }

  return (
    <>
      <Heading icon={Link2} title={`Collegare questo account alla scheda di ${preview.name}?`} />
      <CardContent className="space-y-4">
        <div className="space-y-2 text-sm leading-6 text-muted-foreground">
          <p>Collegando l’account riceverai i ruoli assegnati alla scheda di {preview.name} in People.</p>
          <p>
            Se sei socio, usa il tuo account PoliNetwork. Altrimenti puoi usare un account Google, anche con un
            indirizzo diverso da quello dell’invito. Per cambiare account, esci e riapri il link nella mail.
          </p>
          <p>
            Il link funziona una sola volta e scade il{" "}
            {new Intl.DateTimeFormat("it-IT", {
              dateStyle: "long",
              timeZone: "Europe/Rome",
            }).format(new Date(preview.expiresOn))}
            . Se scade, chiedi un nuovo invito a HR o a chi te l’ha inviato.
          </p>
        </div>
        <SignedInAs account={account} />
        {linkedTo ? <InlineAlert tone="warning">{linkedElsewhereText(linkedTo.name)}</InlineAlert> : null}
        {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
        <div className="flex flex-wrap gap-2">
          <LoadingButton
            size="default"
            icon={LinkIcon}
            pending={pending}
            disabled={Boolean(linkedTo)}
            onClick={() => void link()}
          >
            Collega questo account
          </LoadingButton>
          <SignOutButton />
        </div>
      </CardContent>
    </>
  )
}

function Outcome({ outcome }: { outcome: InviteOutcome }) {
  const router = useRouter()
  const [refreshing, setRefreshing] = useState(false)
  const [pollFinished, setPollFinished] = useState(false)
  const { person, assignments, canOpenDashboard, account } = outcome
  const waitingForAccess = shouldPollInvite(assignments, canOpenDashboard)
  const polling = !pollFinished && waitingForAccess
  const accessMessage = person
    ? inviteAccessMessage(assignments, canOpenDashboard)
    : "Questo account non è collegato a una scheda People."
  const outcomeMessage =
    pollFinished && waitingForAccess
      ? `${accessMessage} La verifica automatica è terminata. Seleziona «Verifica di nuovo» per aggiornare lo stato.`
      : accessMessage

  useEffect(() => {
    if (!polling) return
    const deadline = Date.now() + 120_000
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const timeout = setTimeout(() => {
      stopped = true
      clearTimeout(timer)
      setPollFinished(true)
    }, 120_000)

    function schedule() {
      if (stopped || Date.now() + 3_000 >= deadline) return
      timer = setTimeout(async () => {
        if (stopped || Date.now() >= deadline) return
        try {
          await router.invalidate({ sync: true })
        } catch (error) {
          console.error(error)
        }
        schedule()
      }, 3_000)
    }

    schedule()
    return () => {
      stopped = true
      clearTimeout(timer)
      clearTimeout(timeout)
    }
  }, [polling, router])

  async function checkAgain() {
    setRefreshing(true)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <>
      <Heading
        icon={Link2}
        announce
        title={person ? `Account collegato alla scheda di ${person.name}` : "Collegamento dell’account"}
        text={outcomeMessage}
      />
      <CardContent className="space-y-4">
        <SignedInAs account={account} />
        {assignments.length ? (
          <ul className="divide-y rounded-lg border">
            {assignments.map((assignment, index) => (
              <li
                key={`${assignment.kind}-${assignment.team}-${assignment.since}-${index}`}
                className="flex flex-col gap-1 px-3 py-2.5"
              >
                <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                  {assignmentLabel(assignment)}
                  <span>{inviteRoleLabel[assignment.status]}</span>
                </span>
                {assignment.status === "refused" ? <RefusalText refusal={assignment.refusal ?? null} /> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {polling ? <p className="text-sm text-muted-foreground">Verifica dei permessi in corso…</p> : null}
        <div className="flex flex-wrap gap-2">
          {canOpenDashboard ? (
            <a href="/dashboard/account/me" className={buttonVariants()}>
              Apri la dashboard
            </a>
          ) : !polling ? (
            <LoadingButton
              size="default"
              variant="outline"
              icon={RefreshCw}
              pending={refreshing}
              onClick={() => void checkAgain()}
            >
              Verifica di nuovo
            </LoadingButton>
          ) : null}
        </div>
      </CardContent>
    </>
  )
}
