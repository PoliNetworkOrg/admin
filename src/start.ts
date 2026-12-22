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
  if (request.method === "POST" && pathname.startsWith(process.env.TSS_SERVER_FN_BASE || "/_serverFn/")) {
    const { uploadPortalLogo } = await import("@/features/association-portal/portal.functions")
    const uploadPath = new URL(uploadPortalLogo.url, url).pathname
    if (pathname === uploadPath || pathname.startsWith(`${uploadPath}/`)) {
      const [{ LOGO_MAX_BYTES }, { withinRequestSize }] = await Promise.all([
        import("@/features/association-portal/portal.contract"),
        import("@/server/request-size"),
      ])
      // Leave room for multipart headers and the association id.
      if (!(await withinRequestSize(request, LOGO_MAX_BYTES + 16 * 1024)))
        return new Response("Il logo non può superare 1 MB", { status: 413 })
    }
    // A project's logo, likewise (the Progetti portal's owners, PNG or JPEG up to 1 MiB).
    const { uploadProjectLogo } = await import("@/features/project-portal/project-portal.functions")
    const projectLogoPath = new URL(uploadProjectLogo.url, url).pathname
    if (pathname === projectLogoPath || pathname.startsWith(`${projectLogoPath}/`)) {
      const [{ MAX_PROJECT_LOGO_BYTES }, { withinRequestSize }] = await Promise.all([
        import("@/features/project-portal/project-portal.contract"),
        import("@/server/request-size"),
      ])
      if (!(await withinRequestSize(request, MAX_PROJECT_LOGO_BYTES + 16 * 1024)))
        return new Response("Il logo non può superare 1 MiB", { status: 413 })
    }
    // The poster, likewise: the framework buffers the whole body before the validator can refuse it.
    const { uploadPortalPoster } = await import("@/features/association-portal/event.functions")
    const posterPath = new URL(uploadPortalPoster.url, url).pathname
    if (pathname === posterPath || pathname.startsWith(`${posterPath}/`)) {
      const [{ POSTER_MAX_BYTES }, { withinRequestSize }] = await Promise.all([
        import("@/features/association-portal/portal.contract"),
        import("@/server/request-size"),
      ])
      if (!(await withinRequestSize(request, POSTER_MAX_BYTES + 16 * 1024)))
        return new Response("La locandina non può superare 5 MB", { status: 413 })
    }
    // A promotion's poster has the same limit as an event's.
    const { uploadPromotionPoster } = await import("@/features/association-portal/promotion.functions")
    const promotionPosterPath = new URL(uploadPromotionPoster.url, url).pathname
    if (pathname === promotionPosterPath || pathname.startsWith(`${promotionPosterPath}/`)) {
      const [{ POSTER_MAX_BYTES }, { withinRequestSize }] = await Promise.all([
        import("@/features/association-portal/portal.contract"),
        import("@/server/request-size"),
      ])
      if (!(await withinRequestSize(request, POSTER_MAX_BYTES + 16 * 1024)))
        return new Response("La locandina non può superare 5 MB", { status: 413 })
    }
  }
  // The router renders thrown loader errors with status 500. Check session availability before it starts so Redis
  // or an expired-token IdP outage produces the required HTTP 503 for SSR and server-function requests alike.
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
