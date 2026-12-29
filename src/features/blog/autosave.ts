import type { PostAnswer, PostIssue } from "./blog.validation"

/** Typing pauses this long before a save. */
const SAVE_DELAY_MS = 1_500
/** Waits before a failed save is tried again; the last one repeats. */
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000]
/** After this a save, or an action on the saved post, counts as failed: a connection can hang without ever failing. */
const SAVE_TIMEOUT_MS = 30_000

export type SaveStatus =
  | "saved"
  /** Waits for typing to pause. */
  | "pending"
  | "saving"
  /** The last save failed, for the connection or the server: it is tried again by itself. */
  | "retrying"
  /** The last save was refused: the next change is tried again. */
  | "rejected"
  /** The post changed elsewhere: nothing is saved any more, so that nothing is overwritten. */
  | "stale"

export type SaveProblem =
  | { status: "failed" }
  /** The backend refused the Markdown, on these lines. */
  | { status: "invalid"; issues: PostIssue[] }
  | { status: "refused"; reason: string }

export type AutosaveSnapshot = {
  status: SaveStatus
  /** Why the last save didn't go through. It stays until the next answer, while someone corrects it. */
  problem: SaveProblem | null
  /** The post's revision as last seen: what an action on the saved post names. */
  revision: number
  /** The text on screen may not be the saved one. */
  dirty: boolean
}

type Options<Draft> = {
  initial: Draft
  revision: number
  save: (input: { revision: number; draft: Draft }, signal: AbortSignal) => Promise<PostAnswer>
  /** The post as it is saved now, null when it is no longer there. */
  reload: () => Promise<{ revision: number; draft: Draft } | null>
  /** Equal for two drafts the backend stores alike. */
  keyOf: (draft: Draft) => string
  /** Why this draft can't be sent at all, before trying. */
  refusal?: (draft: Draft) => string | null
}

/**
 * Saves a draft while someone writes it, one save at a time. A save that fails is tried again and the text stays; a
 * post changed elsewhere stops it. A save whose answer was lost looks the same as someone else's change, so on a stale
 * revision it reads the post again: only when the post holds what this page last saw or sent does it carry on.
 */
export function createAutosave<Draft>({ initial, revision, save, reload, keyOf, refusal }: Options<Draft>) {
  let draft = initial
  let savedKey = keyOf(initial)
  /** Drafts sent without an answer: the post may hold any of them. */
  const unanswered = new Set<string>()
  let failures = 0
  let active = false
  let running: Promise<void> | null = null
  let problem: SaveProblem | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let snapshot: AutosaveSnapshot = { status: "saved", problem, revision, dirty: false }
  const listeners = new Set<() => void>()

  const isDirty = () => keyOf(draft) !== savedKey || unanswered.size > 0
  const isStale = () => snapshot.status === "stale"

  function publish(status: SaveStatus) {
    snapshot = { status, problem, revision, dirty: isDirty() }
    for (const listener of listeners) listener()
  }

  function schedule(delay: number) {
    clearTimeout(timer)
    if (active) timer = setTimeout(() => void run(attempt), delay)
  }

  /** What happens next once nothing runs: another save for what was typed meanwhile, or none. */
  function settle() {
    if (isStale()) return
    if (!isDirty()) {
      problem = null
      return publish("saved")
    }
    publish("pending")
    schedule(SAVE_DELAY_MS)
  }

  function adopt(next: { revision: number }, key: string) {
    revision = next.revision
    savedKey = key
    unanswered.clear()
    failures = 0
    problem = null
  }

  /** Whether the post still holds a text of this page's, whose answer was lost: then its revision is the current one. */
  async function catchUp() {
    const current = await reload()
    const key = current && keyOf(current.draft)
    if (!current || key === null || (key !== savedKey && key !== keyOf(draft) && !unanswered.has(key))) return false
    adopt(current, key)
    return true
  }

  function fail() {
    problem = { status: "failed" }
    publish("retrying")
    schedule(RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)] ?? SAVE_DELAY_MS)
    failures++
  }

  async function send() {
    const sent = draft
    const key = keyOf(sent)
    const wasUnanswered = unanswered.has(key)
    unanswered.add(key)
    const answer = await save({ revision, draft: sent }, AbortSignal.timeout(SAVE_TIMEOUT_MS))
    if (answer.status === "saved") adopt(answer, key)
    // An answer that saved nothing leaves only the earlier requests without one, this same text's included.
    else if (!wasUnanswered) unanswered.delete(key)
    return { answer, key }
  }

  async function attempt() {
    clearTimeout(timer)
    if (isStale()) return
    if (!isDirty()) return settle()
    const reason = refusal?.(draft)
    if (reason) {
      problem = { status: "refused", reason }
      return publish("rejected")
    }
    publish("saving")
    try {
      let { answer, key } = await send()
      if (answer.status === "stale" && (await catchUp())) ({ answer, key } = await send())
      if (answer.status === "stale") return publish("stale")
      if (answer.status === "saved") return settle()
      failures = 0
      problem = answer
      // What was typed since may have corrected it.
      if (keyOf(draft) !== key) return settle()
      publish("rejected")
    } catch (error) {
      console.error(error)
      fail()
    }
  }

  async function idle() {
    while (running) await running
  }

  /** One thing at a time: whatever comes while something runs waits for it. */
  async function run(task: () => Promise<void>) {
    // Checked again right before starting: several may have waited for the same one.
    while (running) await running
    const result = task()
    // Whoever started it hears of its failure, not whoever waits for its turn.
    running = Promise.allSettled([result]).then(() => {
      running = null
    })
    await running
    return result
  }

  /** Saves now what isn't saved yet; false when it couldn't. */
  async function flush() {
    await idle()
    if (isDirty()) await run(attempt)
    // Typed while it was being saved: someone else may already be saving it.
    await idle()
    if (snapshot.status === "pending") await run(attempt)
    return !isDirty() && !isStale()
  }

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Saves by itself until the returned function is called. */
    start() {
      active = true
      const retry = () => {
        if (snapshot.status === "retrying") void run(attempt)
      }
      globalThis.addEventListener?.("online", retry)
      if (isDirty() && !running) settle()
      return () => {
        active = false
        clearTimeout(timer)
        globalThis.removeEventListener?.("online", retry)
      }
    },
    update(next: Draft) {
      draft = next
      const { status } = snapshot
      // While an action holds the saves, a text typed meanwhile is not saved yet: they go on when it ends.
      if (running && (status === "saved" || status === "pending")) return publish(isDirty() ? "pending" : "saved")
      // Each of these goes on by itself, with the text as it is then.
      if (running || status === "retrying" || status === "stale") return publish(status)
      settle()
    },
    flush,
    /** Tries a failed save again without waiting. */
    retry: () => run(attempt),
    /**
     * Does something to the saved post (its address, a publication): saves first, holds the next saves while `action`
     * runs, then goes on from the revision it answers with. Null when the text could not be saved. `action` may run
     * twice, when the post was still this page's under a later revision. It must pass the signal to its request: one
     * that hangs would hold the saves with it.
     */
    async withSaved<Answer extends PostAnswer>(
      action: (revision: number, signal: AbortSignal) => Promise<Answer>
    ): Promise<Answer | null> {
      const act = () => action(revision, AbortSignal.timeout(SAVE_TIMEOUT_MS))
      if (!(await flush())) return null
      let answer: Answer | undefined
      await run(async () => {
        try {
          answer = await act()
          if (answer.status === "stale" && (await catchUp())) answer = await act()
          if (answer.status === "stale") return publish("stale")
          if (answer.status === "saved") revision = answer.revision
        } finally {
          settle()
        }
      })
      return answer ?? null
    },
  }
}

export type Autosave<Draft> = ReturnType<typeof createAutosave<Draft>>
