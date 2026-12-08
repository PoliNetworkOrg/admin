import { getCookie, setCookie } from "@tanstack/react-start/server"

import { resolveAppOrigin } from "@/server/auth-config"
import { authConfig, isAgentMode } from "@/server/auth.server"
import { serializeCookie } from "@/server/cookies"
import { openInvitationState, RETURN_STATE_MAX_AGE_S, sealInvitationState } from "@/server/oidc-login"

import { inviteSchema } from "./portal.contract"

export const PORTAL_INVITATION_PATH = "/associations/invite"
const agentSecret = crypto.randomUUID()

function settings() {
  if (!isAgentMode()) return authConfig()
  const origin = resolveAppOrigin(process.env, process.env.NODE_ENV)
  return { sessionSecret: agentSecret, secureCookies: origin.startsWith("https:") }
}

function cookieName(invite: string, secure: boolean) {
  return `${secure ? "__Host-" : ""}pn-admin-association-invite-${invite}`
}

/** Exchange a token for a per-invitation handle before any login redirects or loader requests. */
export async function stagePortalInvitation(token: string | null, method: "GET" | "POST") {
  const headers = new Headers({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" })
  const parsed = inviteSchema.safeParse({ token })
  let location = PORTAL_INVITATION_PATH
  if (parsed.success) {
    const invite = crypto.randomUUID()
    const { sessionSecret, secureCookies } = settings()
    const expiresAt = Date.now() + RETURN_STATE_MAX_AGE_S * 1000
    const value = await sealInvitationState({ token: parsed.data.token, expiresAt }, invite, sessionSecret)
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

  if (method === "POST") return Response.json({ location }, { headers })
  headers.set("Location", location)
  return new Response(null, { status: 303, headers })
}

export async function readPortalInvitation(invite: string) {
  const { sessionSecret, secureCookies } = settings()
  const cookie = getCookie(cookieName(invite, secureCookies))
  const state = await openInvitationState(cookie, invite, sessionSecret, Date.now())
  return state?.token ?? null
}

export function clearPortalInvitation(invite: string) {
  const { secureCookies } = settings()
  setCookie(cookieName(invite, secureCookies), "", {
    path: "/",
    maxAge: 0,
    secure: secureCookies,
    httpOnly: true,
    sameSite: "lax",
  })
}
