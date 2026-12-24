import type { StatusTone } from "@/components/primitives"

import { contactHistoryText } from "./portal-association-contacts.ts"
import { HANDOVER_HISTORY, handoverHistoryText } from "./portal-handover.ts"
import type { EventStatus } from "./portal.contract.ts"

/** A calendar event's status, as the portal and the search name it. */
export const eventStatusLabel = {
  draft: "Bozza",
  submitted: "In revisione",
  changes_requested: "Modifiche richieste",
  approved: "Approvato",
  rejected: "Respinto",
  cancelled: "Annullato",
} satisfies Record<EventStatus, string>
export const eventStatusTone = {
  draft: "neutral",
  submitted: "brand",
  changes_requested: "warning",
  approved: "success",
  rejected: "danger",
  cancelled: "neutral",
} satisfies Record<EventStatus, StatusTone>

/**
 * The backend records history events with fixed English labels (`service.ts` in the backend's associations module).
 * The portal is in Italian, so known labels are translated here; an unknown one is shown as is rather than hidden.
 */
const eventLabels = new Map([
  ["Association registered by PoliNetwork", "Associazione registrata da PoliNetwork"],
  ["Registration submitted", "Richiesta di registrazione inviata"],
  ["Public profile closed with the registration", "Scheda pubblica chiusa con la registrazione"],
  ["Registration draft saved", "Bozza di registrazione salvata"],
  ["Registration redirected", "Registrazione trasferita a un’associazione già nel registro"],
  [
    "Access request received from an existing application",
    "Richiesta di accesso ricevuta da una registrazione trasferita",
  ],
  ["Draft saved", "Bozza salvata"],
  ["Requested information supplied", "Integrazioni inviate"],
  ["Request submitted", "Richiesta inviata"],
  ["Request withdrawn", "Richiesta ritirata"],
  ["Request approved", "Richiesta approvata"],
  ["Request changes", "Integrazioni richieste"],
  ["Request rejected", "Richiesta respinta"],
  ["Access requested", "Accesso richiesto"],
  ["Access confirmed by responsible", "Accesso confermato da un responsabile"],
  ["Access confirmation declined", "Un responsabile non ha confermato l’accesso"],
  ["Representative change requested", "Modifica dei referenti richiesta"],
  ["Invitation accepted; awaiting PoliNetwork", "Invito accettato, in attesa di PoliNetwork"],
  ["Invitation accepted; access activated", "Invito accettato e accesso attivato"],
  ["Representative left", "Il referente ha lasciato l’associazione"],
  ["Representative revoked", "Referente revocato"],
  ["Association active", "Associazione riattivata"],
  ["Association suspended", "Associazione sospesa"],
  ["Association archived", "Associazione archiviata"],
  ["Profile unpublished", "Scheda rimossa dal sito"],
  ["Internal note updated", "Nota interna aggiornata"],
  ["Profile published by PoliNetwork", "Scheda pubblicata da PoliNetwork"],
  ["Representative role changed", "Ruolo del referente cambiato da PoliNetwork"],
  ["Representative added by PoliNetwork", "Referente aggiunto da PoliNetwork"],
  ["Association merged into another", "Associazione unita a un’altra"],
  ["Association merged into this one", "Un’altra associazione è stata unita a questa"],
  ["Association deleted", "Associazione eliminata"],
  ["Association restored", "Associazione ripristinata"],
  // Contacts and collaborations (backend#277): the history names contacts by label and visibility only.
  ["contacts.saved", "Contatti aggiornati"],
  ["Open to collaborations", "Associazione aperta a collaborazioni"],
  ["Closed to collaborations", "Collaborazioni chiuse"],
  // The guided handover (backend#281).
  ...HANDOVER_HISTORY,
  ["Collaboration contact changed", "Contatto per le collaborazioni cambiato"],
])

export function eventLabel(action: string) {
  return eventLabels.get(action) ?? action
}

/** An event's detail as the history shows it: a contacts change or a handover step in Italian, any other as recorded. */
export function eventDetail(action: string, detail: string) {
  if (action === "contacts.saved") return contactHistoryText(detail)
  return HANDOVER_HISTORY.has(action) ? handoverHistoryText(action, detail) : detail
}
