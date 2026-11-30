import { z } from "zod"

import { createUntypedBackendClient } from "@/server/backend.server"

/** The backend's `me.roles`: the caller's effective PoliNetwork Auth roles. */
const myRolesSchema = z.object({
  roles: z.array(z.object({ key: z.string(), name: z.string() })),
  stale: z.boolean(),
})

type RolesContext = { agentMode: boolean; session: { accessToken: string | null } }

/**
 * The signed-in person's PoliNetwork Auth role keys, or `null` when the backend can't say (an older backend without
 * `me.roles`, or a stale snapshot): the page then offers only what their People record shows. Agent mode without a
 * backend token reads `AGENT_ROLES`.
 */
export async function mySignatureRoles(context: RolesContext): Promise<string[] | null> {
  if (context.agentMode && !context.session.accessToken) {
    const { env } = await import("@/env")
    return env.AGENT_ROLES === "none"
      ? []
      : env.AGENT_ROLES.split(",")
          .map((role) => role.trim())
          .filter(Boolean)
  }
  try {
    const result = myRolesSchema.parse(
      await createUntypedBackendClient(context.session.accessToken).query("me.roles", undefined)
    )
    return result.stale ? null : result.roles.map((role) => role.key)
  } catch (error) {
    console.error(error)
    return null
  }
}
