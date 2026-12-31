import { refusalText } from "./blog-format"
import type { UploadAnswer } from "./blog.validation"
import { postImageProblem } from "./post-image"
import type { PostImage } from "./types"

export type UploadState =
  | { status: "queued" }
  /** `progress` goes from 0 to 1, when the server has the whole file and prepares it. */
  | { status: "sending"; progress: number }
  | { status: "failed"; text: string; canRetry: boolean }
  | { status: "done"; image: PostImage }

/** What an upload is doing, while nobody has to act on it. */
export function uploadText(state: Extract<UploadState, { status: "queued" | "sending" }>) {
  if (state.status === "queued") return "In attesa…"
  return state.progress < 1 ? `Caricamento… ${Math.floor(state.progress * 100)}%` : "Preparazione…"
}

export type Upload = {
  /** Queues the file, again after a failure. */
  start: () => void
  /** Takes it off the queue, or aborts it; nothing more is told about it. */
  cancel: () => void
}

type Send = (
  file: File,
  options: { signal: AbortSignal; onProgress: (progress: number) => void }
) => Promise<UploadAnswer>

type Job = { file: File; onChange: (state: UploadState) => void; controller: AbortController }

const LOST = "Caricamento interrotto: forse manca la connessione."
const FAILED = "Il caricamento non è riuscito."
/** Refusals of an upload that the same file can get past later. */
const PASSING = ["TOO_MANY_UPLOADS"]

/**
 * The open post's images, for both languages and the cover: the ones it had and the ones uploaded since, which stay
 * available after they are taken off the text. Files are uploaded one at a time, as the backend prepares them.
 */
export function createPostImages({ images, send }: { images: readonly PostImage[]; send: Send }) {
  let snapshot = { images, isUploading: false }
  let current: Job | null = null
  let waiting: Job[] = []
  const listeners = new Set<() => void>()

  function publish(change: Partial<typeof snapshot>) {
    snapshot = { ...snapshot, ...change }
    for (const listener of listeners) listener()
  }

  async function outcome({ file, onChange, controller: { signal } }: Job): Promise<UploadState> {
    try {
      const answer = await send(file, {
        signal,
        onProgress: (progress) => {
          if (!signal.aborted) onChange({ status: "sending", progress })
        },
      })
      if (answer.status === "uploaded") return { status: "done", image: answer.image }
      return { status: "failed", text: refusalText(answer.reason), canRetry: PASSING.includes(answer.reason) }
    } catch (error) {
      if (!signal.aborted) console.error(error)
      return { status: "failed", text: error instanceof TypeError ? LOST : FAILED, canRetry: true }
    }
  }

  async function next() {
    if (current) return
    const job = waiting.shift()
    publish({ isUploading: job !== undefined })
    if (!job) return
    current = job
    job.onChange({ status: "sending", progress: 0 })
    const state = await outcome(job)
    current = null
    if (state.status === "done") publish({ images: [...snapshot.images, state.image] })
    if (!job.controller.signal.aborted) job.onChange(state)
    void next()
  }

  function upload(file: File, onChange: (state: UploadState) => void): Upload {
    const problem = postImageProblem(file)
    let job: Job | null = null
    return {
      start() {
        if (problem) return onChange({ status: "failed", text: problem, canRetry: false })
        job = { file, onChange, controller: new AbortController() }
        waiting.push(job)
        onChange({ status: "queued" })
        void next()
      },
      cancel() {
        job?.controller.abort()
        waiting = waiting.filter((other) => other !== job)
      },
    }
  }

  return {
    upload,
    find: (id: number) => snapshot.images.find((image) => image.id === id),
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    /** Aborts every upload: the page is closing. */
    stop: () => {
      waiting = []
      current?.controller.abort()
    },
  }
}

export type PostImages = ReturnType<typeof createPostImages>
