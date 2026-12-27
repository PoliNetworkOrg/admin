import { useServerFn } from "@tanstack/react-start"

import { tagGroup } from "@/features/group-labels/group-labels.functions"
import { type PickedGroup, pickedKey } from "@/features/groups/group-picker"

import { acceptSuggestions } from "./group-suggestions.functions"
import { acceptedAny, decideInChunks, reasonText, suggestionsByGroup } from "./suggestion-format"
import type { Suggestion } from "./types"

/** A group that didn't get the label, with the reason when the server gave one. */
export type LabelFailure = { group: PickedGroup; reason: string | null }

/**
 * Labels the chosen groups: those with pending suggestions by accepting them, which also takes them off the review queue,
 * the others directly. Answers the groups that failed.
 */
export function useLabelGroupsCall() {
  const accept = useServerFn(acceptSuggestions)
  const tag = useServerFn(tagGroup)

  return async (groups: readonly PickedGroup[], label: string, suggestions: readonly Suggestion[]) => {
    const pending = suggestionsByGroup(suggestions)
    const suggested = groups.flatMap((group) => {
      const ids = pending.get(pickedKey(group))?.map(({ id }) => id)
      return ids ? [{ group, ids }] : []
    })
    const direct = groups.filter((group) => !pending.has(pickedKey(group)))
    const [outcome, results] = await Promise.all([
      decideInChunks(
        suggested.flatMap(({ ids }) => ids),
        (ids) => accept({ data: { ids } })
      ),
      Promise.allSettled(direct.map(({ id, type }) => tag({ data: { groupId: id, type, label } }))),
    ])
    return [
      ...suggested.flatMap(({ group, ids }): LabelFailure[] => {
        const { done, reason } = acceptedAny(ids, outcome)
        if (done) return []
        return [{ group, reason: reason && reasonText(reason).replace(/\.$/, "").toLowerCase() }]
      }),
      ...direct.flatMap((group, index): LabelFailure[] => {
        const result = results[index]
        if (result?.status !== "rejected") return []
        console.error(result.reason)
        return [{ group, reason: null }]
      }),
    ]
  }
}
