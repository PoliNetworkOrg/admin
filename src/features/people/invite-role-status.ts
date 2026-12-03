import type { AssignmentStatus, MyStatus } from "./people.contract"

export const inviteRoleLabel: Record<AssignmentStatus, string> = {
  pending: "Da applicare",
  sent: "In attesa di PoliNetwork Auth",
  applied: "Attivo",
  needs_approval: "In attesa di approvazione da parte di HR",
  refused: "Rifiutato da PoliNetwork Auth",
}

export function inviteAccessMessage(assignments: MyStatus["assignments"], canOpenDashboard: boolean) {
  if (assignments.some(({ status }) => status === "needs_approval"))
    return "Uno o più ruoli sono in attesa di approvazione da parte di HR."
  if (assignments.some(({ status }) => status === "refused"))
    return "PoliNetwork Auth ha rifiutato uno o più ruoli. Contatta HR per sbloccare l’accesso."
  if (assignments.some(({ status }) => status === "sent" || status === "pending"))
    return "PoliNetwork Auth sta applicando i tuoi ruoli."
  if (canOpenDashboard) return "Puoi aprire la tua area personale."
  if (assignments.length) return "I ruoli sono attivi. La dashboard sta aggiornando i tuoi permessi."
  return "Alla tua scheda non sono ancora assegnati ruoli. Contatta HR se ti aspetti di averne uno."
}

export function shouldPollInvite(assignments: MyStatus["assignments"], canOpenDashboard: boolean) {
  return (
    !canOpenDashboard &&
    assignments.some(({ status }) => status === "pending" || status === "sent" || status === "applied")
  )
}
