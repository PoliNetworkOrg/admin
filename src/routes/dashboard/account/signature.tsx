import { createFileRoute } from "@tanstack/react-router"

import { SignaturePage } from "@/features/signature/signature-page"

export const Route = createFileRoute("/dashboard/account/signature")({
  component: SignatureRoute,
})

function SignatureRoute() {
  const { user } = Route.useRouteContext()
  return <SignaturePage user={user} />
}
