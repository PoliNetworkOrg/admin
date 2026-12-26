import { createServerFn } from "@tanstack/react-start"

import { auditReadMiddleware, switchesManageMiddleware } from "@/server/auth.middleware"

import { switchesApi } from "./switches.api.server"
import { savedOrConflict, setSwitchInput, switchNameInput } from "./switches.validation"

/** Every switch of the backend, with its state and who last changed it. */
export const getSwitches = createServerFn({ method: "GET" })
  .middleware([auditReadMiddleware])
  .handler(async ({ context }) => (await switchesApi(context)).list())

/** How many records turning a switch on would delete now; null when it deletes nothing. */
export const previewSwitch = createServerFn({ method: "GET" })
  .middleware([switchesManageMiddleware])
  .validator(switchNameInput)
  .handler(async ({ data, context }) => (await switchesApi(context)).preview(data))

/** Turns a switch on or off, for everyone, or answers that someone changed it meanwhile. Never from the MCP (`MCP_EXCLUDED`, and a test). */
export const setSwitch = createServerFn({ method: "POST" })
  .middleware([switchesManageMiddleware])
  .validator(setSwitchInput)
  .handler(async ({ data, context }) => savedOrConflict((await switchesApi(context)).set(data)))
