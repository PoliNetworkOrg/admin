import { env } from "@/env"
import type { ApiInput, ApiOutput } from "@/lib/api/types"
import { createBackendClient } from "@/server/backend.server"

type In = ApiInput
type Out = ApiOutput

/** The backend's procedures on Telegram and WhatsApp groups, their labels, short links and link reports. */
export type GroupsApi = {
  telegram: () => Promise<Out["tg"]["groups"]["getAll"]>
  hideTelegram: (input: In["tg"]["groups"]["setHide"]) => Promise<Out["tg"]["groups"]["setHide"]>
  leaveTelegram: (input: In["tg"]["groups"]["leaveChat"]) => Promise<Out["tg"]["groups"]["leaveChat"]>
  whatsapp: () => Promise<Out["wa"]["groups"]["getAll"]>
  whatsappById: (input: In["wa"]["groups"]["getById"]) => Promise<Out["wa"]["groups"]["getById"]>
  addWhatsapp: (input: In["wa"]["groups"]["add"]) => Promise<Out["wa"]["groups"]["add"]>
  editWhatsapp: (input: In["wa"]["groups"]["modify"]) => Promise<Out["wa"]["groups"]["modify"] | undefined>
  deleteWhatsapp: (input: In["wa"]["groups"]["delete"]) => Promise<Out["wa"]["groups"]["delete"]>
  hideWhatsapp: (input: In["wa"]["groups"]["setHide"]) => Promise<Out["wa"]["groups"]["setHide"]>
  withLabels: () => Promise<Out["groups"]["search"]["getAll"]>
  byJoinCode: (input: In["groups"]["search"]["getByJoinCode"]) => Promise<Out["groups"]["search"]["getByJoinCode"]>
  shortLinks: () => Promise<Out["groups"]["shortLinks"]["status"]>
  labels: () => Promise<Out["groups"]["labels"]["getAll"]>
  tag: (input: In["groups"]["labels"]["tagGroup"]) => Promise<Out["groups"]["labels"]["tagGroup"]>
  untag: (input: In["groups"]["labels"]["untagGroup"]) => Promise<Out["groups"]["labels"]["untagGroup"]>
  reports: (input: In["web"]["reports"]["list"]) => Promise<Out["web"]["reports"]["list"]>
  openReports: () => Promise<Out["web"]["reports"]["pendingCount"]>
  resolveReports: (input: In["web"]["reports"]["resolve"]) => Promise<Out["web"]["reports"]["resolve"]>
  dismissReports: (input: In["web"]["reports"]["dismiss"]) => Promise<Out["web"]["reports"]["dismiss"]>
}

function backendGroupsApi(accessToken: string | null): GroupsApi {
  const { tg, wa, groups, web } = createBackendClient(accessToken)
  return {
    telegram: () => tg.groups.getAll.query(),
    hideTelegram: (input) => tg.groups.setHide.mutate(input),
    leaveTelegram: (input) => tg.groups.leaveChat.mutate(input),
    whatsapp: () => wa.groups.getAll.query(),
    whatsappById: (input) => wa.groups.getById.query(input),
    addWhatsapp: (input) => wa.groups.add.mutate(input),
    editWhatsapp: (input) => wa.groups.modify.mutate(input),
    deleteWhatsapp: (input) => wa.groups.delete.mutate(input),
    hideWhatsapp: (input) => wa.groups.setHide.mutate(input),
    withLabels: () => groups.search.getAll.query(),
    byJoinCode: (input) => groups.search.getByJoinCode.query(input),
    shortLinks: () => groups.shortLinks.status.query(),
    labels: () => groups.labels.getAll.query(),
    tag: (input) => groups.labels.tagGroup.mutate(input),
    untag: (input) => groups.labels.untagGroup.mutate(input),
    reports: (input) => web.reports.list.query(input),
    openReports: () => web.reports.pendingCount.query(),
    resolveReports: (input) => web.reports.resolve.mutate(input),
    dismissReports: (input) => web.reports.dismiss.mutate(input),
  }
}

type GroupsContext = { agentMode: boolean; session: { accessToken: string | null } }

/**
 * The groups API for this request: in-memory samples in agent mode without a token, the backend otherwise (agent mode
 * with `AGENT_BACKEND_TOKEN` included).
 */
export async function groupsApi(context: GroupsContext): Promise<GroupsApi> {
  if (import.meta.env.DEV && context.agentMode && context.session.accessToken === null) {
    const { sampleGroupsApi } = await import("./groups.fake.server")
    return sampleGroupsApi(env.AGENT_SHORT_LINKS)
  }
  return backendGroupsApi(context.session.accessToken)
}
