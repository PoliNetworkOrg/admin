import { createFileRoute, redirect, useRouter } from "@tanstack/react-router"
import { ExternalLink, LogOut, ShieldX } from "lucide-react"
import { useState } from "react"

import { AppMark } from "@/components/app-mark"
import { ThemeToggle } from "@/components/theme-toggle"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getDashboardAccess, getIdpAccountUrl } from "@/features/auth/auth.functions"
import { inviteAccessMessage } from "@/features/people/invite-role-status"
import { getPeopleInviteOutcome } from "@/features/people/people-invite-landing.functions"
import { signInRedirect } from "@/lib/sign-in"
import { submitSignOut } from "@/lib/sign-out"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/unauthorized")({
  beforeLoad: async () => {
    const access = await getDashboardAccess()
    if (access.status === "unauthenticated") throw signInRedirect()
    if (access.status === "authorized")
      throw redirect({ to: hasPermission(access.permissions, "people:self") ? "/dashboard/account/me" : "/dashboard" })
    return { user: access.user, stale: access.stale }
  },
  loader: async () => {
    const [accountUrl, outcome] = await Promise.all([
      getIdpAccountUrl(),
      getPeopleInviteOutcome().then(
        (outcome) => ({ status: "loaded", outcome }) as const,
        (error) => {
          console.error(error)
          return { status: "unavailable" } as const
        }
      ),
    ])
    return { accountUrl, outcome }
  },
  component: Unauthorized,
})

function Unauthorized() {
  const { user, stale } = Route.useRouteContext()
  const { accountUrl, outcome } = Route.useLoaderData()
  // Stale permissions come first: the outcome's dashboard access is computed from the same missing snapshot. A failed
  // status check says nothing about the account, so the page keeps its own copy and only offers to check again.
  const linked = !stale && outcome.status === "loaded" && outcome.outcome.person ? outcome.outcome : null
  const unavailable = outcome.status === "unavailable"
  const router = useRouter()
  const [checking, setChecking] = useState(false)
  async function checkAgain() {
    setChecking(true)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    } finally {
      setChecking(false)
    }
  }
  const [pending, setPending] = useState(false)

  return (
    <main className="flex min-h-dvh flex-col bg-background p-6 max-[520px]:p-3">
      <header className="flex items-center justify-between">
        <AppMark />
        <ThemeToggle />
      </header>
      <Card className="m-auto w-full max-w-[460px] [--card-spacing:--spacing(6)]">
        <CardHeader lang={linked ? "it" : undefined}>
          <span className="mb-3 flex size-11 items-center justify-center rounded-lg bg-accent text-destructive">
            <ShieldX className="size-5" />
          </span>
          <CardTitle className="text-2xl tracking-[-0.035em]">
            {linked
              ? "Account collegato"
              : stale
                ? "Permissions are temporarily unavailable"
                : "Administrator access required"}
          </CardTitle>
          <CardDescription role="status" className="leading-6">
            {linked
              ? inviteAccessMessage(linked.assignments, linked.canOpenDashboard)
              : stale
                ? "The dashboard can't confirm your permissions right now. Try again in a few minutes."
                : "Your PoliNetwork account does not have dashboard access. Contact an IT administrator if this is unexpected."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {linked?.assignments
            .filter(({ status }) => status === "refused" || status === "needs_approval")
            .map((role, index) =>
              role.refusal ? (
                <p key={index} className="text-sm text-destructive">
                  {role.refusal}
                </p>
              ) : null
            )}
          <p className="text-xs text-muted-foreground">Signed in as {user.email || user.name}</p>
          <div className="flex flex-wrap gap-2">
            {linked ? (
              <Button lang="it" disabled={checking} onClick={() => void checkAgain()}>
                Verifica di nuovo
              </Button>
            ) : unavailable || stale ? (
              <Button disabled={checking} onClick={() => void checkAgain()}>
                Check again
              </Button>
            ) : null}
            <a href={accountUrl} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline" })}>
              <ExternalLink data-icon="inline-start" /> PoliNetwork Auth
            </a>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => {
                setPending(true)
                submitSignOut()
              }}
            >
              <LogOut data-icon="inline-start" /> Sign out
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  )
}
