import { createMiddleware, createStart } from "@tanstack/react-start"

/**
 * CSRF for every state-changing request, server functions and the sign-out route alike: the `Origin` must be the
 * dashboard's configured origin (RFC v3 §11.2). It replaces TanStack Start's default CSRF middleware, which compares
 * against the request URL instead of the configured origin.
 */
const originCheckMiddleware = createMiddleware().server(async ({ request, next }) => {
  const [{ resolveAppOrigin }, { isCsrfExemptPath, isTrustedRequest }] = await Promise.all([
    import("@/server/auth-config"),
    import("@/server/csrf"),
  ])
  const appOrigin = resolveAppOrigin(process.env, process.env.NODE_ENV)
  const url = new URL(request.url)
  const { pathname } = url
  if (isCsrfExemptPath(pathname)) return next()
  if (!isTrustedRequest(request.method, request.headers.get("origin"), appOrigin)) {
    return new Response("Forbidden", { status: 403, headers: { "cache-control": "no-store" } })
  }
  if (/^\/associations\/invite\/?$/.test(pathname)) {
    if (request.method === "GET" && url.searchParams.has("token")) {
      const { stagePortalInvitation } = await import("@/features/association-portal/portal-invitation.server")
      return stagePortalInvitation(url.searchParams.get("token"), "GET")
    }
    if (request.method === "POST") {
      const [{ stagePortalInvitation }, { withinRequestSize }] = await Promise.all([
        import("@/features/association-portal/portal-invitation.server"),
        import("@/server/request-size"),
      ])
      if (!(await withinRequestSize(request, 128))) return new Response(null, { status: 413 })
      return stagePortalInvitation(await request.text(), "POST")
    }
    const { setResponseHeader } = await import("@tanstack/react-start/server")
    setResponseHeader("Referrer-Policy", "no-referrer")
    setResponseHeader("Cache-Control", "private, no-store")
  }
  // An invitation to manage a project, likewise: the email's `?token=` becomes a handle and a sealed cookie at once.
  if (/^\/projects\/invite\/?$/.test(pathname)) {
    if (request.method === "GET" && url.searchParams.has("token")) {
      const { stageProjectInvitation } = await import("@/features/project-portal/project-invitation.server")
      return stageProjectInvitation(url.searchParams.get("token"))
    }
    const { setResponseHeader } = await import("@tanstack/react-start/server")
    setResponseHeader("Referrer-Policy", "no-referrer")
    setResponseHeader("Cache-Control", "private, no-store")
  }
  // Every server function call that sends a body: signed in, then within its size, before the framework reads it.
  if (request.method === "POST" && pathname.startsWith(process.env.TSS_SERVER_FN_BASE || "/_serverFn/")) {
    const [{ readRequestSession }, { gateServerFunctionPost }, { serverFunctionBodyLimit }] = await Promise.all([
      import("@/server/auth.server"),
      import("@/server/server-function-gate"),
      import("@/server/server-function-limits.server"),
    ])
    return (await gateServerFunctionPost(request, readRequestSession, serverFunctionBodyLimit(pathname))) ?? next()
  }
  // The router renders thrown loader errors with status 500. Check session availability before it starts so Redis
  // or an expired-token IdP outage produces the required HTTP 503 for SSR and GET server functions alike (POST ones
  // get it from the gate above).
  const cookie = request.headers.get("cookie") ?? ""
  if (
    !new URL(request.url).pathname.startsWith("/auth/") &&
    new URL(request.url).pathname !== "/login" &&
    /(?:^|;\s*)(?:__Host-)?pn-admin-session=/.test(cookie)
  ) {
    const { readRequestSession } = await import("@/server/auth.server")
    try {
      await readRequestSession()
    } catch (error) {
      console.error(error)
      return new Response("The sign-in service is temporarily unavailable. Try again shortly.", {
        status: 503,
        headers: { "cache-control": "private, no-store", vary: "Cookie" },
      })
    }
  }
  return next()
})

export const startInstance = createStart(() => ({ requestMiddleware: [originCheckMiddleware] }))
