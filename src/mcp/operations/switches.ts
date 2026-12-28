import { getSwitches } from "@/features/switches/switches.functions"

import { read } from "../operation"

/** The backend's switches, read-only: agents never change one (`MCP_EXCLUDED`). */
export const switchesOperations = [
  read("switches.list", getSwitches, {
    guard: "auditReadMiddleware",
    description:
      'The backend\'s switches: features turned on and off without a release. Each has its state (on), its default, whether it deletes data while on, what it waits for, its review date (reviewBy, when to remove it from the code; null: permanent), whether that date has come (reviewDue), its issue, and its last change (null: never changed; bySub null: copied from an environment variable). Its history is audit.events.list with target { type: "switches.switch", id: name }. Only a person can change one, in the dashboard.',
  }),
]
