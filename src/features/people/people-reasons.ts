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
 * What the invite page says about a link that can't be used: a title, then what to do next. For a reason without its
 * own copy, the backend's message, shown between them, says what happened with its dates. `setUp`: the person already has their account linked, so the
 * dashboard is the way forward.
 */
export type ClosedInviteCopy = { title: string; next: string; setUp: boolean; signOut: boolean }

export function closedInviteCopy(reason: PeopleReason | null): ClosedInviteCopy {
  switch (reason) {
    case "invite_used":
      return {
        title: "Questo invito è già stato usato",
        next: "Verifica lo stato del collegamento. Se hai collegato un altro account, esci e accedi con quello.",
        setUp: true,
        signOut: true,
      }
    case "record_linked":
      // Linked, but maybe not to the account signed in now: HR may have linked another one
      return {
        title: "Questa scheda è già collegata",
        next: "Accedi con l’account collegato. Se non riesci ad accedere, contatta HR.",
        setUp: false,
        signOut: true,
      }
    case "invite_expired":
      return {
        title: "Questo invito è scaduto",
        next: "Chiedi un nuovo invito a HR o a chi te l’ha inviato.",
        setUp: false,
        signOut: false,
      }
    case "invite_replaced":
      return {
        title: "Hai ricevuto un invito più recente",
        next: "Apri il link nella mail più recente di PoliNetwork.",
        setUp: false,
        signOut: false,
      }
    case "invite_revoked":
      return {
        title: "Questo invito è stato revocato",
        next: "Contatta HR se devi ancora collegare il tuo account.",
        setUp: false,
        signOut: false,
      }
    case "invite_invalid":
      return {
        title: "Questo link non è valido",
        next: "Apri il link dalla mail così come lo hai ricevuto. Se non funziona, chiedi un nuovo invito a HR.",
        setUp: false,
        signOut: false,
      }
    default:
      // A backend before #168, or a reason added since: its message says what happened
      return {
        title: "Questo link non è valido",
        next: "Il link funziona una sola volta e scade dopo 14 giorni. Chiedi un nuovo invito a HR o a chi te l’ha inviato.",
        setUp: false,
        signOut: false,
      }
  }
}

/** Shown before linking when the signed-in account already belongs to another record: linking would fail. */
export function linkedElsewhereText(name: string) {
  return `Questo account è già collegato alla scheda di ${name}. Usa un altro account o contatta HR se entrambe le schede ti riguardano.`
}
