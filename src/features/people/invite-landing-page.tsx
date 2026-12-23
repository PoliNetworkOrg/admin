import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleCheck, Link2, LinkIcon, LogOut, RefreshCw, TriangleAlert } from "lucide-react"
import { type ReactNode, useEffect, useState } from "react"

import { AppMark } from "@/components/app-mark"
import { InlineAlert, LoadingButton, Sensitive, sensitive, SensitiveDetails } from "@/components/primitives"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { errorHasCode } from "@/lib/errors"
import { submitSignOut } from "@/lib/sign-out"

import { inviteAccessMessage, inviteRoleLabel, shouldPollInvite } from "./invite-role-status"
import { assignmentLabel } from "./people-format"
import { errorMessage } from "./people-hooks"
import {
  acceptPeopleInvite,
  INVITE_CLOSED,
  type InviteCheck,
  type InviteOutcome,
} from "./people-invite-landing.functions"
import { closedInviteCopy, isClosedInviteReason, linkedElsewhereText } from "./people-reasons"
import { hidingIn, RefusalText } from "./people-ui"
import type { PeopleReason } from "./people.contract"

export type InviteLandingState =
  | { step: "malformed" }
  | { step: "check"; token: string; check: InviteCheck }
  /** `outcome` is null when the status couldn't be checked: the page says so and keeps checking. */
  | { step: "linked"; outcome: InviteOutcome | null }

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
            <Invalid reason={state.check.reason} message={state.check.message} account={state.check.account} />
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
  title: ReactNode
  text?: ReactNode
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
      Accesso effettuato come{" "}
      <span className="[overflow-wrap:anywhere]">
        <Sensitive>{account}</Sensitive>
      </span>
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

/**
 * A link that can't be used: what happened, then what to do. A reason this page knows has its own copy; for any other
 * (a backend before #168, or a reason added since) the backend's message says what happened, with its dates.
 */
function Invalid({ reason, message, account }: { reason: PeopleReason | null; message?: string; account?: string }) {
  const copy = closedInviteCopy(reason)
  return (
    <>
      <Heading
        icon={copy.setUp ? CircleCheck : TriangleAlert}
        title={copy.title}
        text={isClosedInviteReason(reason) ? undefined : <SensitiveDetails>{message}</SensitiveDetails>}
      />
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
        // The backend's words: a retry doesn't fix every failure (a rule, a rate limit), and they say which
        const detail = errorMessage(caught, "")
        setError(
          detail
            ? `Non è stato possibile collegare l’account: ${detail}`
            : "Non è stato possibile collegare l’account. Riprova."
        )
      }
      setPending(false)
      return
    }
    // The token is spent: show the outcome, and keep showing it on reload.
    await navigate({ to: "/people/invite", search: { linked: true }, replace: true })
  }

  return (
    <>
      <Heading icon={Link2} title={sensitive`Collegare questo account alla scheda di ${preview.name}?`} />
      <CardContent className="space-y-4">
        <div className="space-y-2 text-sm leading-6 text-muted-foreground">
          <p>
            Collegando l’account riceverai i ruoli assegnati alla scheda di <Sensitive>{preview.name}</Sensitive> in
            People.
          </p>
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
        {linkedTo ? (
          <InlineAlert tone="warning">{hidingIn(linkedElsewhereText(linkedTo.name), [linkedTo.name])}</InlineAlert>
        ) : null}
        {error ? (
          <InlineAlert tone="danger">
            <SensitiveDetails>{error}</SensitiveDetails>
          </InlineAlert>
        ) : null}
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

function Outcome({ outcome }: { outcome: InviteOutcome | null }) {
  const router = useRouter()
  const [refreshing, setRefreshing] = useState(false)
  const [pollFinished, setPollFinished] = useState(false)
  const person = outcome?.person ?? null
  const assignments = outcome?.assignments ?? []
  const canOpenDashboard = outcome?.canOpenDashboard ?? false
  // A check that failed is most likely a blip: keep checking as if the roles were still on their way
  const waitingForAccess = outcome ? shouldPollInvite(assignments, canOpenDashboard) : true
  const polling = !pollFinished && waitingForAccess
  const accessMessage = !outcome
    ? "Non siamo riusciti a verificare lo stato del collegamento. Riprova tra poco."
    : person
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
        title={person ? sensitive`Account collegato alla scheda di ${person.name}` : "Collegamento dell’account"}
        text={outcomeMessage}
      />
      <CardContent className="space-y-4">
        {outcome ? <SignedInAs account={outcome.account} /> : null}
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
                {assignment.status === "refused" || assignment.status === "needs_approval" ? (
                  <RefusalText refusal={assignment.refusal ?? null} />
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {polling ? <p className="text-sm text-muted-foreground">Verifica dei permessi in corso…</p> : null}
        <div className="flex flex-wrap gap-2">
          {outcome?.canOpenDashboard ? (
            <a href={outcome.dashboardHome} className={buttonVariants()}>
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
