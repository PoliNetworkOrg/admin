/** What `/login?error=` says (`LoginError` in `src/server/oidc-login.ts`; older codes from links still around). */
export const LOGIN_ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  ["cancelled", "You cancelled signing in. Try again when you're ready."],
  ["expired", "Your sign-in expired before it finished. Sign in again."],
  ["missing-state", "Your sign-in expired before it finished. Sign in again."],
  ["state-mismatch", "Your sign-in expired before it finished. Sign in again."],
  ["exchange-failed", "Couldn't reach PoliNetwork Auth to finish signing in. Try again in a moment."],
  ["denied", "PoliNetwork Auth couldn't sign you in. Try again, or tell IT if it keeps happening."],
])

/** The notice for `/login?error=`: its own copy, or a general one for a code this page doesn't know. */
export function loginNotice(error: string | undefined) {
  if (!error) return null
  return LOGIN_ERROR_MESSAGES.get(error) ?? "The sign-in failed. Try again."
}
