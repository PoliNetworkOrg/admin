import type { MyProjectRequest, ProjectDetail } from "./project-portal.contract"

/**
 * The project the page shows next to the viewer's claim, which is read after it (`request`, null when it could not be).
 * A claim decided in between contradicts the project already read, which still has it open and says nothing of the new
 * owner: `reread` then reads the project once more. Whether the viewer may claim again is the project's to say, never
 * the claim's.
 */
export async function projectAfterClaim<T extends Pick<ProjectDetail, "openClaim"> | null>(
  project: T,
  request: Pick<MyProjectRequest, "status"> | null,
  reread: () => Promise<T>
): Promise<T> {
  return project?.openClaim && request && request.status !== "submitted" ? reread() : project
}

/**
 * Owners and open invitations together hold at most `MAX_PROJECT_OWNERS` places, as the backend counts them; `invites`
 * is null when they could not be read.
 */
export const placesTaken = (owners: number, invites: readonly unknown[] | null) => owners + (invites?.length ?? 0)
