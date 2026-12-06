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
 * The return also carries `link=<method>`, which Auth leaves as it is, so an error can name what failed. Auth asks
 * before linking anything, and ignores a `return_to` it doesn't trust.
 */
export function linkMethodUrl(links: IdpLinks, method: LinkMethod, returnPath: `/${string}`) {
  const returnTo = new URL(returnPath, links.appOrigin)
  // A dashboard path only: `//host` or `/\host` would leave the origin.
  if (returnTo.origin !== new URL(links.appOrigin).origin) throw new Error(`Not a dashboard path: ${returnPath}`)
  returnTo.searchParams.set("link", method)
  const url = new URL(links.linkUrl)
  url.searchParams.set("method", method)
  url.searchParams.set("client_id", links.clientId)
  url.searchParams.set("return_to", returnTo.href)
  return url.href
}

/** Auth's codes are snake_case words: anything else isn't one of them. */
const LINK_ERROR_CODE = z.string().regex(/^[a-z_]{1,64}$/)

/** What PoliNetwork Auth adds to `return_to`. Anything else is dropped, as a link from elsewhere may carry it. */
const linkMethod = z
  .unknown()
  .transform((value) => LINK_METHODS.find((method) => method === value))
  .optional()

export const linkReturnSearchSchema = z.object({
  /** The method the dashboard asked for (`linkMethodUrl`), to name it in an error. */
  link: linkMethod,
  linked: linkMethod,
  link_error: z
    .unknown()
    .transform((value) => LINK_ERROR_CODE.safeParse(value).data)
    .optional(),
})
export type LinkReturnSearch = z.infer<typeof linkReturnSearchSchema>

/**
 * The message for a `link_error` code (PoliNetwork Auth's service integration guide, "Ask someone to link a login
 * method"), naming the method when the return says which; `null` for `cancelled`, which changed nothing.
 */
export function linkErrorMessage(code: string, method?: LinkMethod): string | null {
  const what = method ? LINK_METHOD_LABEL[method] : "it"
  switch (code) {
    case "cancelled":
      return null
    case "account_in_use":
      return `Couldn't link ${what}: that login already belongs to another PoliNetwork account, and the two couldn't be merged. Ask IT for help.`
    case "unavailable":
      return `Couldn't link ${what}: PoliNetwork Auth can't link this kind of login right now. Try again later.`
    default:
      return `Couldn't link ${what}. Try again.`
  }
}
