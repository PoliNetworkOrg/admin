import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useRef } from "react"

import { appToast } from "@/components/shell"
import { refreshMyAccess } from "@/features/auth/auth.functions"
import { LINK_METHOD_LABEL, type LinkReturnSearch, linkErrorMessage } from "@/lib/idp-links"

/**
 * Coming back from PoliNetwork Auth's `/link` (`linked=<method>` or `link_error=<code>` on the page's URL): drops the
 * parameters, so a reload doesn't repeat it, then reads the session's access again and reloads the page, so the new
 * Telegram ID or Socio card shows at once, and says how it went. `cancelled` says nothing: nothing changed.
 */
export function useLinkReturn(search: LinkReturnSearch, clearSearch: () => Promise<void>) {
  const refresh = useServerFn(refreshMyAccess)
  const router = useRouter()
  const handled = useRef(false)
  const { linked, link_error: linkError } = search

  useEffect(() => {
    if (handled.current || (!linked && !linkError)) return
    handled.current = true
    void (async () => {
      try {
        await clearSearch()
      } catch (error) {
        console.error(error)
      }
      if (!linked) {
        const message = linkErrorMessage(linkError ?? "")
        if (message) appToast.error(message)
        return
      }
      // Auth says it's linked: a failed reload here isn't a failed link, so the toast says so either way.
      try {
        await refresh()
        await router.invalidate({ sync: true })
      } catch (error) {
        console.error(error)
      }
      appToast.success(`${LINK_METHOD_LABEL[linked]} linked.`)
    })()
  }, [linked, linkError, clearSearch, refresh, router])
}
