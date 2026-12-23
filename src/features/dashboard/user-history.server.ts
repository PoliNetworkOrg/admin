import type { BackendClient } from "@/server/backend.server"

/** New Telegram users per day. */
export async function loadCreationHistory(backend: BackendClient) {
  const result = await backend.tg.users.getCreationHistory.query()
  if (result.error !== null) throw new Error(result.error)
  return result.days
}
