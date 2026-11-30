import { createServerFn } from "@tanstack/react-start"

import { peopleSelfMiddleware } from "@/server/auth.middleware"

import { mySignatureRoles } from "./signature.api.server"

/**
 * Account › Email signature: who the signed-in person is and which PoliNetwork roles they hold. Name and email come
 * from their account (the People record's name when there is one), Direttivo and the board's offices from PoliNetwork
 * Auth (`me.roles`), Admin, Capo Admin and teams from their People record.
 */
export const getMySignature = createServerFn({ method: "GET" })
  .middleware([peopleSelfMiddleware])
  .handler(async ({ context }) => {
    const [{ peopleApi }, { env }] = await Promise.all([import("@/features/people/people.api.server"), import("@/env")])
    const [area, roles] = await Promise.all([(await peopleApi(context)).getMyArea(), mySignatureRoles(context)])
    const person = area.state === "linked" ? area.person : null
    return {
      name: person ? `${person.firstName} ${person.lastName}`.trim() : context.user.name,
      email: context.user.email,
      assignments: (person?.assignments ?? [])
        .filter((assignment) => assignment.endedOn === null)
        .map(({ kind, team, teamRole, capoScope }) => ({ kind, team, teamRole, capoScope })),
      roles,
      logoUrl: env.SIGNATURE_LOGO_URL,
    }
  })
