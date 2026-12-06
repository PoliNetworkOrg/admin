import type { MyChecklist, MyIdentity } from "./people.contract"

/** How long "Account set up" stays once every item is done. */
export const DONE_VISIBLE_MS = 3 * 24 * 60 * 60 * 1000

export type ChecklistState = {
  telegramDone: boolean
  apsDone: boolean
  /** "Not a socio" hides the PoliNetwork APS item while it isn't linked. */
  apsShown: boolean
  /** The passkey item has no status: it shows until dismissed. */
  passkeyShown: boolean
  /** Every item that applies is done: the card is one "Account set up" line. */
  allDone: boolean
  /** Done for longer than `DONE_VISIBLE_MS`: the card is gone. */
  hidden: boolean
}

/**
 * What My area's setup checklist shows: Telegram from `me.access` (`telegramId`), PoliNetwork APS from `me.get`'s
 * identity, and the account's own choices.
 */
export function checklistState(
  identity: Pick<MyIdentity, "microsoft365Linked">,
  checklist: MyChecklist,
  telegramId: string | null,
  now: number
): ChecklistState {
  const telegramDone = telegramId !== null
  const apsDone = identity.microsoft365Linked
  const apsShown = apsDone || !checklist.notSocio
  const passkeyShown = !checklist.passkeyDismissed
  const allDone = telegramDone && (apsDone || !apsShown) && !passkeyShown
  const hidden = allDone && checklist.doneSince !== null && now - Date.parse(checklist.doneSince) > DONE_VISIBLE_MS
  return { telegramDone, apsDone, apsShown, passkeyShown, allDone, hidden }
}
