import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"

import { AccountPage } from "@/features/account/account-page"
import { useLinkReturn } from "@/features/account/link-return"
import { loadMyAssociations, MyAssociationsCard } from "@/features/association-portal/portal-home-ui"
import { getIdpLinks } from "@/features/auth/auth.functions"
import { linkReturnSearchSchema } from "@/lib/idp-links"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/account/")({
  // PoliNetwork Auth's `/link` comes back here with `linked` or `link_error` (the Telegram card).
  validateSearch: linkReturnSearchSchema,
  // «Le tue associazioni» lives in My area; an account without one (no `people:self`, like most representatives) finds
  // it here.
  loader: async ({ context }) => {
    const [links, associations] = await Promise.all([
      getIdpLinks(),
      hasPermission(context.permissions, "people:self") ? null : loadMyAssociations(),
    ])
    return { links, associations }
  },
  component: AccountRoute,
})

function AccountRoute() {
  const { user, permissions } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const clearSearch = useCallback(() => navigate({ search: {}, replace: true }), [navigate])
  useLinkReturn(Route.useSearch(), clearSearch)
  const { links, associations } = Route.useLoaderData()
  return (
    <AccountPage
      user={user}
      permissions={permissions}
      links={links}
      associations={
        associations && (
          <MyAssociationsCard
            data={associations}
            sub={user.sub}
            approver={
              hasPermission(permissions, "associations:review") ||
              hasPermission(permissions, "associations:promotions:review")
            }
          />
        )
      }
    />
  )
}
