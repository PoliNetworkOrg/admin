import type { ApiOutput } from "@/lib/api/types"

/** One of the backend's switches, with its state and its last change (null while it has its default). */
export type Switch = ApiOutput["switches"]["list"][number]

/** How many records turning a switch on would delete, and what they are: `{ count: 1234, unit: "Telegram profiles" }`. */
export type Deletion = NonNullable<ApiOutput["switches"]["preview"]>
