import type { PendingCounts } from "@/components/shell"
import {
  getPortalEventsPendingCount,
  getPortalRequestsPendingCount,
} from "@/features/association-portal/portal-review.functions"
import { getEsignPendingCount } from "@/features/esign/esign.functions"
import { getPendingGroupLinkReports } from "@/features/group-link-reports/reports.functions"
import { getRoleApprovals } from "@/features/people/people-approvals.functions"
import { getProjectRequestsPendingCount } from "@/features/project-portal/project-review.functions"
import { getDraftsInApprovalCount } from "@/features/regulations/regulations-manage.functions"
import { getFeesToReviewCount } from "@/features/soci/soci.functions"
import { getModerationPendingCount } from "@/features/telegram/moderation/moderation.functions"
import { canModerateTelegram, hasPermission, type Permission } from "@/server/permissions"

async function load(count: () => Promise<number>) {
  try {
    return await count()
  } catch (error) {
    console.error(error)
    return null
  }
}

/**
 * What waits for the user, for the counts in the navigation, To do and Overview. Each count loads on its own and is
 * decoration: null when it failed, as its page reports the error. One the user may not read isn't requested.
 */
export function loadPendingCounts(permissions: readonly string[]): PendingCounts {
  const can = (...needed: Permission[]) =>
    ["admin:access" as const, ...needed].every((permission) => hasPermission(permissions, permission))
  return {
    // Reading reports needs the same permission as managing them.
    ...(can("web:reports:manage") && { reports: load(async () => (await getPendingGroupLinkReports()).length) }),
    // User reports and spam reviews; a message sent with a grant only asks to be looked at.
    ...(can() && canModerateTelegram(permissions) && { moderation: load(getModerationPendingCount) }),
    ...(can("esign:sign") && { signatures: load(getEsignPendingCount) }),
    // The transfer receipts of this fee year.
    ...(can("soci:read") && { fees: load(getFeesToReviewCount) }),
    // Only for those who can approve them.
    ...(can("people:read", "people:write") && { approvals: load(async () => (await getRoleApprovals()).length) }),
    ...(can("associations:review") && {
      events: load(getPortalEventsPendingCount),
      associationRequests: load(getPortalRequestsPendingCount),
    }),
    ...(can("projects:review") && { projectRequests: load(getProjectRequestsPendingCount) }),
    ...(can("regulations:manage") && { drafts: load(getDraftsInApprovalCount) }),
  }
}
