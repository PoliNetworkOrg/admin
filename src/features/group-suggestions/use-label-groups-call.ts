import { useServerFn } from "@tanstack/react-start"

import { tagGroup } from "@/features/group-labels/group-labels.functions"
import { type PickedGroup, pickedKey, suggestionsByGroup } from "@/features/groups/group-picker"

import { acceptSuggestions } from "./group-suggestions.functions"
import { decideInChunks, reasonText } from "./suggestion-format"
import type { Suggestion } from "./types"

/** A group that didn't get the label, with the reason when the server gave one. */
export type LabelFailure = { group: PickedGroup; reason: string | null }

/**
 * Labels the chosen groups: those with a pending suggestion by accepting it, which also takes it off the review queue,
 * the others directly. Answers the groups that failed.
 */
export function useLabelGroupsCall() {
  const accept = useServerFn(acceptSuggestions)
  const tag = useServerFn(tagGroup)

  return async (groups: readonly PickedGroup[], label: string, suggestions: readonly Suggestion[]) => {
    const pending = suggestionsByGroup(suggestions)
    const suggested = groups.flatMap((group) => {
      const suggestion = pending.get(pickedKey(group))
      return suggestion ? [{ group, id: suggestion.id }] : []
    })
    const direct = groups.filter((group) => !pending.has(pickedKey(group)))
    const [outcome, results] = await Promise.all([
      decideInChunks(
        suggested.map(({ id }) => id),
        (ids) => accept({ data: { ids } })
      ),
      Promise.allSettled(direct.map(({ id, type }) => tag({ data: { groupId: id, type, label } }))),
    ])
    const lost = new Set([...outcome.unknown, ...outcome.unsent])
    const refused = new Map(outcome.rows.flatMap((row) => (row.status === "failed" ? [[row.id, row.reason]] : [])))
    return [
      ...suggested.flatMap(({ group, id }): LabelFailure[] => {
        if (lost.has(id)) return [{ group, reason: null }]
        const reason = refused.get(id)
        return reason === undefined ? [] : [{ group, reason: reasonText(reason).replace(/\.$/, "").toLowerCase() }]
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
