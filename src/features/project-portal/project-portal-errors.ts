import { z } from "zod"

import { MAX_PROJECT_OWNERS, type ProjectPortalReason, projectPortalReasonSchema } from "./project-portal.contract.ts"

/** What the portal says for each reason the backend gives (`error.data.reason`), in Italian. */
export const PROJECT_PORTAL_ERRORS = {
  ALREADY_OWNER: "Questo account gestisce già il progetto.",
  CLAIM_OPEN: "C’è già una richiesta per gestire questo progetto in attesa dell’IT Lead.",
  OWNER_LIMIT: `Un progetto può avere al massimo ${MAX_PROJECT_OWNERS} owner. Rimuovine prima uno.`,
  REQUEST_DECIDED: "La richiesta è già stata decisa, ritirata o chiusa. Ricarica la pagina.",
  STALE_REVISION: "La richiesta è cambiata nel frattempo. Ricarica la pagina e riprova.",
  NOT_OWNER: "Questo account non gestisce il progetto.",
  PROJECT_NOT_FOUND: "Progetto non trovato.",
  REQUEST_NOT_FOUND: "Richiesta non trovata.",
  UNLISTED_CONTACT: "Il recapito scelto non è più tra quelli di PoliNetwork. Ricarica la pagina e scegline un altro.",
  ACCOUNT_NOT_FOUND: "Nessun account PoliNetwork usa questo indirizzo.",
} satisfies Record<ProjectPortalReason, string>

const reasoned = z.object({ data: z.object({ reason: projectPortalReasonSchema }) })
const caused = z.object({ cause: z.unknown() })

/**
 * Why a Progetti portal call failed (`error.data.reason`), from a tRPC client error (or an error it caused) or the
 * agent-mode fake; null for an error that doesn't say, or a reason this dashboard doesn't know yet.
 */
export function projectPortalReasonOf<Cause>(error: Cause, depth = 0): ProjectPortalReason | null {
  const parsed = reasoned.safeParse(error)
  if (parsed.success) return parsed.data.data.reason
  const wrapped = caused.safeParse(error)
  return wrapped.success && depth < 4 ? projectPortalReasonOf(wrapped.data.cause, depth + 1) : null
}

/**
 * The Italian message for a failed call: the reason's own copy, else `fallback`. Never the backend's English message,
 * which may name internals.
 */
export function projectPortalError<Cause>(error: Cause, fallback: string) {
  const reason = projectPortalReasonOf(error)
  return reason ? PROJECT_PORTAL_ERRORS[reason] : fallback
}
