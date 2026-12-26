import type { z } from "zod"

import { createBackendClient } from "@/server/backend.server"

import type { setSwitchInput, switchNameInput } from "./switches.validation"
import type { Deletion, Switch } from "./types"

/** The backend's `switches.*` procedures, one method each. */
export type SwitchesApi = {
  list: () => Promise<Switch[]>
  /** Null when turning the switch on deletes nothing. */
  preview: (input: z.output<typeof switchNameInput>) => Promise<Deletion | null>
  set: (input: z.output<typeof setSwitchInput>) => Promise<Switch>
}

function backendSwitchesApi(accessToken: string | null): SwitchesApi {
  const { list, preview, set } = createBackendClient(accessToken).switches
  return {
    list: () => list.query(),
    preview: (input) => preview.query(input),
    set: (input) => set.mutate(input),
  }
}

type SwitchesContext = {
  agentMode: boolean
  session: { accessToken: string | null; user: { sub: string; name?: string | null } }
}

/**
 * The switches API for this request: in-memory samples in agent mode without a token, the backend otherwise (agent
 * mode with `AGENT_BACKEND_TOKEN` included).
 */
export async function switchesApi(context: SwitchesContext): Promise<SwitchesApi> {
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { fakeSwitchesApi } = await import("./switches.fake.server")
    return fakeSwitchesApi(context.session.user)
  }
  return backendSwitchesApi(context.session.accessToken)
}
