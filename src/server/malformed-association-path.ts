import { definePlugin } from "nitro"

import { malformedAssociationPath } from "./association-path"

/** Nitro creates its H3 event before route middleware runs. */
export default definePlugin((app) => {
  const fetch = app.fetch
  app.fetch = (request) =>
    malformedAssociationPath(new URL(request.url).pathname)
      ? new Response("Page not found", { status: 404 })
      : fetch(request)
})
