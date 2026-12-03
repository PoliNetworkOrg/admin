import { z } from "zod"

import { type PeopleReason, peopleReasonSchema } from "./people.contract"

const reasoned = z.object({ data: z.object({ reason: peopleReasonSchema }) })

/**
 * Why a People call failed (`error.data.reason`, PoliNetworkOrg/backend#168), from a tRPC client error or the
 * agent-mode fake; null for an error that doesn't say, or a reason this dashboard doesn't know yet.
 */
export function peopleReasonOf<Cause>(error: Cause): PeopleReason | null {
  const parsed = reasoned.safeParse(error)
  return parsed.success ? parsed.data.data.reason : null
}

/** The reasons an invite link can't be used: the invite page explains each with its own copy. */
export const CLOSED_INVITE_REASONS = [
  "invite_invalid",
  "invite_expired",
  "invite_used",
  "invite_replaced",
  "invite_revoked",
  "record_linked",
] as const satisfies readonly PeopleReason[]
export type ClosedInviteReason = (typeof CLOSED_INVITE_REASONS)[number]

export function isClosedInviteReason(reason: PeopleReason | null): reason is ClosedInviteReason {
  return CLOSED_INVITE_REASONS.some((closed) => closed === reason)
}

/**
 * What the invite page says about a link that can't be used: a title, then what to do next. The backend's message,
 * shown between them, says what happened with its dates. `setUp`: the person already has their account linked, so the
 * dashboard is the way forward.
 */
export type ClosedInviteCopy = { title: string; next: string; setUp: boolean; signOut: boolean }

export function closedInviteCopy(reason: PeopleReason | null): ClosedInviteCopy {
  switch (reason) {
    case "invite_used":
      return {
        title: "You're already set up",
        next: "Open the dashboard to see your roles. If you linked another account, sign out and sign in with that one.",
        setUp: true,
        signOut: true,
      }
    case "record_linked":
      // Linked, but maybe not to the account signed in now: HR may have linked another one
      return {
        title: "This record is already linked",
        next: "Sign in with the account it's linked to. If that isn't yours, or you can't, tell HR.",
        setUp: false,
        signOut: true,
      }
    case "invite_expired":
      return {
        title: "This invite has expired",
        next: "Tell HR, or whoever invited you, so they can send you a new one.",
        setUp: false,
        signOut: false,
      }
    case "invite_replaced":
      return {
        title: "There's a newer invite",
        next: "Open the link in the most recent email from PoliNetwork: this one stopped working when that was sent.",
        setUp: false,
        signOut: false,
      }
    case "invite_revoked":
      return {
        title: "This invite was withdrawn",
        next: "Ask HR if you still need to link your account.",
        setUp: false,
        signOut: false,
      }
    case "invite_invalid":
      return {
        title: "This link doesn't work",
        next: "Each invite link works once, exactly as it appears in the email. If yours still doesn't, ask HR for a new one.",
        setUp: false,
        signOut: false,
      }
    default:
      // A backend before #168, or a reason added since: its message says what happened
      return {
        title: "This link doesn't work",
        next: "An invite link works once and expires after 14 days. Ask whoever invited you (HR, or your Team Lead) to send a new invite.",
        setUp: false,
        signOut: false,
      }
  }
}

/** Shown before linking when the signed-in account already belongs to another record: linking would fail. */
export function linkedElsewhereText(name: string) {
  return `This account is already linked to ${name}. Sign out and use another account, or tell HR if both are you.`
}
