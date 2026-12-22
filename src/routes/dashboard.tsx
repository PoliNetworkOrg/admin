import { createFileRoute, redirect } from "@tanstack/react-router"

import { RouteNotFound } from "@/components/route-error"
import { canOpenPage, DashboardShell, documentTitle, matchPath, NO_PEOPLE_ROLES } from "@/components/shell"
import { getDashboardAccess } from "@/features/auth/auth.functions"
import { getEsignPendingCount } from "@/features/esign/esign.functions"
import { EsignSigningHost } from "@/features/esign/signing-host"
import { getPendingGroupLinkReports } from "@/features/group-link-reports/reports.functions"
import { getRoleApprovals } from "@/features/people/people-approvals.functions"
import { getMyPeopleRoles } from "@/features/people/people.functions"
import { getProjectRequestsPendingCount } from "@/features/project-portal/project-review.functions"
import { getMyRegulations } from "@/features/regulations/regulations.functions"
import { getFeesToReviewCount } from "@/features/soci/soci.functions"
import { getModerationPendingCount } from "@/features/telegram/moderation/moderation.functions"
import { signInRedirect } from "@/lib/sign-in"
import { canModerateTelegram, hasPermission } from "@/server/permissions"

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
  // Not awaited: the panel counts stream in. It is decoration, so a failed load hides it; the Reports page reports
  // the error. `router.invalidate()` (e.g. after resolving a report) refreshes it. Reading reports needs the same
  // permission as managing them.
  loader: ({ context }) => ({
    pending: {
      reports: hasPermission(context.permissions, "web:reports:manage")
        ? getPendingGroupLinkReports().then(
            (reports) => reports.length,
            (error) => {
              console.error(error)
              return null
            }
          )
        : Promise.resolve(null),
      // Documents waiting for the user's signature: a dot on Signatures and a count on To sign.
      signatures: hasPermission(context.permissions, "esign:sign")
        ? getEsignPendingCount().then(
            (count) => count,
            (error) => {
              console.error(error)
              return null
            }
          )
        : Promise.resolve(null),
      // Transfer receipts waiting for review this fee year: a count on Soci › Fees, like Reports › Open.
      fees:
        hasPermission(context.permissions, "admin:access") && hasPermission(context.permissions, "soci:read")
          ? getFeesToReviewCount().then(
              (count) => count,
              (error) => {
                console.error(error)
                return null
              }
            )
          : Promise.resolve(null),
      // People roles waiting for approval, for those who can approve them: a count on People › Linking.
      approvals:
        hasPermission(context.permissions, "admin:access") &&
        hasPermission(context.permissions, "people:read") &&
        hasPermission(context.permissions, "people:write")
          ? getRoleApprovals().then(
              (approvals) => approvals.length,
              (error) => {
                console.error(error)
                return null
              }
            )
          : Promise.resolve(null),
      // Progetti requests waiting for the IT Lead: a count on Progetti › Richieste.
      projectRequests:
        hasPermission(context.permissions, "admin:access") && hasPermission(context.permissions, "projects:review")
          ? getProjectRequestsPendingCount().then(
              (count) => count,
              (error) => {
                console.error(error)
                return null
              }
            )
          : Promise.resolve(null),
      // User reports and spam reviews waiting for a moderator: a dot on Telegram and a count on Moderation.
      moderation:
        hasPermission(context.permissions, "admin:access") && canModerateTelegram(context.permissions)
          ? getModerationPendingCount().then(
              (count) => count,
              (error) => {
                console.error(error)
                return null
              }
            )
          : Promise.resolve(null),
    },
  }),
  staleTime: 60_000,
  // One title for every dashboard page, from the deepest match: "{Section} - {Service} - PoliNetwork Admin".
  head: ({ matches }) => ({ meta: [{ title: documentTitle(matchPath(matches.at(-1)?.pathname ?? "/dashboard")) }] }),
  // Unknown `/dashboard/…` URLs render in the shell's content column; a failure in this route's own `beforeLoad` or
  // loader has no shell yet, so the same component centres itself on the page.
  notFoundComponent: RouteNotFound,
  component: DashboardLayout,
})

function DashboardLayout() {
  const { user } = Route.useRouteContext()
  const { pending } = Route.useLoaderData()
  // A signature from New request or a batch keeps its dialog while the page it lands on loads.
  return (
    <EsignSigningHost>
      <DashboardShell user={user} pending={pending} />
    </EsignSigningHost>
  )
}
