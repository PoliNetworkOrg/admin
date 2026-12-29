import { createFileRoute, redirect } from "@tanstack/react-router"

import { SignaturePage } from "@/features/signature/signature-page"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/account/signature")({
  // The route checks its own permission rather than trusting the shell's path matching to have recognized it.
  beforeLoad: ({ context }) => {
    if (!hasPermission(context.permissions, "admin:access") && !hasPermission(context.permissions, "people:self"))
      throw redirect({ to: "/unauthorized" })
  },
  component: SignatureRoute,
})

function SignatureRoute() {
  const { user } = Route.useRouteContext()
  return <SignaturePage key={user.sub} accountId={user.sub} user={user} />
}
