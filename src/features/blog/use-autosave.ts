import { useServerFn } from "@tanstack/react-start"
import { useEffect, useState, useSyncExternalStore } from "react"

import { createAutosave } from "./autosave"
import { getPost, savePostDraft } from "./blog.functions"
import { draftKey, draftRefusal } from "./blog.validation"
import type { PostDetail, PostDraft } from "./types"

/**
 * Saves the open post's draft as it changes. `snapshot` has the save's state and the current revision; `flush` saves
 * now, and `withSaved` runs an action on the saved post (see `createAutosave`).
 */
export function useAutosave(post: PostDetail) {
  const save = useServerFn(savePostDraft)
  const read = useServerFn(getPost)
  const [autosave] = useState(() =>
    createAutosave<PostDraft>({
      initial: post.draft,
      revision: post.revision,
      save: ({ revision, draft }, signal) => save({ data: { id: post.id, revision, draft }, signal }),
      reload: () => read({ data: { id: post.id }, signal: AbortSignal.timeout(15_000) }),
      keyOf: draftKey,
      refusal: draftRefusal,
    })
  )
  useEffect(() => autosave.start(), [autosave])
  const snapshot = useSyncExternalStore(autosave.subscribe, autosave.getSnapshot, autosave.getSnapshot)
  return { autosave, snapshot }
}
