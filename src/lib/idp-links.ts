import { z } from "zod"

/** The login methods PoliNetwork Auth's `/link` links: Telegram, PoliNetwork APS (Microsoft Entra) and Google. */
export const LINK_METHODS = ["telegram", "pn-entra", "google"] as const
export type LinkMethod = (typeof LINK_METHODS)[number]

export const LINK_METHOD_LABEL = {
  telegram: "Telegram",
  "pn-entra": "PoliNetwork APS",
  google: "Google",
} satisfies Record<LinkMethod, string>

/** PoliNetwork Auth's pages the dashboard sends people to, and what `/link` needs to send them back. */
export type IdpLinks = {
  /** The account page: profile, passkeys and sessions. */
  accountUrl: string
  /** `/link` (PoliNetworkOrg/auth#99). */
  linkUrl: string
  clientId: string
  /** `return_to` must be on the origin of one of the client's redirect URIs: the dashboard's. */
  appOrigin: string
}

/**
 * PoliNetwork Auth's `/link` for one method, coming back to `returnPath` with `linked=<method>` or `link_error=<code>`.
 * Auth asks before linking anything, and ignores a `return_to` it doesn't trust.
 */
export function linkMethodUrl(links: IdpLinks, method: LinkMethod, returnPath: `/${string}`) {
  // A dashboard path only: `//host` would leave the origin.
  if (returnPath.startsWith("//")) throw new Error(`Not a dashboard path: ${returnPath}`)
  const url = new URL(links.linkUrl)
  url.searchParams.set("method", method)
  url.searchParams.set("client_id", links.clientId)
  url.searchParams.set("return_to", new URL(returnPath, links.appOrigin).href)
  return url.href
}

/** Auth's codes are snake_case words: anything else isn't one of them. */
const LINK_ERROR_CODE = z.string().regex(/^[a-z_]{1,64}$/)

/** What PoliNetwork Auth adds to `return_to`. Anything else is dropped, as a link from elsewhere may carry it. */
export const linkReturnSearchSchema = z.object({
  linked: z
    .unknown()
    .transform((value) => LINK_METHODS.find((method) => method === value))
    .optional(),
  link_error: z
    .unknown()
    .transform((value) => LINK_ERROR_CODE.safeParse(value).data)
    .optional(),
})
export type LinkReturnSearch = z.infer<typeof linkReturnSearchSchema>

/**
 * The message for a `link_error` code (PoliNetwork Auth's service integration guide, "Ask someone to link a login
 * method"); `null` for `cancelled`, which changed nothing and needs no error.
 */
export function linkErrorMessage(code: string): string | null {
  switch (code) {
    case "cancelled":
      return null
    case "account_in_use":
      return "Couldn't link it: that login already belongs to another PoliNetwork account, and the two couldn't be merged. Ask IT for help."
    case "unavailable":
      return "Couldn't link it: PoliNetwork Auth can't link this kind of login right now. Try again later."
    default:
      return "Couldn't link it. Try again."
  }
}
