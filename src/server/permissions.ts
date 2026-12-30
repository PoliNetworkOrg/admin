/**
 * The IdP permissions the dashboard reads from `me.access` (RFC v3 §4.1, §8). They only decide what the UI shows and
 * which server functions run; the backend checks every call again.
 */
export const PERMISSIONS = [
  "admin:access",
  "tg:users:read",
  "tg:messages:read",
  "tg:audit:read",
  "tg:groups:manage",
  "tg:grants:read",
  "tg:grants:manage",
  "tg:moderate",
  "tg:moderate:global",
  "tg:messages:delete",
  "wa:groups:manage",
  "groups:labels:write",
  "web:content:write",
  "web:reports:manage",
  // The website's blog: writing one's own posts, publishing everyone's, editing everyone's. `web:content:write` gives
  // nothing here.
  "web:posts:write",
  "web:posts:publish",
  "web:posts:manage",
  "azure:members:read",
  "azure:groups:read",
  "people:self",
  "people:read",
  "people:write",
  "people:appoint",
  "people:link",
  "people:delete",
  "soci:read",
  "soci:write",
  "esign:sign",
  "esign:requests:manage",
  "esign:drives:manage",
  "audit:read",
  "regulations:read",
  "regulations:write",
  "regulations:manage",
  "regulations:rectify",
  "associations:review",
  // Promotion requests (RRI reg. 4 art. 7 c. 9): the Direttivo, or a commission it delegates to.
  "associations:promotions:review",
  // Promotion credits (RRI reg. 4 art. 7): the rules, the semesters, adjustments and sanctions. The Direttivo.
  "associations:credits:manage",
  // Deciding Progetti requests and managing owners: the IT Lead role only.
  "projects:review",
  // Publishing a Direttivo's event before every association answered. No role grants it: only the Master Admin.
  "associations:override",
  // Turning the backend's features on and off. No role grants it: only the Master Admin.
  "switches:manage",
] as const

export type Permission = (typeof PERMISSIONS)[number]

export function hasPermission(permissions: readonly string[], permission: Permission) {
  return permissions.includes(permission)
}

/** The permissions behind the buttons of the bot's moderation cards: whoever holds one of them sees the cards. */
export const MODERATION_PERMISSIONS = [
  "tg:moderate",
  "tg:moderate:global",
  "tg:messages:delete",
  "tg:grants:manage",
] as const satisfies readonly Permission[]

export function canModerateTelegram(permissions: readonly string[]) {
  return MODERATION_PERMISSIONS.some((permission) => hasPermission(permissions, permission))
}

/**
 * The permissions behind the suggestions about groups (labels and exam links, hiding on each platform): whoever holds
 * one of them reviews the ones it covers.
 */
export const SUGGESTION_PERMISSIONS = [
  "groups:labels:write",
  "tg:groups:manage",
  "wa:groups:manage",
] as const satisfies readonly Permission[]

export function canReviewSuggestions(permissions: readonly string[]) {
  return SUGGESTION_PERMISSIONS.some((permission) => hasPermission(permissions, permission))
}

/** The permissions that open the blog: whoever holds one of them sees the posts it covers, which the backend decides. */
export const POSTS_PERMISSIONS = [
  "web:posts:write",
  "web:posts:publish",
  "web:posts:manage",
] as const satisfies readonly Permission[]

export function canOpenPosts(permissions: readonly string[]) {
  return POSTS_PERMISSIONS.some((permission) => hasPermission(permissions, permission))
}

/** Creates posts and writes their drafts: `web:posts:publish` alone reads and publishes, but writes nothing. */
export function canWritePosts(permissions: readonly string[]) {
  return hasPermission(permissions, "web:posts:write") || hasPermission(permissions, "web:posts:manage")
}

/** Publishes everyone's posts, sends them back and takes them offline. */
export function canPublishPosts(permissions: readonly string[]) {
  return hasPermission(permissions, "web:posts:publish") || hasPermission(permissions, "web:posts:manage")
}

/**
 * Whether these permissions open the dashboard: `admin:access` for the full dashboard, or `people:self` alone for the
 * restricted view (My area, plus Capo Admin or a team page when the person's record gives them that role). Without
 * either, a draft assignment or a delega to rectify still opens Regolamenti (`loadAccess` asks the backend).
 */
export function canEnterDashboard(permissions: readonly string[]) {
  return hasPermission(permissions, "admin:access") || hasPermission(permissions, "people:self")
}

/** Permissions no role grants, held only by the Master Admin: agent mode leaves them out unless they are listed. */
const MASTER_ADMIN_ONLY: readonly Permission[] = ["associations:override", "switches:manage"]

/**
 * Agent mode's permissions: every one a role can grant, or the comma-separated `AGENT_PERMISSIONS` (development only)
 * to preview a restricted role, or what only the Master Admin may do by listing it. Unknown names are dropped.
 */
export function agentPermissions(list: string | undefined): Permission[] {
  if (!list) return PERMISSIONS.filter((permission) => !MASTER_ADMIN_ONLY.includes(permission))
  const requested = list.split(",").map((permission) => permission.trim())
  return PERMISSIONS.filter((permission) => requested.includes(permission))
}

export function isAgentModeEnabled(nodeEnv: string, agentMode: boolean) {
  return nodeEnv === "development" && agentMode
}
