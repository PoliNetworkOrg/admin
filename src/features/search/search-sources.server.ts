import { portalApi, portalEventsApi } from "@/features/association-portal/portal.api.server"
import { allPosts } from "@/features/blog/all-posts"
import { blogApi } from "@/features/blog/blog.api.server"
import { type GroupsApi, groupsApi } from "@/features/groups/groups.api.server"
import { peopleApi } from "@/features/people/people.api.server"
import { projectPortalApi } from "@/features/project-portal/project-portal.api.server"
import { regulationsApi } from "@/features/regulations/regulations.api.server"
import { sociApi } from "@/features/soci/soci.api.server"
import { loadTelegramUsers } from "@/features/telegram/users-cache.server"
import type { GroupWithLabels } from "@/lib/api/types"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission } from "@/server/permissions"

import type { SearchDoc, SearchSource } from "./search-doc"
import {
  associationDocs,
  draftDocs,
  eventDocs,
  faqDocs,
  grantDocs,
  labelDocs,
  m365AccountDocs,
  m365GroupDocs,
  packUsers,
  peopleDocs,
  postDocs,
  projectDocs,
  projectRequestDocs,
  regulationDocs,
  reportDocs,
  signatureDocs,
  sociDocs,
  telegramGroupDocs,
  webDocumentDocs,
  whatsappGroupDocs,
} from "./search-docs"
import type { SourceKindId } from "./search-kinds"

type Context = Parameters<typeof portalApi>[0] &
  Parameters<typeof peopleApi>[0] &
  Parameters<typeof groupsApi>[0] &
  Parameters<typeof sociApi>[0] &
  Parameters<typeof regulationsApi>[0] &
  Parameters<typeof blogApi>[0] & { backend: BackendClient; permissions: readonly string[] }

/** Labels only add ways to find a group: without them the groups are still found by title. */
async function groupsWithLabels(api: GroupsApi): Promise<GroupWithLabels[]> {
  try {
    return await api.withLabels()
  } catch (error) {
    console.error(error)
    return []
  }
}

const SOURCES = {
  people: async (context) => peopleDocs(await (await peopleApi(context)).listPeople()),
  soci: async (context) => sociDocs((await (await sociApi(context)).list()).members),
  "m365-accounts": async ({ backend }) => m365AccountDocs(await backend.azure.members.getAll.query()),
  "telegram-groups": async (context) => {
    const api = await groupsApi(context)
    return telegramGroupDocs(...(await Promise.all([api.telegram(), groupsWithLabels(api)])))
  },
  "whatsapp-groups": async (context) => {
    const api = await groupsApi(context)
    return whatsappGroupDocs(...(await Promise.all([api.whatsapp(), groupsWithLabels(api)])))
  },
  "m365-groups": async ({ backend }) => m365GroupDocs(await backend.azure.groups.getAll.query()),
  associations: async (context) => associationDocs(await portalApi(context).directory()),
  events: async (context) => eventDocs(await portalEventsApi(context).queue({})),
  projects: async (context) => projectDocs(await projectPortalApi(context).directory()),
  "project-requests": async (context) => projectRequestDocs(await projectPortalApi(context).reviewList(undefined)),
  regulations: async (context) => regulationDocs(await (await regulationsApi(context)).listDocuments()),
  // Whoever has no `regulations:read` gets the drafts they are assigned to: the backend decides.
  drafts: async (context) => draftDocs(await (await regulationsApi(context)).listDrafts({ includeClosed: true })),
  signatures: async ({ backend, permissions }) =>
    signatureDocs(
      await backend.esign.requests.list.query({
        scope: hasPermission(permissions, "esign:requests:manage") ? "all" : "mine",
      })
    ),
  posts: async (context) => postDocs(await allPosts(await blogApi(context))),
  "web-documents": async ({ backend }) => webDocumentDocs(await backend.web.documents.getAdminCatalog.query()),
  faqs: async ({ backend }) => faqDocs(await backend.web.faqs.getAllFaqs.query()),
  labels: async (context) => labelDocs(await (await groupsApi(context)).labels()),
  // Without statuses the backend lists only the pending ones, not the history.
  reports: async (context) =>
    reportDocs(await (await groupsApi(context)).reports({ statuses: ["pending", "resolved", "dismissed"] })),
  grants: async ({ backend }) => {
    const [ongoing, scheduled] = await Promise.all([
      backend.tg.grants.getOngoing.query(),
      backend.tg.grants.getScheduled.query(),
    ])
    return grantDocs(ongoing.grants, scheduled.grants)
  },
} satisfies Record<Exclude<SourceKindId, "telegram-users">, (context: Context) => Promise<SearchDoc[]>>

/** One kind's results, already allowed: `getSearchSource` checks the permission first. */
export async function loadSearchSource(kind: SourceKindId, context: Context): Promise<SearchSource> {
  if (kind === "telegram-users") {
    const { users, age } = await loadTelegramUsers(context)
    return { status: "ok", users: JSON.stringify(packUsers(users)), age }
  }
  return { status: "ok", docs: JSON.stringify(await SOURCES[kind](context)) }
}
