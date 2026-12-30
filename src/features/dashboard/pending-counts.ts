import type { PendingCounts } from "@/components/shell"
import {
  getPortalEventsPendingCount,
  getPortalRequestsPendingCount,
} from "@/features/association-portal/portal-review.functions"
import { getPostsToReviewCount } from "@/features/blog/publication.functions"
import { getEsignPendingCount } from "@/features/esign/esign.functions"
import { getPendingGroupLinkReportsCount } from "@/features/group-link-reports/reports.functions"
import { getSuggestionsPendingCount } from "@/features/group-suggestions/group-suggestions.functions"
import { getRoleApprovalsCount } from "@/features/people/people-approvals.functions"
import { getProjectRequestsPendingCount } from "@/features/project-portal/project-review.functions"
import { getDraftsInApprovalCount } from "@/features/regulations/regulations-manage.functions"
import { getFeesToReviewCount } from "@/features/soci/soci.functions"
import { getModerationPendingCount } from "@/features/telegram/moderation/moderation.functions"
import {
  canModerateTelegram,
  canPublishPosts,
  canReviewSuggestions,
  hasPermission,
  type Permission,
} from "@/server/permissions"

async function load(count: () => Promise<number>) {
  try {
    return await count()
  } catch (error) {
    console.error(error)
    return null
  }
}

/** The counts read again on their own: those the bot and the website change, and the posts, which the editor changes. */
const LIVE_COUNTS = {
  // Reading reports needs the same permission as managing them.
  reports: getPendingGroupLinkReportsCount,
  // User reports and spam reviews; a message sent with a grant only asks to be looked at.
  moderation: getModerationPendingCount,
  posts: getPostsToReviewCount,
}

export type LivePendingKey = keyof typeof LIVE_COUNTS

/** One count read again, or nothing when the user may not read it. A failed read keeps the one there was. */
export function reloadPendingCount(pending: PendingCounts, key: LivePendingKey) {
  const previous = pending[key]
  return previous && load(LIVE_COUNTS[key]).then((count) => count ?? previous)
}

/**
 * What waits for the user, for the counts in the navigation, To do and Overview. Each count loads on its own and is
 * decoration: null when it failed, as its page reports the error. One the user may not read isn't requested.
 */
export function loadPendingCounts(permissions: readonly string[]): PendingCounts {
  const can = (...needed: Permission[]) =>
    ["admin:access" as const, ...needed].every((permission) => hasPermission(permissions, permission))
  return {
    ...(can("web:reports:manage") && { reports: load(LIVE_COUNTS.reports) }),
    ...(can() && canModerateTelegram(permissions) && { moderation: load(LIVE_COUNTS.moderation) }),
    ...(can("esign:sign") && { signatures: load(getEsignPendingCount) }),
    // The transfer receipts of this fee year.
    ...(can("soci:read") && { fees: load(getFeesToReviewCount) }),
    // Only for those who can approve them.
    ...(can("people:read", "people:write") && { approvals: load(getRoleApprovalsCount) }),
    ...(can("associations:review") && {
      events: load(getPortalEventsPendingCount),
      associationRequests: load(getPortalRequestsPendingCount),
    }),
    ...(can("projects:review") && { projectRequests: load(getProjectRequestsPendingCount) }),
    ...(can() && canPublishPosts(permissions) && { posts: load(LIVE_COUNTS.posts) }),
    ...(can("regulations:manage") && { drafts: load(getDraftsInApprovalCount) }),
    // Only the ones they can decide.
    ...(can() && canReviewSuggestions(permissions) && { groupSuggestions: load(getSuggestionsPendingCount) }),
  }
}
