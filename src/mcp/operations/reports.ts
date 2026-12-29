import {
  dismissGroupLinkReport,
  getPendingGroupLinkReports,
  getPendingGroupLinkReportsCount,
  getResolvedGroupLinkReports,
  groupLinkReportIdsInput,
  resolveGroupLinkReport,
} from "@/features/group-link-reports/reports.functions"

import { destructive, read } from "../operation"

export const reportsOperations = [
  read("reports.links.listOpen", getPendingGroupLinkReports, {
    guard: "adminMiddleware",
    description:
      "Open reports from the website: broken Telegram or WhatsApp group links and missing groups. inviteLink is the invite the reported link led to at the time. The backend requires web:reports:manage.",
  }),
  read("reports.links.openCount", getPendingGroupLinkReportsCount, {
    guard: "adminMiddleware",
    description: "How many group link reports are open. The backend requires web:reports:manage.",
  }),
  read("reports.links.listClosed", getResolvedGroupLinkReports, {
    guard: "adminMiddleware",
    description: 'Closed group link reports: resolved, or dismissed ("Not an issue" in the dashboard).',
  }),
  destructive("reports.links.resolve", resolveGroupLinkReport, {
    guard: "reportsManageMiddleware",
    input: groupLinkReportIdsInput,
    description:
      "Mark reports resolved once the link or group is fixed: it changes no link, so first give a WhatsApp group its new one with whatsapp.groups.edit (ids from reports.links.listOpen; pass every report of the same group). They can't be reopened.",
  }),
  destructive("reports.links.dismiss", dismissGroupLinkReport, {
    guard: "reportsManageMiddleware",
    input: groupLinkReportIdsInput,
    description: "Close reports as not an issue (ids from reports.links.listOpen). They can't be reopened.",
  }),
]
