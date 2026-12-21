import { z } from "zod"

import {
  MAX_DAILY_PROJECT_INVITES,
  MAX_OPEN_CREATIONS,
  MAX_PROJECT_OWNERS,
  type ProjectPortalReason,
  projectPortalReasonSchema,
} from "./project-portal.contract.ts"

/** What the portal says for each reason the backend gives (`error.data.reason`), in Italian. */
export const PROJECT_PORTAL_ERRORS = {
  ALREADY_OWNER: "Questo account gestisce già il progetto.",
  CLAIM_OPEN: "C’è già una richiesta per gestire questo progetto in attesa dell’IT Lead.",
  OWNER_LIMIT: `Un progetto può avere al massimo ${MAX_PROJECT_OWNERS} owner, contando gli inviti in attesa. Rimuovine uno o revoca un invito.`,
  REQUEST_DECIDED: "La richiesta è già stata decisa, ritirata o chiusa. Ricarica la pagina.",
  STALE_REVISION: "La richiesta è cambiata nel frattempo. Ricarica la pagina e riprova.",
  NOT_OWNER: "Questo account non gestisce il progetto.",
  PROJECT_NOT_FOUND: "Progetto non trovato.",
  REQUEST_NOT_FOUND: "Richiesta non trovata.",
  UNLISTED_CONTACT: "Il recapito scelto non è più tra quelli di PoliNetwork. Ricarica la pagina e scegline un altro.",
  ACCOUNT_NOT_FOUND: "Nessun account PoliNetwork usa questo indirizzo.",
  DUPLICATE_SLUG: "Un altro progetto usa già questo indirizzo. Scegline un altro.",
  INVALID_LOGO_TYPE: "Il logo deve essere un’immagine PNG o JPEG valida, fino a 4 megapixel.",
  LOGO_TOO_LARGE: "Il logo non può superare 1 MiB.",
  LOGO_NOT_UPLOADED: "Carica il logo dal portale: non si può indicare un’immagine esterna.",
  REQUEST_SUBMITTED: "La proposta è in attesa dell’IT Lead: ritirala prima di modificarla.",
  VERIFICATION_REQUIRED: "Scegli come l’IT Lead può verificare che il progetto è tuo.",
  MESSAGE_REQUIRED: "Scrivi un messaggio per l’IT Lead.",
  NO_CHANGES: "La proposta non cambia nulla di quello che mostra il sito.",
  OPEN_REQUEST_LIMIT: `Puoi avere al massimo ${MAX_OPEN_CREATIONS} nuovi progetti aperti, tra bozze e proposte in attesa.`,
  INVITE_NOT_FOUND: "L’invito è scaduto, è stato revocato o è già stato usato.",
  INVITE_OPEN: "Questo indirizzo ha già un invito in attesa per il progetto.",
  INVITE_LIMIT: `Troppi inviti: un indirizzo si invita al massimo una volta al giorno, e ogni account ne invia al massimo ${MAX_DAILY_PROJECT_INVITES} al giorno. Riprova domani.`,
} satisfies Record<ProjectPortalReason, string>

const reasoned = z.object({ data: z.object({ reason: projectPortalReasonSchema }) })
const tooMany = z.object({ data: z.object({ code: z.literal("TOO_MANY_REQUESTS") }) })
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

/** Whether the backend refused a logo upload because the account uploaded too many lately (no reason of its own). */
export function tooManyUploads<Cause>(error: Cause, depth = 0): boolean {
  if (tooMany.safeParse(error).success) return true
  const wrapped = caused.safeParse(error)
  return wrapped.success && depth < 4 && tooManyUploads(wrapped.data.cause, depth + 1)
}

/** Whether a failed call's message is the one for a request changed meanwhile: the page then offers to reload. */
export function isStaleError<Cause>(error: Cause) {
  return error instanceof Error && error.message === PROJECT_PORTAL_ERRORS.STALE_REVISION
}

const coded = z.object({ data: z.object({ code: z.string() }) })

/**
 * What the server may log of a failed call about an invitation. Never the error itself: the invitation is read with a
 * GET whose address carries the token, and a tRPC client error keeps the whole response, address included (`meta`), so
 * logging it would write a link that still works.
 */
export function loggableInvitationError<Cause>(error: Cause, token: string) {
  const message = error instanceof Error ? error.message : "Unknown error"
  return {
    message: message.replaceAll(token, "[token]").replaceAll(encodeURIComponent(token), "[token]"),
    code: coded.safeParse(error).data?.data.code ?? null,
    reason: projectPortalReasonOf(error),
  }
}
