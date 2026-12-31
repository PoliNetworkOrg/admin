import { uploadPortalPoster } from "@/features/association-portal/event.functions"
import { LOGO_MAX_BYTES, POSTER_MAX_BYTES } from "@/features/association-portal/portal.contract"
import { uploadPortalLogo } from "@/features/association-portal/portal.functions"
import { uploadPromotionPoster } from "@/features/association-portal/promotion.functions"
import { uploadPostImage } from "@/features/blog/blog.functions"
import { MAX_POST_IMAGE_BYTES } from "@/features/blog/post-image"
import { addDocumentVersion } from "@/features/documents/documents.functions"
import { MAX_DOCUMENT_FILE_BYTES } from "@/features/documents/documents.validation"
import { MAX_PDF_BYTES, uploadEsignDocument } from "@/features/esign/requests.functions"
import { createGuide } from "@/features/guides/guides.functions"
import { MAX_GUIDE_BYTES } from "@/features/guides/guides.validation"
import { uploadProjectLogo } from "@/features/project-portal/project-portal.functions"
import { MAX_PROJECT_LOGO_BYTES } from "@/features/project-portal/project-portal.types"
import { PROJECT_LOGO_MAX_SIZE } from "@/features/projects/projects.constants"
import { createProject, editProject } from "@/features/projects/projects.functions"
import { uploadRegulationDocument, uploadRegulationVersion } from "@/features/regulations/regulations-manage.functions"
import { applyMerge } from "@/features/regulations/regulations-write.functions"
import { MAX_UPLOAD_BYTES } from "@/features/regulations/regulations.types"
import { MAX_RECEIPT_BYTES } from "@/features/soci/soci-fees"
import { uploadMyReceipt } from "@/features/soci/soci-self.functions"

import { loadAccess } from "./auth.server"
import { createBackendClient } from "./backend.server"
import { canWritePosts, hasPermission } from "./permissions"
import type { BodyLimit } from "./server-function-gate"

/** JSON inputs: most take a few short fields, and the longest single text is 100,000 characters. */
const DEFAULT_LIMIT: BodyLimit = { bytes: 1024 * 1024, message: "The request is too large." }

/** Room for the multipart headers and the small fields sent with the file. */
const FORM = 16 * 1024
/** The project forms also carry the title and both descriptions (5,000 characters each). */
const PROJECT_FORM = 64 * 1024

/** What `postsWriteMiddleware` asks, before a whole image is read. */
const writesPosts: BodyLimit["allowed"] = async (session) => {
  const access = await loadAccess(session, createBackendClient(session.accessToken))
  if (access.status !== "authorized") return false
  return hasPermission(access.permissions, "admin:access") && canWritePosts(access.permissions)
}

/**
 * Every POST server function that takes `FormData`, with the most its form may send: the framework buffers the whole
 * body before the validator can refuse it. Any other POST server function takes `DEFAULT_LIMIT`, except the ones listed
 * at the end, whose JSON can be larger.
 * `tests/server-function-gate.test.mjs` requires an entry for each function that takes `FormData`.
 */
const BODY_LIMITS: ReadonlyArray<readonly [{ url: string }, BodyLimit]> = [
  [
    uploadPostImage,
    { bytes: MAX_POST_IMAGE_BYTES + FORM, message: "L’immagine supera i 10 MB.", allowed: writesPosts },
  ],
  [uploadEsignDocument, { bytes: MAX_PDF_BYTES + FORM, message: "The PDF is larger than 30 MB" }],
  [uploadRegulationDocument, { bytes: MAX_UPLOAD_BYTES + FORM, message: "Il PDF supera i 20 MB." }],
  [uploadRegulationVersion, { bytes: MAX_UPLOAD_BYTES + FORM, message: "Il PDF supera i 20 MB." }],
  [uploadMyReceipt, { bytes: MAX_RECEIPT_BYTES + FORM, message: "The file is larger than 10 MB." }],
  [addDocumentVersion, { bytes: MAX_DOCUMENT_FILE_BYTES + FORM, message: "Choose a PDF file no larger than 10 MB." }],
  [uploadPortalPoster, { bytes: POSTER_MAX_BYTES + FORM, message: "La locandina non può superare 5 MB" }],
  [uploadPromotionPoster, { bytes: POSTER_MAX_BYTES + FORM, message: "La locandina non può superare 5 MB" }],
  [createGuide, { bytes: MAX_GUIDE_BYTES + FORM, message: "Choose a PDF file no larger than 2 MB." }],
  [uploadPortalLogo, { bytes: LOGO_MAX_BYTES + FORM, message: "Il logo non può superare 1 MB" }],
  [uploadProjectLogo, { bytes: MAX_PROJECT_LOGO_BYTES + FORM, message: "Il logo non può superare 1 MiB" }],
  [createProject, { bytes: PROJECT_LOGO_MAX_SIZE + PROJECT_FORM, message: "The logo must be no larger than 1 MB." }],
  [editProject, { bytes: PROJECT_LOGO_MAX_SIZE + PROJECT_FORM, message: "The logo must be no larger than 1 MB." }],
  // One text of up to 100,000 characters per conflict, all in one call: a merge cannot be sent in parts. The longest
  // document's sources are 75 KB.
  [applyMerge, { bytes: 4 * 1024 * 1024, message: "Le risoluzioni dei conflitti non possono superare i 4 MB." }],
]

/** The limit for the server function a request's path calls (`/_serverFn/<id>`, possibly followed by more). */
export function serverFunctionBodyLimit(pathname: string): BodyLimit {
  for (const [serverFunction, limit] of BODY_LIMITS) {
    const path = new URL(serverFunction.url, "http://localhost").pathname
    if (pathname === path || pathname.startsWith(`${path}/`)) return limit
  }
  return DEFAULT_LIMIT
}
