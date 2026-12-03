import { createFileRoute, redirect } from "@tanstack/react-router"
import { z } from "zod"

import { getSessionState } from "@/features/auth/auth.functions"
import { LoginPage } from "@/features/auth/login-page"

export const Route = createFileRoute("/login")({
  validateSearch: z.object({ error: z.string().optional(), returnTo: z.string().optional() }),
  beforeLoad: async ({ search }) => {
    const { agentMode, signedIn } = await getSessionState()
    // A failed sign-in still explains itself, with its Try again, even when another tab has signed in meanwhile
    if (!agentMode && signedIn && !search.error) throw redirect({ to: "/dashboard" })
    return { agentMode }
  },
  component: LoginRoute,
})

function LoginRoute() {
  const { error, returnTo } = Route.useSearch()
  const { agentMode } = Route.useRouteContext()
  return <LoginPage error={error} returnTo={returnTo} agentMode={agentMode} />
}
