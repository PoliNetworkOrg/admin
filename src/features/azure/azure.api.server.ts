import type { AzureMember } from "@/lib/api/types"
import type { BackendClient } from "@/server/backend.server"

export type DirectoryContext = {
  agentMode: boolean
  session: { accessToken: string | null }
  backend: BackendClient
}

/**
 * Every PoliNetwork account in Microsoft 365, for `azure:members:read`: the sample directory in agent mode without
 * `AGENT_BACKEND_TOKEN`, the backend otherwise.
 */
export async function listDirectory({ agentMode, session, backend }: DirectoryContext): Promise<AzureMember[]> {
  if (agentMode && !session.accessToken) {
    const { fakeDirectory } = await import("./azure.fake.server")
    return fakeDirectory()
  }
  return backend.azure.members.getAll.query()
}
