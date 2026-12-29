import { dayOf } from "@/lib/calendar"

import type { SwitchesApi } from "./switches.api.server"
import type { Deletion, Switch } from "./types"

/**
 * Agent mode's stand-in for the backend's `switches.*` procedures, with the same refusals. State lives for the dev
 * server's lifetime. The samples cover what the page shows: on and off, deleting data, past its review date, waiting
 * for something, set by an environment variable, never changed. Names of people are fictional.
 */

type Sample = Omit<Switch, "reviewDue"> & {
  /** What turning it on would delete; "unavailable" when the count always fails. */
  deletion?: Deletion | "unavailable"
}

const SAMPLES: readonly Sample[] = [
  {
    name: "tg-dashboard-actions",
    title: "Telegram actions from Admin",
    description:
      "Lets moderators press a moderation card's buttons in Admin. Off, the cards stay visible and work in Telegram.",
    on: true,
    default: true,
    deletes: false,
    permanent: true,
    reviewBy: null,
    waitsFor: null,
    issue: "https://github.com/PoliNetworkOrg/backend/pull/282",
    changed: {
      at: new Date("2026-12-26T14:58:00Z"),
      bySub: null,
      byName: null,
      reason: "Copied from TG_DASHBOARD_ACTIONS",
    },
  },
  {
    name: "tg-users-cleanup",
    title: "Telegram profile cleanup",
    description: "Deletes, every night, the profiles of Telegram users not seen for a year.",
    on: false,
    default: false,
    deletes: true,
    permanent: false,
    reviewBy: "2099-03-31",
    waitsFor: null,
    issue: "https://github.com/PoliNetworkOrg/backend/issues/308",
    changed: {
      at: new Date("2026-12-20T09:12:00Z"),
      bySub: "sample-elena-neri",
      byName: "Elena Neri",
      reason: "Paused while we check that former admins keep their moderation history.",
    },
    deletion: { count: 1234, unit: "Telegram profiles" },
  },
  {
    name: "regulations-compile-cleanup",
    title: "Regolamenti PDF cleanup",
    description: "Deletes, every night, the PDFs compiled from drafts more than 30 days ago.",
    on: false,
    default: false,
    deletes: true,
    permanent: false,
    reviewBy: "2099-03-31",
    waitsFor: "30 days since the compile log reached production, on 23 Jan 2027.",
    issue: "https://github.com/PoliNetworkOrg/backend/issues/308",
    changed: null,
    deletion: "unavailable",
  },
  {
    name: "groups-search-ranking",
    title: "Group search ranking",
    description: "Sorts the website's group search by relevance. Off, groups are listed by name.",
    on: true,
    default: false,
    deletes: false,
    permanent: false,
    reviewBy: "2026-11-30",
    waitsFor: null,
    issue: "https://github.com/PoliNetworkOrg/backend/issues/306",
    changed: {
      at: new Date("2026-10-06T07:00:00Z"),
      bySub: "sample-andrea-valli",
      byName: "Andrea Valli",
      reason: "Tested on staging for a week.",
    },
  },
  {
    name: "groups-click-signals",
    title: "Popular groups first",
    description: "Ranks groups by the clicks on their short links and marks the popular ones.",
    on: false,
    default: false,
    deletes: false,
    permanent: false,
    reviewBy: "2099-06-30",
    waitsFor: "a month of clicks on the short links.",
    issue: "https://github.com/PoliNetworkOrg/backend/issues/306",
    changed: null,
  },
]

const state = SAMPLES.map((sample) => ({ ...sample }))

/** A refusal where the real backend puts it (`error.data`). */
function refuse(code: "NOT_FOUND" | "CONFLICT" | "BAD_REQUEST" | "SERVICE_UNAVAILABLE", message: string): never {
  throw Object.assign(new Error(message), { data: { code } })
}

function find(name: string) {
  return state.find((item) => item.name === name) ?? refuse("NOT_FOUND", "This switch does not exist")
}

function shown({ deletion: _deletion, ...item }: Sample): Switch {
  return { ...item, reviewDue: item.reviewBy !== null && item.reviewBy <= dayOf(new Date()) }
}

function count({ deletes, deletion }: Sample): Deletion | null {
  if (!deletes) return null
  if (!deletion || deletion === "unavailable")
    return refuse("SERVICE_UNAVAILABLE", "Cannot count what this switch would delete")
  return deletion
}

export function fakeSwitchesApi(viewer: { sub: string; name?: string | null }): SwitchesApi {
  return {
    list: async () => state.map(shown),
    preview: async ({ name }) => count(find(name)),
    set: async ({ name, on, expected, reason, confirm }) => {
      const item = find(name)
      if (item.deletes && on && !expected) {
        if (confirm !== name) refuse("BAD_REQUEST", "This switch deletes data: confirm with its name")
        count(item)
      }
      if (item.on !== expected) refuse("CONFLICT", "This switch is no longer in the state you saw")
      if (item.on !== on || !item.changed || item.changed.bySub === null) {
        item.on = on
        item.changed = { at: new Date(), bySub: viewer.sub, byName: viewer.name ?? null, reason }
      }
      return shown(item)
    },
  }
}
