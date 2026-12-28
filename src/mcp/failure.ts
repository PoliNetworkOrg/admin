import { isNotFound, isRedirect } from "@tanstack/react-router"
import { TRPCClientError } from "@trpc/client"
import { z } from "zod"

import { originalError } from "../lib/translated-error.ts"
import type { OperationKind } from "./operation.ts"

const trpcCodeSchema = z.object({ code: z.string() })
/** A refusal the backend explains (`error.data.reason`), such as managing a project no longer: no permission is missing, unless the reason says so (People's). */
const reasonedSchema = z.object({ reason: z.string().refine((reason) => reason !== "missing_permission") })

const DENIED =
  "This account may not run this operation. If the user has just been given the permission, call refresh_permissions and try again."

/**
 * What the agent reads when an operation of this kind fails: something it can act on, without stack traces or backend
 * internals. A server function that translated the backend's error keeps its message; the kind of failure is the
 * original's.
 */
// oxlint-disable-next-line anti-slop/no-unknown-parameters
export function failureMessage(kind: OperationKind, error: unknown) {
  if (isRedirect(error)) return DENIED
  if (isNotFound(error)) return "NOT_FOUND: no such record."
  const original = originalError(error)
  const code = original instanceof TRPCClientError ? (trpcCodeSchema.safeParse(original.data).data?.code ?? null) : null
  const message = error instanceof Error ? error.message : "The operation failed."
  const reasoned = original instanceof TRPCClientError && reasonedSchema.safeParse(original.data).success
  if (code === "UNAUTHORIZED" || (code === "FORBIDDEN" && !reasoned)) return `${DENIED} (${message})`
  if (code) return `${code}: ${message}`
  if (message === "UNAUTHORIZED") return DENIED
  // The connection to the backend failed or timed out without an answer: a write may have gone through. Validation
  // and the backend's own refusals end here too, but those changed nothing.
  const lostConnection =
    (original instanceof TRPCClientError && code === null) ||
    (original instanceof Error && ["TypeError", "AbortError", "TimeoutError"].includes(original.name))
  const uncertain =
    kind !== "read" && lostConnection
      ? " The change may have been applied anyway: read the record before trying again."
      : ""
  return `${message}${uncertain}`
}
