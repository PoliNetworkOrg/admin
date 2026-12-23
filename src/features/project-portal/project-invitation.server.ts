import { getCookie, setCookie } from "@tanstack/react-start/server"

import { resolveAppOrigin } from "@/server/auth-config"
import { authConfig, isAgentMode } from "@/server/auth.server"
import { serializeCookie } from "@/server/cookies"
import { openInvitationState, RETURN_STATE_MAX_AGE_S, sealInvitationState } from "@/server/oidc-login"

import { invitationRefSchema } from "./project-portal.validation"

/**
 * The landing page of an invitation to manage a project, outside the dashboard: the backend's email links to
 * `${dashboard}/projects/invite?token=…`. As for associations (`portal-invitation.server.ts`), the token never reaches a
 * loader or the sign-in's return address: `src/start.ts` exchanges it for a per-invitation handle and a sealed one-hour
 * cookie first.
 */
export const PROJECT_INVITATION_PATH = "/projects/invite"
const agentSecret = crypto.randomUUID()

function settings() {
  if (!isAgentMode()) return authConfig()
  const origin = resolveAppOrigin(process.env, process.env.NODE_ENV)
  return { sessionSecret: agentSecret, secureCookies: origin.startsWith("https:") }
}

function cookieName(invite: string, secure: boolean) {
  return `${secure ? "__Host-" : ""}pn-admin-project-invite-${invite}`
}

/** Exchanges a token for a per-invitation handle before any login redirects or loader requests. */
export async function stageProjectInvitation(token: string | null) {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" })
  const parsed = invitationRefSchema.safeParse({ token })
  let location = PROJECT_INVITATION_PATH
  if (parsed.success) {
    const invite = crypto.randomUUID()
    const { sessionSecret, secureCookies } = settings()
    const expiresAt = Date.now() + RETURN_STATE_MAX_AGE_S * 1000
    const value = await sealInvitationState(
      { token: parsed.data.token, expiresAt },
      invite,
      sessionSecret,
      "project-invite"
    )
    headers.set(
      "Set-Cookie",
      serializeCookie(cookieName(invite, secureCookies), value, {
        path: "/",
        maxAgeSeconds: RETURN_STATE_MAX_AGE_S,
        secure: secureCookies,
      })
    )
    location += `?invite=${invite}`
  }
  headers.set("Location", location)
  return new Response(null, { status: 303, headers })
}

/** The token the handle stands for in this browser; null once the cookie expired, was cleared or never existed. */
export async function readProjectInvitation(invite: string) {
  const { sessionSecret, secureCookies } = settings()
  const cookie = getCookie(cookieName(invite, secureCookies))
  const state = await openInvitationState(cookie, invite, sessionSecret, Date.now(), "project-invite")
  return state?.token ?? null
}

export function clearProjectInvitation(invite: string) {
  const { secureCookies } = settings()
  setCookie(cookieName(invite, secureCookies), "", {
    path: "/",
    maxAge: 0,
    secure: secureCookies,
    httpOnly: true,
    sameSite: "lax",
  })
}
