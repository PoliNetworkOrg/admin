/** A malformed escape can fail while the HTTP adapter is still decoding the path. */
export function malformedAssociationPath(pathname: string) {
  if (!pathname.startsWith("/dashboard/associations/")) return false
  try {
    return decodeURIComponent(pathname).includes("\u0000")
  } catch (error) {
    console.error(error)
    return true
  }
}
