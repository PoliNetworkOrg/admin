import { env } from "@/env"
import type { ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

import type { SetFavoriteInput } from "./favorites.validation"

/** The backend's `me.favorites.*`: the signed-in account's own, the first added first. */
export type FavoritesApi = {
  list: () => Promise<ApiOutput["me"]["favorites"]["list"]>
  /** Answers with every favorite of the account; repeating a change is harmless. */
  set: (input: SetFavoriteInput) => Promise<ApiOutput["me"]["favorites"]["set"]>
}

/** The dashboard waits for them to open: past this it opens without, and offers a retry. */
const LIST_TIMEOUT_MS = 2_000

type FavoritesContext = { agentMode: boolean; session: { accessToken: string | null } }

/** The favorites API for this request: kept in memory in agent mode, the backend otherwise. */
export async function favoritesApi(context: FavoritesContext): Promise<FavoritesApi> {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN) return (await import("./favorites.fake.server")).fakeFavoritesApi
  const { favorites } = createBackendClient(context.session.accessToken).me
  return {
    list: () => favorites.list.query(undefined, { signal: AbortSignal.timeout(LIST_TIMEOUT_MS) }),
    set: (input) => favorites.set.mutate(input),
  }
}
