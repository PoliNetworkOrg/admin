import { z } from "zod"

import { env } from "@/env"
import { createUntypedBackendClient } from "@/server/backend.server"
import { agentPermissions } from "@/server/permissions"

import * as C from "./project-portal.contract"
import { fakeProjectPortalApi } from "./project-portal.fake.server"

type Context = {
  session: { accessToken: string | null; user: { sub: string; name: string; email: string } }
  agentMode: boolean
}
const projectResult = z.object({ projectId: z.number().int() })
const ownerResult = z.object({ projectId: z.number().int(), sub: z.string() })
const count = z.number().int()

/**
 * The backend's `web.projectPortal`, each response parsed with the contract. Agent mode without a backend token answers
 * from the fake (`AGENT_PROJECT_ROLE`).
 */
export function projectPortalApi(context: Context) {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakeProjectPortalApi(context.session.user, agentPermissions(env.AGENT_PERMISSIONS), env.AGENT_PROJECT_ROLE)
  const client = createUntypedBackendClient(context.session.accessToken)
  return {
    directory: async () => C.directorySchema.parse(await client.query("web.projectPortal.directory")),
    mine: async () => C.mineSchema.parse(await client.query("web.projectPortal.mine")),
    home: async () => C.homeSchema.parse(await client.query("web.projectPortal.home")),
    get: async (input: z.infer<typeof C.projectRefSchema>) =>
      C.projectDetailSchema.parse(await client.query("web.projectPortal.get", input)),
    request: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.requestDetailSchema.parse(await client.query("web.projectPortal.request", input)),
    supportContacts: async () =>
      C.projectSupportContactsSchema.parse(await client.query("web.projectPortal.supportContacts")),
    claim: async (input: z.infer<typeof C.claimSchema>) =>
      C.myRequestSchema.parse(await client.mutation("web.projectPortal.claim", input)),
    withdraw: async (input: z.infer<typeof C.withdrawSchema>) =>
      C.requestResultSchema.parse(await client.mutation("web.projectPortal.withdraw", input)),
    leave: async (input: z.infer<typeof C.projectRefSchema>) =>
      projectResult.parse(await client.mutation("web.projectPortal.leave", input)),
    saveCreation: async (input: z.input<typeof C.saveCreationSchema>) =>
      C.requestDetailSchema.parse(await client.mutation("web.projectPortal.saveCreation", input)),
    saveChange: async (input: z.input<typeof C.saveChangeSchema>) =>
      C.requestDetailSchema.parse(await client.mutation("web.projectPortal.saveChange", input)),
    submit: async (input: z.input<typeof C.submitSchema>) =>
      C.requestResultSchema.parse(await client.mutation("web.projectPortal.submit", input)),
    /** FormData `{ requestId, file, revision? }`: the backend checks the image and saves it in the draft at once. */
    uploadLogo: async (input: FormData) =>
      C.uploadLogoResultSchema.parse(await client.mutation("web.projectPortal.uploadLogo", input)),
    reviewList: async (input: z.infer<typeof C.reviewFilterSchema>) =>
      C.reviewListSchema.parse(await client.query("web.projectPortal.review.list", input)),
    reviewGet: async (input: z.infer<typeof C.requestRefSchema>) =>
      C.reviewDetailSchema.parse(await client.query("web.projectPortal.review.get", input)),
    approve: async (input: z.infer<typeof C.approveSchema>) =>
      C.requestResultSchema.parse(await client.mutation("web.projectPortal.review.approve", input)),
    reject: async (input: z.infer<typeof C.rejectSchema>) =>
      C.requestResultSchema.parse(await client.mutation("web.projectPortal.review.reject", input)),
    markDuplicate: async (input: z.infer<typeof C.markDuplicateSchema>) =>
      C.markDuplicateResultSchema.parse(await client.mutation("web.projectPortal.review.markDuplicate", input)),
    pendingCount: async () => count.parse(await client.query("web.projectPortal.review.pendingCount")),
    setSupportContacts: async (input: C.ProjectSupportContacts) =>
      C.projectSupportContactsSchema.parse(await client.mutation("web.projectPortal.review.setSupportContacts", input)),
    owners: async (input: z.infer<typeof C.projectRefSchema>) =>
      z.array(C.reviewOwnerSchema).parse(await client.query("web.projectPortal.owners.list", input)),
    addOwner: async (input: z.infer<typeof C.addOwnerSchema>) =>
      ownerResult.parse(await client.mutation("web.projectPortal.owners.add", input)),
    removeOwner: async (input: z.infer<typeof C.removeOwnerSchema>) =>
      ownerResult.parse(await client.mutation("web.projectPortal.owners.remove", input)),
    invitation: async (input: z.infer<typeof C.invitationRefSchema>) =>
      C.invitationSchema.parse(await client.query("web.projectPortal.invitation", input)),
    invites: async (input: z.infer<typeof C.projectRefSchema>) =>
      z.array(C.projectInviteSchema).parse(await client.query("web.projectPortal.invites.list", input)),
    invite: async (input: z.infer<typeof C.createInviteSchema>) =>
      C.projectInviteSchema.parse(await client.mutation("web.projectPortal.invites.create", input)),
    revokeInvite: async (input: z.infer<typeof C.inviteRefSchema>) =>
      C.revokeInviteResultSchema.parse(await client.mutation("web.projectPortal.invites.revoke", input)),
    acceptInvite: async (input: z.input<typeof C.acceptInviteSchema>) =>
      C.acceptInviteResultSchema.parse(await client.mutation("web.projectPortal.invites.accept", input)),
  }
}
