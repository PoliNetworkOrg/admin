import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"

import { AccountPage } from "@/features/account/account-page"
import { useLinkReturn } from "@/features/account/link-return"
import { getIdpLinks } from "@/features/auth/auth.functions"
import { linkReturnSearchSchema } from "@/lib/idp-links"

export const Route = createFileRoute("/dashboard/account/")({
  // PoliNetwork Auth's `/link` comes back here with `linked` or `link_error` (the Telegram card).
  validateSearch: linkReturnSearchSchema,
  loader: () => getIdpLinks(),
  component: AccountRoute,
})

function AccountRoute() {
  const { user, permissions } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const clearSearch = useCallback(() => navigate({ search: {}, replace: true }), [navigate])
  useLinkReturn(Route.useSearch(), clearSearch)
  return <AccountPage user={user} permissions={permissions} links={Route.useLoaderData()} />
}
