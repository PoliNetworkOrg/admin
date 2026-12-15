// TanStack Router's Node build loads every router on its server path, which never calls a route's shouldReload, and
// ignores `isServer: false` unless NODE_ENV is "test". The client path also reads `window.origin`. Both are set before
// the router loads, so tests exercise the loading the browser runs.
process.env.NODE_ENV = "test"
globalThis.window ??= { origin: "null" }

export const { createMemoryHistory, createRootRoute, createRoute, createRouter } =
  await import("@tanstack/react-router")
