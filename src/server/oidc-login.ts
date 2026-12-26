import { z } from "zod"

import type { SessionTokens, SessionUser } from "./session.ts"

/**
 * The authorization-code round trip (RFC v3 §11.1). `state`, `nonce` and the PKCE verifier travel in a short-lived,
 * encrypted cookie scoped to the callback path, so nothing is stored on the server before sign-in.
 */

export const LOGIN_STATE_MAX_AGE_S = 10 * 60
/** The page a sign-in returns to outlives one attempt, so a failed or expired one can start again towards it. */
export const RETURN_STATE_MAX_AGE_S = 60 * 60
export const DEFAULT_RETURN_TO = "/dashboard"

export type LoginState = {
  state: string
  nonce: string
  codeVerifier: string
  returnTo: string
  /** Epoch milliseconds. */
  expiresAt: number
}

/** Where a sign-in goes back to, kept for {@link RETURN_STATE_MAX_AGE_S} across attempts. */
export type ReturnState = {
  returnTo: string
  /** Whether a sign-in towards it was already restarted on its own: it happens once, to avoid loops. */
  restarted: boolean
  /** Epoch milliseconds. */
  expiresAt: number
}

const IV_BYTES = 12
const encoder = new TextEncoder()
const LOGIN_STATE_INFO = "pn-admin/login-state/v1"
const RETURN_STATE_INFO = "pn-admin/return-state/v1"

/** One key per cookie (HKDF `info`), so a value sealed for one can't be passed off as the other. */
async function cookieKey(secret: string, info: string) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"])
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode(info) },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  )
}

/** AES-256-GCM, so the cookie can be neither read nor altered by the browser. */
async function seal<T extends { expiresAt: number }>(value: T, secret: string, info: string) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES))
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await cookieKey(secret, info),
    encoder.encode(JSON.stringify(value))
  )
  return Buffer.concat([iv, new Uint8Array(sealed)]).toString("base64url")
}

/** The sealed value, or null when it is missing, altered, expired or sealed with another secret. */
async function open<T extends { expiresAt: number }>(
  value: string | undefined,
  secret: string,
  info: string,
  schema: z.ZodType<T>,
  now: number
) {
  if (!value) return null
  try {
    const bytes = Buffer.from(value, "base64url")
    if (bytes.length <= IV_BYTES) return null
    const opened = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bytes.subarray(0, IV_BYTES) },
      await cookieKey(secret, info),
      bytes.subarray(IV_BYTES)
    )
    const parsed = schema.safeParse(JSON.parse(new TextDecoder().decode(opened)))
    if (!parsed.success || parsed.data.expiresAt <= now) return null
    return parsed.data
  } catch (error) {
    // A failed decryption is an expected outcome (stale cookie, rotated secret); it is still logged.
    console.error(error)
    return null
  }
}

export function sealLoginState(loginState: LoginState, secret: string) {
  return seal(loginState, secret, LOGIN_STATE_INFO)
}

const loginStateSchema = z.object({
  state: z.string().min(1),
  nonce: z.string().min(1),
  codeVerifier: z.string().min(1),
  returnTo: z.string(),
  expiresAt: z.number(),
})

/** The sealed state, or null when it is missing, altered, expired or sealed with another secret. */
export function openLoginState(value: string | undefined, secret: string, now: number) {
  return open(value, secret, LOGIN_STATE_INFO, loginStateSchema, now)
}

const returnStateSchema = z.object({ returnTo: z.string(), restarted: z.boolean(), expiresAt: z.number() })

export function sealReturnState(returnState: ReturnState, secret: string) {
  return seal(returnState, secret, RETURN_STATE_INFO)
}

export function openReturnState(value: string | undefined, secret: string, now: number) {
  return open(value, secret, RETURN_STATE_INFO, returnStateSchema, now)
}

const invitationStateSchema = z.object({ token: z.string().min(32).max(128), expiresAt: z.number() })
type InvitationState = z.infer<typeof invitationStateSchema>
/** Whose invitation a cookie holds: each is sealed for its own purpose, so neither landing page opens the other's. */
export type InvitationPurpose = "association-invite" | "project-invite"

export function sealInvitationState(
  state: InvitationState,
  invite: string,
  secret: string,
  purpose: InvitationPurpose = "association-invite"
) {
  return seal(state, secret, `pn-admin/${purpose}/v1/${invite}`)
}

export function openInvitationState(
  value: string | undefined,
  invite: string,
  secret: string,
  now: number,
  purpose: InvitationPurpose = "association-invite"
) {
  return open(value, secret, `pn-admin/${purpose}/v1/${invite}`, invitationStateSchema, now)
}

/**
 * The page kept for a new sign-in towards `returnTo`. The automatic restart (`automatic`) keeps the `restarted` mark
 * the callback set, so it happens only once; a sign-in the person starts (Try again) is a fresh attempt.
 */
export function keptReturnState(
  returnTo: string,
  previous: ReturnState | null,
  now: number,
  automatic: boolean
): ReturnState {
  return {
    returnTo,
    restarted: automatic && previous?.returnTo === returnTo && previous.restarted,
    expiresAt: now + RETURN_STATE_MAX_AGE_S * 1000,
  }
}

/** Only same-origin paths, so `returnTo` can't send a freshly signed-in user to another site. */
export function safeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return DEFAULT_RETURN_TO
  try {
    const base = new URL("https://admin.invalid")
    const url = new URL(value, base)
    if (url.origin !== base.origin) return DEFAULT_RETURN_TO
    return `${url.pathname}${url.search}${url.hash}`
  } catch (error) {
    console.error(error)
    return DEFAULT_RETURN_TO
  }
}

/**
 * Why a sign-in didn't complete. From PoliNetwork Auth's `error` (docs/service-integration-guide.md): `cancelled` is
 * `access_denied` (the person cancelled, or Auth refused the account and said why), `login-required` is
 * `login_required` (Auth's sign-in page expired), `denied` anything else.
 */
export type LoginFailure =
  | "missing-state"
  | "state-mismatch"
  | "cancelled"
  | "login-required"
  | "denied"
  | "exchange-failed"

export type ExchangedLogin = { tokens: SessionTokens; user: SessionUser; sid: string | null }

export type LoginResult =
  | { status: "signed-in"; login: ExchangedLogin; returnTo: string }
  | { status: "failed"; reason: LoginFailure }

type CompleteLoginOptions = {
  callbackUrl: URL
  loginState: LoginState | null
  /**
   * Exchanges the code with `resource` and validates the ID token (`iss`, `aud`, `exp`, `nonce`); rejects when any
   * check fails. It is only called once `state` matches the cookie.
   */
  exchange: (callbackUrl: URL, checks: Pick<LoginState, "state" | "nonce" | "codeVerifier">) => Promise<ExchangedLogin>
}

export async function completeLogin({ callbackUrl, loginState, exchange }: CompleteLoginOptions): Promise<LoginResult> {
  // Auth's error responses carry `state` too, checked like a success: while a sign-in is in progress, an answer that
  // isn't for it (another tab, or a forged link) is a mismatch whatever it says. Once the sign-in state has expired,
  // Auth's error is all there is: a cancel must still read as a cancel, not restart on its own.
  const error = callbackUrl.searchParams.get("error")
  if (loginState && callbackUrl.searchParams.get("state") !== loginState.state)
    return { status: "failed", reason: "state-mismatch" }
  if (error === "access_denied") return { status: "failed", reason: "cancelled" }
  if (error === "login_required") return { status: "failed", reason: "login-required" }
  if (error !== null) return { status: "failed", reason: "denied" }
  if (!loginState) return { status: "failed", reason: "missing-state" }
  try {
    const login = await exchange(callbackUrl, {
      state: loginState.state,
      nonce: loginState.nonce,
      codeVerifier: loginState.codeVerifier,
    })
    return { status: "signed-in", login, returnTo: safeReturnTo(loginState.returnTo) }
  } catch (error) {
    console.error(error)
    return { status: "failed", reason: "exchange-failed" }
  }
}

/** What `/login?error=` says: the kinds of failure a person can tell apart, and act on. */
export type LoginError = "cancelled" | "expired" | "denied" | "exchange-failed"

/** Failures that a new sign-in fixes: an expired or interrupted one. */
const RETRYABLE: ReadonlySet<LoginFailure> = new Set(["missing-state", "state-mismatch", "login-required"])

/**
 * After a failed sign-in: start again, once and by itself, towards the kept page when a retry fixes it; otherwise
 * `/login` explains, with the kept page for its Try again.
 */
export function afterFailedLogin(
  reason: LoginFailure,
  kept: ReturnState | null
): { action: "restart"; url: string; kept: ReturnState } | { action: "explain"; url: string } {
  if (RETRYABLE.has(reason)) {
    if (kept && !kept.restarted)
      return { action: "restart", url: restartLoginUrl(kept.returnTo), kept: { ...kept, restarted: true } }
    return { action: "explain", url: loginErrorUrl("expired", kept?.returnTo ?? null) }
  }
  const error = reason === "cancelled" || reason === "exchange-failed" ? reason : "denied"
  return { action: "explain", url: loginErrorUrl(error, kept?.returnTo ?? null) }
}

/** `/login?error=…&returnTo=…`, or `/auth/login?returnTo=…` for a restart. */
export function loginErrorUrl(error: LoginError, returnTo: string | null) {
  const query = new URLSearchParams({ error })
  if (returnTo) query.set("returnTo", safeReturnTo(returnTo))
  return `/login?${query}`
}
/** The automatic restart: `restart=1` tells `/auth/login` to keep the restart mark. */
export function restartLoginUrl(returnTo: string) {
  return `/auth/login?${new URLSearchParams({ returnTo: safeReturnTo(returnTo), restart: "1" })}`
}
