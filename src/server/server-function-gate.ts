import { signInRedirect } from "../lib/sign-in.ts"
import type { RequestSession } from "./auth.server.ts"
import { withinRequestSize } from "./request-size.ts"

/** The most a server function call may send, and the text the caller reads when it sends more. */
export type BodyLimit = {
  bytes: number
  message: string
  /** For a large body: whether the account may make this call at all, asked before reading it. */
  allowed?: (session: RequestSession) => Promise<boolean>
}

const FORBIDDEN = "You don't have permission to do this."

/**
 * Every POST server function, before the framework reads its body: the framework parses the whole body before the
 * function's own middleware can send an anonymous caller to sign-in, so the session is checked here first, then the
 * account's permission where the limit asks for it, then the size of the bytes the framework will read. Every POST
 * server function needs a session (`authenticatedMiddleware`).
 * Returns the response that ends the request, or `undefined` to let the framework go on.
 */
export async function gateServerFunctionPost(
  request: Request,
  readSession: () => Promise<RequestSession | null>,
  limit: BodyLimit
): Promise<Response | undefined> {
  let session: RequestSession | null
  try {
    session = await readSession()
  } catch (error) {
    // Redis or the IdP is down: the router would answer 500, and the caller should retry, not sign in again.
    console.error(error)
    return new Response("The sign-in service is temporarily unavailable. Try again shortly.", {
      status: 503,
      headers: { "cache-control": "private, no-store", vary: "Cookie" },
    })
  }
  if (!session) return signInRedirect()
  if (limit.allowed && !(await limit.allowed(session))) return new Response(FORBIDDEN, { status: 403 })
  // A text body: the client needs a content type to read the message.
  if (!(await withinRequestSize(request, limit.bytes))) return new Response(limit.message, { status: 413 })
  return undefined
}
