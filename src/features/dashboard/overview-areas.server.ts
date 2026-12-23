import { portalApi, portalEventsApi } from "@/features/association-portal/portal.api.server"
import { teamName } from "@/features/people/people-format"
import { peopleApi } from "@/features/people/people.api.server"
import { projectPortalApi } from "@/features/project-portal/project-portal.api.server"
import { STATE_LABELS } from "@/features/regulations/regulations-format"
import { regulationsApi } from "@/features/regulations/regulations.api.server"
import { sociApi } from "@/features/soci/soci.api.server"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission, type Permission } from "@/server/permissions"

import {
  type AreaSummary,
  associationsSummary,
  esignSummary,
  groupsSummary,
  type OverviewArea,
  peopleSummary,
  projectsSummary,
  regulationsSummary,
  reportsSummary,
  sociSummary,
  telegramUsersSummary,
  totalsSummary,
} from "./overview-areas"
import { loadCreationHistory } from "./user-history.server"

type Context = Parameters<typeof portalApi>[0] &
  Parameters<typeof peopleApi>[0] &
  Parameters<typeof sociApi>[0] &
  Parameters<typeof regulationsApi>[0] & { backend: BackendClient; permissions: readonly string[] }

type Loader = {
  /** Any one of them opens the card's numbers, besides `admin:access`. */
  permissions?: readonly Permission[]
  load: (context: Context) => Promise<AreaSummary>
}

const LOADERS = {
  people: {
    permissions: ["people:read"],
    load: async (context) => peopleSummary(await (await peopleApi(context)).listPeople(), teamName),
  },
  soci: {
    permissions: ["soci:read"],
    load: async (context) => {
      const api = await sociApi(context)
      return sociSummary(...(await Promise.all([api.list(), api.fees.list({})])))
    },
  },
  associations: {
    load: async (context) => {
      const [directory, events] = await Promise.all([
        portalApi(context).directory(),
        // The events of every association are the approvers'.
        hasPermission(context.permissions, "associations:review") ? portalEventsApi(context).queue({}) : null,
      ])
      return associationsSummary(directory.length, events, new Date())
    },
  },
  projects: { load: async (context) => projectsSummary(await projectPortalApi(context).directory()) },
  telegram: {
    // Without the users, the groups, which every admin reads.
    load: async ({ backend, permissions }) =>
      hasPermission(permissions, "tg:users:read")
        ? telegramUsersSummary(await loadCreationHistory(backend), new Date())
        : groupsSummary(await backend.tg.groups.getAll.query()),
  },
  esign: {
    permissions: ["esign:sign"],
    load: async ({ backend, permissions }) =>
      esignSummary(
        await backend.esign.requests.list.query({
          scope: hasPermission(permissions, "esign:requests:manage") ? "all" : "mine",
          status: ["completed"],
        }),
        new Date()
      ),
  },
  regulations: {
    load: async (context) =>
      regulationsSummary(
        await (await regulationsApi(context)).listDrafts({ includeClosed: false }),
        (state) => STATE_LABELS[state]
      ),
  },
  reports: {
    permissions: ["web:reports:manage"],
    load: async ({ backend }) => reportsSummary(await backend.web.reports.list.query({}), new Date()),
  },
  whatsapp: { load: async ({ backend }) => groupsSummary(await backend.wa.groups.getAll.query()) },
  web: {
    load: async ({ backend }) => {
      const [projects, faqs, documents, labels] = await Promise.all([
        backend.web.projects.getAllProjects.query(),
        backend.web.faqs.getAllFaqs.query(),
        backend.web.documents.getAdminCatalog.query(),
        backend.groups.labels.getAll.query(),
      ])
      return totalsSummary(
        [
          { label: "Projects", value: projects.length },
          { label: "FAQs", value: faqs.reduce((total, category) => total + category.faqs.length, 0) },
          { label: "Documents", value: documents.reduce((total, category) => total + category.documents.length, 0) },
          { label: "Labels", value: labels.length },
        ],
        "projects on the website"
      )
    },
  },
  m365: {
    permissions: ["azure:members:read", "azure:groups:read"],
    load: async ({ backend, permissions }) => {
      const [members, groups] = await Promise.all([
        hasPermission(permissions, "azure:members:read") ? backend.azure.members.getAll.query() : null,
        hasPermission(permissions, "azure:groups:read") ? backend.azure.groups.getAll.query() : null,
      ])
      return totalsSummary(
        [
          members && { label: "Accounts", value: members.length },
          members && {
            label: "With a licence",
            value: members.filter((member) => member.assignedLicensesIds.length > 0).length,
          },
          groups && { label: "Groups", value: groups.length },
        ],
        "accounts"
      )
    },
  },
  audit: {
    permissions: ["audit:read"],
    load: async ({ backend }) => {
      const { events } = await backend.audit.list.query({ limit: 3, outcome: "success" })
      return {
        figure: null,
        caption: "Latest changes",
        chart: {
          kind: "changes",
          changes: events.map(({ id, action, createdAt }) => ({ id, action, at: createdAt.toISOString() })),
        },
      }
    },
  },
} satisfies Record<OverviewArea, Loader>

/** An area's numbers; null without the permission to read them. */
export async function loadOverviewArea(area: OverviewArea, context: Context): Promise<AreaSummary | null> {
  const { permissions, load }: Loader = LOADERS[area]
  if (permissions && !permissions.some((permission) => hasPermission(context.permissions, permission))) return null
  return load(context)
}
