import { createServerFn } from "@tanstack/react-start"

import type { IdpLinks } from "@/lib/idp-links"
import { authenticatedMiddleware, dashboardAccessMiddleware, sessionMiddleware } from "@/server/auth.middleware"

/** Whether a session exists. Never returns the session itself: it holds the tokens. */
export const getSessionState = createServerFn()
  .middleware([sessionMiddleware])
  .handler(({ context }) => ({ signedIn: context.session !== null, agentMode: context.agentMode }))

export const getDashboardAccess = createServerFn()
  .middleware([dashboardAccessMiddleware])
  .handler(({ context }) => context.dashboardAccess)

/**
 * The IdP's account page (passkeys and sessions live there, RFC v3 §11.4) and its `/link`, which links a login method
 * and comes back. Agent mode uses `IDP_URL` when set; without a registered client there, Auth names no application
 * and keeps the person on its page.
 */
export const getIdpLinks = createServerFn().handler(async (): Promise<IdpLinks> => {
  const [{ authConfig, isAgentMode }, { resolveAppOrigin }] = await Promise.all([
    import("@/server/auth.server"),
    import("@/server/auth-config"),
  ])
  if (isAgentMode()) {
    const idp = process.env.IDP_URL ?? "https://auth.polinetwork.org"
    return {
      accountUrl: new URL("/", idp).href,
      linkUrl: new URL("/link", idp).href,
      clientId: process.env.OIDC_CLIENT_ID ?? "admin-dashboard",
      appOrigin: resolveAppOrigin(process.env, process.env.NODE_ENV),
    }
  }
  const { accountUrl, linkUrl, clientId, appOrigin } = authConfig()
  return { accountUrl, linkUrl, clientId, appOrigin }
})

/**
 * After a login method was linked in PoliNetwork Auth: the next request reads `me.access` again instead of the
 * session's cached copy, so the new Telegram ID or socio record shows at once. Any signed-in session, for itself only.
 */
export const refreshMyAccess = createServerFn({ method: "POST" })
  .middleware([authenticatedMiddleware])
  .handler(async ({ context }) => {
    const { forgetAccess } = await import("@/server/auth.server")
    forgetAccess(context.session)
  })
