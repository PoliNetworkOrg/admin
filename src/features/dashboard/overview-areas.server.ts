import { portalApi, portalEventsApi } from "@/features/association-portal/portal.api.server"
import { areaLabel } from "@/features/audit-log/audit-labels"
import { teamName } from "@/features/people/people-format"
import { peopleApi } from "@/features/people/people.api.server"
import { projectPortalApi } from "@/features/project-portal/project-portal.api.server"
import { STATE_LABELS } from "@/features/regulations/regulations-format"
import { regulationsApi } from "@/features/regulations/regulations.api.server"
import { sociApi } from "@/features/soci/soci.api.server"
import { lastMonths } from "@/lib/calendar"
import { shortMonth } from "@/lib/format"
import type { BackendClient } from "@/server/backend.server"
import { hasPermission, type Permission } from "@/server/permissions"

import {
  type AreaSummary,
  associationsSummary,
  auditSummary,
  CHART_DAYS,
  esignSummary,
  groupsSummary,
  messagesSummary,
  type MonthCounts,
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

const MONTHS = 12

/** A figure's months are an extra: without them its card and total still show. A year ago is where they start from. */
async function trend(load: (input: { months: number }) => Promise<MonthCounts>) {
  try {
    return await load({ months: MONTHS + 1 })
  } catch (error) {
    console.error(error)
    return undefined
  }
}

/**
 * The best chart the user may read: the messages by day, or the new users by month before the backend has counted any,
 * or the groups by visibility, which every admin reads.
 */
async function telegramSummary({ backend, permissions }: Context) {
  if (hasPermission(permissions, "tg:messages:read")) {
    const messages = messagesSummary(await backend.tg.messages.history.query({ days: CHART_DAYS + 2 }))
    if (messages) return messages
  }
  return hasPermission(permissions, "tg:users:read")
    ? telegramUsersSummary(await loadCreationHistory(backend), lastMonths(new Date(), MONTHS))
    : groupsSummary(await backend.tg.groups.visibility.query())
}

// Every number comes from a procedure that counts in the backend: no loader reads a list to count it.
const LOADERS = {
  people: {
    permissions: ["people:read"],
    load: async (context) => {
      const api = await peopleApi(context)
      const [counts, volunteers] = await Promise.all([api.countPeople(), trend(api.volunteersByMonth)])
      return peopleSummary(counts, teamName, volunteers)
    },
  },
  soci: {
    permissions: ["soci:read"],
    load: async (context) => {
      const api = await sociApi(context)
      return sociSummary(...(await Promise.all([api.countActive(), api.fees.totals()])))
    },
  },
  associations: {
    load: async (context) => {
      const [{ count }, events] = await Promise.all([
        portalApi(context).count(),
        // The events of every association are the approvers'.
        hasPermission(context.permissions, "associations:review")
          ? portalEventsApi(context).approvedByMonth({ months: MONTHS, ahead: 2 })
          : null,
      ])
      return associationsSummary(count, events, new Date())
    },
  },
  projects: { load: async (context) => projectsSummary(await projectPortalApi(context).counts()) },
  telegram: {
    load: async (context) => {
      const [summary, groups] = await Promise.all([
        telegramSummary(context),
        trend((input) => context.backend.tg.groups.history.query(input)),
      ])
      return { ...summary, trend: groups }
    },
  },
  esign: {
    permissions: ["esign:sign"],
    load: async ({ backend, permissions }) => {
      const { months } = await backend.esign.requests.history.query({
        scope: hasPermission(permissions, "esign:requests:manage") ? "all" : "mine",
        status: ["completed"],
        months: MONTHS,
      })
      return esignSummary(months)
    },
  },
  regulations: {
    load: async (context) =>
      regulationsSummary(await (await regulationsApi(context)).countDrafts(), (state) => STATE_LABELS[state]),
  },
  reports: {
    permissions: ["web:reports:manage"],
    load: async ({ backend }) =>
      reportsSummary(await backend.web.reports.history.query({ months: MONTHS }), shortMonth),
  },
  whatsapp: { load: async ({ backend }) => groupsSummary(await backend.wa.groups.visibility.query()) },
  web: {
    load: async ({ backend }) => {
      const { projects, faqs, documents, labels } = await backend.web.contentCounts.query()
      return totalsSummary(
        [
          { label: "Projects", value: projects },
          { label: "FAQs", value: faqs },
          { label: "Documents", value: documents },
          { label: "Labels", value: labels },
        ],
        "projects on the website"
      )
    },
  },
  m365: {
    permissions: ["azure:members:read", "azure:groups:read"],
    load: async ({ backend, permissions }) => {
      const [members, groups] = await Promise.all([
        hasPermission(permissions, "azure:members:read") ? backend.azure.members.counts.query() : null,
        hasPermission(permissions, "azure:groups:read") ? backend.azure.groups.count.query() : null,
      ])
      return totalsSummary(
        [
          members && { label: "Accounts", value: members.accounts },
          members && { label: "With a licence", value: members.licensed },
          groups && { label: "Groups", value: groups.count },
        ],
        "accounts"
      )
    },
  },
  audit: {
    permissions: ["audit:read"],
    load: async ({ backend }) =>
      auditSummary(await backend.audit.activity.query({ days: CHART_DAYS }), areaLabel, new Date()),
  },
} satisfies Record<OverviewArea, Loader>

/** An area's numbers; null without the permission to read them. */
export async function loadOverviewArea(area: OverviewArea, context: Context): Promise<AreaSummary | null> {
  const { permissions, load }: Loader = LOADERS[area]
  if (permissions && !permissions.some((permission) => hasPermission(context.permissions, permission))) return null
  return load(context)
}
