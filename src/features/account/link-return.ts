import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useRef } from "react"

import { appToast } from "@/components/shell"
import { refreshMyAccess } from "@/features/auth/auth.functions"
import { LINK_METHOD_LABEL, type LinkReturnSearch, linkErrorMessage } from "@/lib/idp-links"

/**
 * Coming back from PoliNetwork Auth's `/link` (`linked=<method>` or `link_error=<code>` on the page's URL): drops the
 * parameters, so reloading the page doesn't repeat it, and says how it went (`cancelled` says nothing: nothing changed).
 * After a link it first drops the session's cached access, then waits for the page's loaders, so the new Telegram ID
 * or Socio card shows at once: a search-only navigation may reload them in the background.
 */
export function useLinkReturn(search: LinkReturnSearch, clearSearch: () => Promise<void>) {
  const refresh = useServerFn(refreshMyAccess)
  const router = useRouter()
  const handled = useRef(false)
  const { link, linked, link_error: linkError } = search

  useEffect(() => {
    if (handled.current || (!linked && !linkError)) return
    handled.current = true
    void (async () => {
      if (linked)
        try {
          await refresh()
        } catch (error) {
          console.error(error)
        }
      try {
        await clearSearch()
        if (linked) await router.invalidate({ sync: true })
      } catch (error) {
        console.error(error)
      }
      if (linked) {
        // Auth says it's linked: a failed reload isn't a failed link, so the toast says so either way.
        appToast.success(`${LINK_METHOD_LABEL[linked]} linked.`)
        return
      }
      const message = linkErrorMessage(linkError ?? "", link)
      if (message) appToast.error(message)
    })()
  }, [link, linked, linkError, clearSearch, refresh, router])
}
