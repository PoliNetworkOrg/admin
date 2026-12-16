import { createEnv } from "@t3-oss/env-core"
import { z } from "zod"

import { resolveBackendUrl } from "@/server/runtime-env"

export const env = createEnv({
  server: {
    AGENT_MODE: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /** Development only: comma-separated permissions for the agent-mode user (default: all of them). */
    AGENT_PERMISSIONS: z.string().optional(),
    /** Development only: give the preview account sample draft access even without regulations:read. */
    AGENT_REGULATIONS_ASSIGNMENTS: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /** Development only: the agent-mode user's person record in the People sample data. */
    AGENT_PERSON: z.string().default("P-0007"),
    /** Membership fixture for the association portal in agent mode. */
    AGENT_ASSOCIATION_ROLE: z.enum(["operator", "responsible", "collaborator", "none"]).default("operator"),
    /**
     * Development only: the agent-mode user in the Progetti sample data: the IT Lead (`reviewer`, with
     * `admin:access,projects:review`), an `owner` of one project, or a new account (`none`) with a claim of its own.
     */
    AGENT_PROJECT_ROLE: z.enum(["reviewer", "owner", "none"]).default("reviewer"),
    /**
     * Development only: the member number of the socio the agent-mode user is in My area, or `none`. In the sample
     * register 7 has a rejected receipt to upload again, 4 one waiting for review, 1 has paid, 34 is exempt and 41's
     * fee isn't open yet.
     */
    AGENT_SOCIO: z.string().default("7"),
    /** Development only: the agent-mode user's linked Telegram ID (default `1`), or `none` for an account without one. */
    AGENT_TELEGRAM_ID: z.string().default("1"),
    /**
     * Development only: a bearer token agent mode sends to the backend instead of none, so pages read a real local
     * backend (e.g. one minted by the backend's dev IdP shim). Permissions then come from the backend's `me.access`.
     */
    AGENT_BACKEND_TOKEN: z.string().optional(),
    /**
     * Overview: count groups, open reports and active grants with the backend's count procedures instead of loading
     * their lists. A backend without them answers NOT_FOUND and the lists are used.
     */
    DASHBOARD_COUNT_TOTALS: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /** Overview: show every stored Telegram user (`tg.users.storedCount`) as "Stored Telegram users". */
    DASHBOARD_STORED_USERS: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    NODE_ENV: z.enum(["development", "test", "production"]),
    BACKEND_URL: z.url(),
  },

  clientPrefix: "VITE_",

  client: {},

  shared: {},

  runtimeEnv: {
    ...process.env,
    BACKEND_URL: resolveBackendUrl(process.env.BACKEND_URL, process.env.NODE_ENV, process.env.npm_lifecycle_event),
  },

  emptyStringAsUndefined: true,
})
