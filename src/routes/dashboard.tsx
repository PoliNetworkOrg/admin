import { createFileRoute, redirect } from "@tanstack/react-router"

import { RouteNotFound } from "@/components/route-error"
import { canOpenPage, DashboardShell, documentTitle, matchPath, NO_PEOPLE_ROLES } from "@/components/shell"
import { getDashboardAccess } from "@/features/auth/auth.functions"
import { PendingCountsProvider, ReloadPendingProvider, useLivePending } from "@/features/dashboard/live-pending"
import { loadPendingCounts } from "@/features/dashboard/pending-counts"
import { EsignSigningHost } from "@/features/esign/signing-host"
import { FavoritesProvider, loadFavorites } from "@/features/favorites/favorites-provider"
import { LiveProvider } from "@/features/live/live-provider"
import { getMyPeopleRoles } from "@/features/people/people.functions"
import { getMyRegulations } from "@/features/regulations/regulations.functions"
import { signInRedirect } from "@/lib/sign-in"
import { hasPermission } from "@/server/permissions"

export const Route = createFileRoute("/dashboard")({
  // Every signed-in account with a fresh `me.access` can open Associazioni and Progetti; every other area needs its own
  // permission (`admin:access`, `people:self`, `regulations:read` or a draft assignment or delega). The permissions,
  // the roles from the person's People record and their way into Regolamenti go into the route context for `useCan`
  // and the navigation; pages the user can't open send them to their own area. The backend enforces every call
  // regardless.
  beforeLoad: async ({ location }) => {
    // Invites sent before the landing page moved out of the dashboard link here; the gate would turn away someone
    // whose roles aren't applied yet.
    const invite =
      location.pathname === "/dashboard/account/me" ? new URLSearchParams(location.searchStr).get("peopleInvite") : null
    if (invite) throw redirect({ to: "/people/invite", search: { token: invite } })
    const access = await getDashboardAccess()
    if (access.status === "unauthenticated") throw signInRedirect(location.href)
    if (access.status === "forbidden") throw redirect({ to: "/unauthorized" })
    const [roles, regulations] = await Promise.all([
      hasPermission(access.permissions, "people:self")
        ? getMyPeopleRoles().catch((error) => {
            console.error(error)
            return NO_PEOPLE_ROLES
          })
        : NO_PEOPLE_ROLES,
      // `regulations:read` already opens Bozze; anyone else needs a draft assignment or a delega.
      hasPermission(access.permissions, "regulations:read")
        ? false
        : getMyRegulations().then(
            (me) => me.assignedDrafts + me.deleghe > 0,
            (error) => {
              console.error(error)
              return false
            }
          ),
    ])
    const peopleRoles = { ...roles, regulations }
    if (!canOpenPage(matchPath(location.pathname), access.permissions, peopleRoles)) {
      throw redirect({
        to: hasPermission(access.permissions, "people:self")
          ? "/dashboard/account/me"
          : hasPermission(access.permissions, "admin:access")
            ? "/dashboard"
            : regulations
              ? "/dashboard/regulations/drafts"
              : "/dashboard/associations",
      })
    }
    return { user: access.user, permissions: access.permissions, peopleRoles }
  },
  // The counts aren't awaited: they stream in. `router.invalidate()` (e.g. after resolving a report) refreshes them. The
  // favorites are, for the server to render the sidebar and the page's star.
  loader: async ({ context }) => {
    const pending = loadPendingCounts(context.permissions)
    return { pending, favorites: await loadFavorites(context.user.sub) }
  },
  staleTime: 60_000,
  // One title for every dashboard page, from the deepest match: "{Section} - {Service} - PoliNetwork Admin".
  head: ({ matches }) => ({ meta: [{ title: documentTitle(matchPath(matches.at(-1)?.pathname ?? "/dashboard")) }] }),
  // Unknown `/dashboard/…` URLs render in the shell's content column; a failure in this route's own `beforeLoad` or
  // loader has no shell yet, so the same component centres itself on the page.
  notFoundComponent: RouteNotFound,
  component: DashboardLayout,
})

function DashboardLayout() {
  const permissions = Route.useRouteContext({ select: (context) => context.permissions })
  // A signature from New request or a batch keeps its dialog while the page it lands on loads.
  return (
    <EsignSigningHost>
      <LiveProvider enabled={hasPermission(permissions, "admin:access")}>
        <LiveShell />
      </LiveProvider>
    </EsignSigningHost>
  )
}

function LiveShell() {
  const { user } = Route.useRouteContext()
  const { pending, reload } = useLivePending(Route.useLoaderData({ select: (data) => data.pending }))
  const favorites = Route.useLoaderData({ select: (data) => data.favorites })
  return (
    <PendingCountsProvider value={pending}>
      <ReloadPendingProvider value={reload}>
        <FavoritesProvider loaded={favorites}>
          <DashboardShell user={user} pending={pending} />
        </FavoritesProvider>
      </ReloadPendingProvider>
    </PendingCountsProvider>
  )
}
