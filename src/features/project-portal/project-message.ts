import type { MyProjectRequest, ProjectRequestKind } from "./project-portal.contract.ts"

/**
 * What a requester writes to PoliNetwork's Recapiti about a project (a claim, or a new project), with the account they
 * asked with: the message may come from a number or an address that is nowhere on the request, and two accounts may wait
 * on the same project.
 */
export function claimMessage(projectTitle: string, accountEmail: string, kind: ProjectRequestKind = "claim") {
  const account = accountEmail ? ` con l’account ${accountEmail}` : ""
  return kind === "creation"
    ? {
        subject: `Proposta del nuovo progetto ${projectTitle}`,
        text: `Ciao PoliNetwork, ho proposto il nuovo progetto ${projectTitle} nel portale Progetti${account}.`,
      }
    : {
        subject: `Richiesta di gestione di ${projectTitle}`,
        text: `Ciao PoliNetwork, ho chiesto di gestire il progetto ${projectTitle} nel portale Progetti${account}.`,
      }
}

/** The backend deletes how a requester could be verified once it is no longer needed: it is personal data. */
export const VERIFICATION_DELETED =
  "Eliminata: i dati per la verifica si cancellano subito se la richiesta è ritirata o chiusa, e 30 giorni dopo l’approvazione o il rifiuto."

/** Whether a request had a verification, now deleted. A change of a project never has one. */
export const verificationDeleted = (request: Pick<MyProjectRequest, "kind" | "status" | "verification">) =>
  request.kind !== "change" && !request.verification && request.status !== "draft" && request.status !== "submitted"
