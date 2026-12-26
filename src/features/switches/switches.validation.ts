import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"
import { formatNumber } from "@/lib/format"

import type { Deletion, Switch } from "./types"

/** The backend's limits for the reason of a change. */
export const REASON_MIN = 3
export const REASON_MAX = 500

const nameSchema = z.string().min(1).max(100)

export const switchNameInput = z.object({ name: nameSchema }) satisfies z.ZodType<ApiInput["switches"]["preview"]>

export const setSwitchInput = z.object({
  name: nameSchema,
  on: z.boolean(),
  /** The state the person saw: if it is another one now, the backend answers `CONFLICT` and changes nothing. */
  expected: z.boolean(),
  reason: z.string().trim().min(REASON_MIN).max(REASON_MAX),
  /** The switch's name, typed, to turn on one that deletes data. */
  confirm: z.string().max(100).optional(),
}) satisfies z.ZodType<ApiInput["switches"]["set"]>

const refusal = z.object({ data: z.object({ code: z.string() }) })

/**
 * Whether a change was saved, or refused because someone changed the switch after the page loaded. On the server: only
 * an error's message reaches the browser, so the backend's code has to travel as an answer.
 */
export async function savedOrConflict(saving: Promise<Switch>): Promise<{ status: "saved" | "conflict" }> {
  try {
    await saving
    return { status: "saved" }
  } catch (error) {
    console.error(error)
    const parsed = refusal.safeParse(error)
    if (parsed.success && parsed.data.data.code === "CONFLICT") return { status: "conflict" }
    throw error
  }
}

/** What turning on a switch that deletes data would do. The backend's `unit` is always plural. */
export function deletionWarning({ count, unit }: Deletion) {
  if (count === 0)
    return `No ${unit} would be deleted at the next nightly run, but later runs may delete some. That can't be undone.`
  const records = `${formatNumber(count)} ${count === 1 ? unit.replace(/s$/, "") : unit}`
  return `${records} would be deleted at the next nightly run. This can't be undone.`
}
