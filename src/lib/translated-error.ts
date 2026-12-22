const originals = new WeakMap<Error, unknown>()

/**
 * An error whose message a person can read, standing in for the one a server function caught. The original stays on the
 * server for whoever needs its kind (`originalError`, the MCP's `failure`): it is no property of the error, not even
 * `cause`, so nothing of it can be serialized to the browser.
 */
// What a `catch` caught has no type.
// oxlint-disable-next-line anti-slop/no-unknown-parameters
export function translatedError(message: string, original: unknown) {
  const error = new Error(message)
  originals.set(error, original)
  return error
}

/** The error a `translatedError` stands in for; any other error is its own original. */
// oxlint-disable-next-line anti-slop/no-unknown-parameters
export function originalError(error: unknown) {
  return error instanceof Error && originals.has(error) ? originals.get(error) : error
}
