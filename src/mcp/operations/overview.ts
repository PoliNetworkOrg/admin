import {
  getOverviewArea,
  getOverviewCounts,
  getTelegramUserHistory,
  overviewAreaInput,
} from "@/features/dashboard/overview.functions"

import { read } from "../operation"

export const overviewOperations = [
  read("overview.counts.get", getOverviewCounts, {
    guard: "adminMiddleware",
    description:
      "The Overview's counts: Telegram groups, Telegram users, open link reports and active grants. A count is absent without its read permission and null when its source failed.",
  }),
  read("overview.area.get", getOverviewArea, {
    guard: "adminMiddleware",
    input: overviewAreaInput,
    description:
      "One area's headline number and small chart, as on its Overview card: totals only, no names. `key` is the area's own total (volunteers, active soci, associations, groups); `trend`, for people and telegram, is the volunteers or the groups at the end of each month. Status forbidden without its read permission.",
  }),
  read("overview.telegramUsers.history", getTelegramUserHistory, {
    guard: "adminMiddleware",
    description:
      "New Telegram users per day (Europe/Rome dates), for the Overview chart. Status forbidden without tg:users:read, unavailable when the backend can't serve it.",
  }),
]
