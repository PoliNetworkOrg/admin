/** Check a bounded clone before the framework buffers a request to parse its body. */
export async function withinRequestSize(request: Request, limit: number) {
  const length = request.headers.get("content-length")
  if (length !== null && Number(length) > limit) return false
  if (!request.body) return true

  const reader = request.clone().body?.getReader()
  if (!reader) return true
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return true
      size += value.byteLength
      if (size > limit) return false
    }
  } finally {
    // The other tee branch still belongs to the framework. Awaiting cancellation could wait for that branch.
    void reader.cancel().catch((error) => console.error(error))
  }
}
