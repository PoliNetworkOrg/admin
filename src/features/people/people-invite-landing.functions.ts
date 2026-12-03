import { createServerFn } from "@tanstack/react-start"
import { TRPCClientError } from "@trpc/client"

import { errorMessage } from "@/lib/errors"
import { peopleInviteMiddleware } from "@/server/auth.middleware"

import { isClosedInviteReason, peopleReasonOf } from "./people-reasons"
import { peopleApi } from "./people.api.server"
import { type Assignment, type InvitePreview, inviteTokenInputSchema, type PeopleReason } from "./people.contract"

/** Who the invite is for, or why the link no longer works: the backend's reason code and its words. */
export type InviteCheck =
  | { status: "valid"; preview: InvitePreview; account: string }
  | { status: "invalid"; reason: PeopleReason | null; message: string; account: string }

/**
 * The code an acceptance fails with when the link stopped working, or the account turned out linked elsewhere: the
 * page then checks the invite again, and an MCP caller gets an error naming the reason.
 */
export const INVITE_CLOSED = "INVITE_CLOSED"

/** After accepting: the record's roles once the account can read them, or `waiting` while Auth applies them. */
export type InviteOutcome =
  | { status: "linked"; name: string; assignments: Assignment[] }
  | { status: "waiting"; account: string }

function accountLabel(user: { name: string; email: string }) {
  return user.email || user.name
}

export const checkPeopleInvite = createServerFn({ method: "GET" })
  .middleware([peopleInviteMiddleware])
  .validator(inviteTokenInputSchema)
  .handler(async ({ data, context }): Promise<InviteCheck> => {
    const account = accountLabel(context.user)
    try {
      const preview = await (await peopleApi(context)).previewInvite(data)
      return { status: "valid", preview, account }
    } catch (error) {
      console.error(error)
      // A spent, revoked or expired token is the backend's NOT_FOUND (the agent-mode fake throws a plain error).
      // Anything else, such as the backend being down, isn't the link's fault: the route's error state offers a
      // retry instead of telling the person to ask for a new invite.
      const deadLink = error instanceof TRPCClientError ? error.data?.code === "NOT_FOUND" : context.agentMode
      if (!deadLink) throw error
      return {
        status: "invalid",
        reason: peopleReasonOf(error),
        message: errorMessage(error, "This invite link doesn't work."),
        account,
      }
    }
  })

/**
 * Links the signed-in account to the invited record; each pending role then goes to Auth as whoever assigned it. When
 * the link closed since the page loaded, or the account is linked to another record, it fails with `INVITE_CLOSED`
 * and the reason (the page checks the invite again and explains); other failures are thrown as they are.
 */
export const acceptPeopleInvite = createServerFn({ method: "POST" })
  .middleware([peopleInviteMiddleware])
  .validator(inviteTokenInputSchema)
  .handler(async ({ data, context }) => {
    try {
      await (await peopleApi(context)).acceptInvite(data)
    } catch (error) {
      console.error(error)
      const reason = peopleReasonOf(error)
      if (isClosedInviteReason(reason) || reason === "account_linked")
        throw new Error(`${INVITE_CLOSED} (${reason}): ${errorMessage(error, "The invite was not accepted.")}`)
      throw error
    }
  })

/**
 * The linked record's roles and where they stand with Auth. My area needs `people:self`, which most people only hold
 * once Auth has applied their roles: until then this answers `waiting`.
 */
export const getPeopleInviteOutcome = createServerFn({ method: "GET" })
  .middleware([peopleInviteMiddleware])
  .handler(async ({ context }): Promise<InviteOutcome> => {
    const waiting = { status: "waiting", account: accountLabel(context.user) } as const
    if (!context.permissions.includes("people:self")) return waiting
    try {
      const area = await (await peopleApi(context)).getMyArea()
      if (area.state !== "linked") return waiting
      return {
        status: "linked",
        name: `${area.person.firstName} ${area.person.lastName}`,
        assignments: area.person.assignments,
      }
    } catch (error) {
      console.error(error)
      return waiting
    }
  })
