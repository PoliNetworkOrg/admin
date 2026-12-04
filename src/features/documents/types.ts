import type { ApiOutput } from "@/lib/api/types"

export type DocumentCategory = ApiOutput["web"]["documents"]["getAdminCatalog"][number]
export type WebDocument = DocumentCategory["documents"][number]
/** Newest first: the first is the version the website links. */
export type DocumentVersion = WebDocument["versions"][number]

/**
 * The "Non pubblicati" category: its documents stay in force and open from their link (a form's privacy notice), but
 * the website does not list them. Read loosely, as the published SDK predates `listed`: absent means listed.
 */
export function isUnlisted(category: DocumentCategory) {
  return "listed" in category && category.listed === false
}
