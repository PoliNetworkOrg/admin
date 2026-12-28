import type { ApiOutput } from "@/lib/api/types"

export type DocumentCategory = ApiOutput["web"]["documents"]["getAdminCatalog"][number]
export type WebDocument = DocumentCategory["documents"][number]
/** Newest first: the first is the version the website links. */
export type DocumentVersion = WebDocument["versions"][number]

/**
 * The "Non pubblicati" category: its documents stay in force and open from their link (a form's privacy notice), but
 * the website does not list them.
 */
export function isUnlisted(category: Pick<DocumentCategory, "listed">) {
  return !category.listed
}
