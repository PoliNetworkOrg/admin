import type { z } from "zod"

import type { dashboardSchema, Request } from "./portal.contract"

type Dashboard = z.infer<typeof dashboardSchema>

/** Waiting for a responsible who can still answer: once none can, the backend leaves it to PoliNetwork. */
export const awaitsResponsible = (request: Pick<Request, "status" | "awaitingResponsible">) =>
  request.status === "submitted" && !!request.awaitingResponsible

/**
 * The requests PoliNetwork can decide now. One that waits for an invited account or a responsible isn't here, nor a
 * profile sent with a registration: it can be approved only once the association is registered. Nor one of an archived
 * association, which nobody can decide until it is reactivated: the backend's counters leave it out too.
 */
export function readyRequests({ associations, requests }: Pick<Dashboard, "associations" | "requests">) {
  const unregistered = new Set(associations.filter((a) => !a.registered).map((a) => a.id))
  const archived = new Set(associations.filter((a) => a.status === "archived").map((a) => a.id))
  return requests.filter(
    (r) =>
      r.status === "submitted" &&
      (r.kind !== "membership" || r.accepted) &&
      !awaitsResponsible(r) &&
      (r.kind !== "content" || !unregistered.has(r.associationId)) &&
      !archived.has(r.associationId)
  )
}
