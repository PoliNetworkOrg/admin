import type { CustomFetch } from "@tanstack/react-start"

/** Without a byte sent or an answer for this long, the connection is as good as lost. */
const STALL_MS = 60_000
const BODILESS = [204, 205, 304]

/** A `fetch` for one server function call that tells how much of the body is sent, which `fetch` can't. */
export function uploadFetch(onProgress: (progress: number) => void): CustomFetch {
  return (input, init) =>
    new Promise<Response>((resolve, reject) => {
      const request = new XMLHttpRequest()
      const { signal } = init ?? {}
      const abort = () => request.abort()
      let stall: ReturnType<typeof setTimeout>
      const alive = () => {
        clearTimeout(stall)
        stall = setTimeout(abort, STALL_MS)
      }
      request.open(init?.method ?? "GET", input instanceof Request ? input.url : String(input))
      for (const [name, value] of new Headers(init?.headers)) request.setRequestHeader(name, value)
      request.responseType = "blob"
      request.upload.addEventListener("progress", ({ loaded, total, lengthComputable }) => {
        alive()
        if (lengthComputable) onProgress(loaded / total)
      })
      request.addEventListener("load", () => {
        const headers = new Headers()
        for (const line of request.getAllResponseHeaders().trim().split(/\r?\n/)) {
          const colon = line.indexOf(":")
          if (colon > 0) headers.append(line.slice(0, colon), line.slice(colon + 1).trim())
        }
        const { status, statusText } = request
        resolve(new Response(BODILESS.includes(status) ? null : request.response, { status, statusText, headers }))
      })
      request.addEventListener("error", () => reject(new TypeError("The upload failed")))
      request.addEventListener("abort", () => reject(signal?.reason ?? new TypeError("The upload stalled")))
      request.addEventListener("loadend", () => {
        clearTimeout(stall)
        signal?.removeEventListener("abort", abort)
      })
      if (signal?.aborted) return reject(signal.reason)
      signal?.addEventListener("abort", abort)
      alive()
      // SAFETY: a server function's body is the FormData or the text its fetcher built, never a stream.
      request.send(init?.body as FormData | string | null | undefined)
    })
}
