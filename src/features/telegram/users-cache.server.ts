import type { TgUser } from "@/lib/api/types"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission } from "@/server/permissions"

type Context = { backend: Pick<BackendClient, "tg">; permissions: readonly string[] }
type Loaded = { users: readonly TgUser[]; at: number }

/** How long the list is reused: a user the bot has just met can take this long to appear. */
export const USERS_CACHE_MS = 5 * 60_000

/**
 * Every Telegram user, kept in this server's memory and shared by whoever may read them: the backend stores names
 * encrypted and decrypts them all for each `tg.users.getAll`, which holds up its other requests. Nothing in the
 * dashboard changes these users, so only time empties the cache.
 *
 * A kept list never reaches the backend's own check, so `tg:users:read` is checked here on every call.
 */
export function createTelegramUsersCache(now: () => number = Date.now) {
  let kept: Loaded | null = null
  let loading: Promise<Loaded> | null = null

  async function load({ backend }: Context): Promise<Loaded> {
    const at = now()
    const result = await backend.tg.users.getAll.query()
    if (result.error) throw new Error(result.error)
    kept = { users: result.users ?? [], at }
    return kept
  }

  /** The users, and for how many milliseconds they have been kept. */
  return async function telegramUsers(context: Context): Promise<{ users: readonly TgUser[]; age: number }> {
    if (!hasPermission(context.permissions, "tg:users:read")) throw new Error("UNAUTHORIZED")
    if (!kept || now() - kept.at >= USERS_CACHE_MS) {
      kept = null
      // Requests arriving together share one read, made with the first one's token.
      loading ??= load(context).finally(() => {
        loading = null
      })
      const { users, at } = await loading
      return { users, age: now() - at }
    }
    return { users: kept.users, age: now() - kept.at }
  }
}

export const loadTelegramUsers = createTelegramUsersCache()
