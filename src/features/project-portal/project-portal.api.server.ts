import { env } from "@/env"
import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"
import { agentPermissions } from "@/server/permissions"

import { fakeProjectPortalApi } from "./project-portal.fake.server"

type Context = {
  session: { accessToken: string | null; user: { sub: string; name: string; email: string } }
  agentMode: boolean
}

type Input = ApiInput["web"]["projectPortal"]
type Output = ApiOutput["web"]["projectPortal"]

/** The backend's `web.projectPortal`, one method per procedure; the agent-mode fake implements the same. */
export type ProjectPortalApi = {
  directory: () => Promise<Output["directory"]>
  counts: () => Promise<Output["counts"]>
  mine: () => Promise<Output["mine"]>
  home: () => Promise<Output["home"]>
  get: (input: Input["get"]) => Promise<Output["get"]>
  request: (input: Input["request"]) => Promise<Output["request"]>
  supportContacts: () => Promise<Output["supportContacts"]>
  claim: (input: Input["claim"]) => Promise<Output["claim"]>
  withdraw: (input: Input["withdraw"]) => Promise<Output["withdraw"]>
  leave: (input: Input["leave"]) => Promise<Output["leave"]>
  saveCreation: (input: Input["saveCreation"]) => Promise<Output["saveCreation"]>
  saveChange: (input: Input["saveChange"]) => Promise<Output["saveChange"]>
  submit: (input: Input["submit"]) => Promise<Output["submit"]>
  /**
   * FormData `{ requestId, file, revision? }`: the backend checks the image and saves it in the draft at once.
   * `revision`: the draft's as the client read it (`STALE_REVISION` when it changed since).
   */
  uploadLogo: (input: Input["uploadLogo"]) => Promise<Output["uploadLogo"]>
  reviewList: (input: Input["review"]["list"]) => Promise<Output["review"]["list"]>
  reviewGet: (input: Input["review"]["get"]) => Promise<Output["review"]["get"]>
  approve: (input: Input["review"]["approve"]) => Promise<Output["review"]["approve"]>
  reject: (input: Input["review"]["reject"]) => Promise<Output["review"]["reject"]>
  /** `claim`: the one the request became, waiting for the IT Lead; null when the requester already manages the project. */
  markDuplicate: (input: Input["review"]["markDuplicate"]) => Promise<Output["review"]["markDuplicate"]>
  pendingCount: () => Promise<Output["review"]["pendingCount"]>
  setSupportContacts: (input: Input["review"]["setSupportContacts"]) => Promise<Output["review"]["setSupportContacts"]>
  owners: (input: Input["owners"]["list"]) => Promise<Output["owners"]["list"]>
  addOwner: (input: Input["owners"]["add"]) => Promise<Output["owners"]["add"]>
  removeOwner: (input: Input["owners"]["remove"]) => Promise<Output["owners"]["remove"]>
  invitation: (input: Input["invitation"]) => Promise<Output["invitation"]>
  invites: (input: Input["invites"]["list"]) => Promise<Output["invites"]["list"]>
  invite: (input: Input["invites"]["create"]) => Promise<Output["invites"]["create"]>
  revokeInvite: (input: Input["invites"]["revoke"]) => Promise<Output["invites"]["revoke"]>
  acceptInvite: (input: Input["invites"]["accept"]) => Promise<Output["invites"]["accept"]>
}

/** The typed client's procedures. Agent mode without a backend token answers from the fake (`AGENT_PROJECT_ROLE`). */
export function projectPortalApi(context: Context): ProjectPortalApi {
  if (context.agentMode && !env.AGENT_BACKEND_TOKEN)
    return fakeProjectPortalApi(context.session.user, agentPermissions(env.AGENT_PERMISSIONS), env.AGENT_PROJECT_ROLE)
  const portal = createBackendClient(context.session.accessToken).web.projectPortal
  return {
    directory: () => portal.directory.query(),
    counts: () => portal.counts.query(),
    mine: () => portal.mine.query(),
    home: () => portal.home.query(),
    get: (input) => portal.get.query(input),
    request: (input) => portal.request.query(input),
    supportContacts: () => portal.supportContacts.query(),
    claim: (input) => portal.claim.mutate(input),
    withdraw: (input) => portal.withdraw.mutate(input),
    leave: (input) => portal.leave.mutate(input),
    saveCreation: (input) => portal.saveCreation.mutate(input),
    saveChange: (input) => portal.saveChange.mutate(input),
    submit: (input) => portal.submit.mutate(input),
    uploadLogo: (input) => portal.uploadLogo.mutate(input),
    reviewList: (input) => portal.review.list.query(input),
    reviewGet: (input) => portal.review.get.query(input),
    approve: (input) => portal.review.approve.mutate(input),
    reject: (input) => portal.review.reject.mutate(input),
    markDuplicate: (input) => portal.review.markDuplicate.mutate(input),
    pendingCount: () => portal.review.pendingCount.query(),
    setSupportContacts: (input) => portal.review.setSupportContacts.mutate(input),
    owners: (input) => portal.owners.list.query(input),
    addOwner: (input) => portal.owners.add.mutate(input),
    removeOwner: (input) => portal.owners.remove.mutate(input),
    invitation: (input) => portal.invitation.query(input),
    invites: (input) => portal.invites.list.query(input),
    invite: (input) => portal.invites.create.mutate(input),
    revokeInvite: (input) => portal.invites.revoke.mutate(input),
    acceptInvite: (input) => portal.invites.accept.mutate(input),
  }
}
