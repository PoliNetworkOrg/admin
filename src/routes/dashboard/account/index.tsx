import { createFileRoute } from "@tanstack/react-router"
import { useCallback } from "react"

import { AccountPage } from "@/features/account/account-page"
import { useLinkReturn } from "@/features/account/link-return"
import { getIdpLinks } from "@/features/auth/auth.functions"
import { getProjectHome } from "@/features/project-portal/project-portal.functions"
import { linkReturnSearchSchema } from "@/lib/idp-links"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard/account/")({
  // PoliNetwork Auth's `/link` comes back here with `linked` or `link_error` (the Telegram card).
  validateSearch: linkReturnSearchSchema,
  // «I tuoi progetti» lives in My area; an account without one (no `people:self`, like most project owners) finds it here.
  loader: async ({ context }) => {
    const [links, projects] = await Promise.all([
      getIdpLinks(),
      hasPermission(context.permissions, "people:self")
        ? null
        : getProjectHome().catch((error) => {
            console.error(error)
            return "error" as const
          }),
    ])
    return { links, projects }
  },
  component: AccountRoute,
})

function AccountRoute() {
  const { user, permissions } = Route.useRouteContext()
  const navigate = Route.useNavigate()
  const clearSearch = useCallback(() => navigate({ search: {}, replace: true }), [navigate])
  useLinkReturn(Route.useSearch(), clearSearch)
  const { links, projects } = Route.useLoaderData()
  return <AccountPage user={user} permissions={permissions} links={links} projects={projects} />
}
