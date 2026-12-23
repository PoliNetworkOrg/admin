import { getRouteApi, Link, useNavigate } from "@tanstack/react-router"
import { Flag, History, KeyRound, type LucideIcon, ScrollText, ShieldAlert } from "lucide-react"
import { useState } from "react"

import { FilterMenu } from "@/components/primitives"
import { PageBar, PageContent, Toolbar } from "@/components/shell"
import { PortalTabs } from "@/features/association-portal/portal-ui"

import { HandledItems } from "./handled-items"
import { KIND, KIND_ORDER, LOG_TYPE_LABEL } from "./moderation-copy"
import { ModerationLog } from "./moderation-log"
import {
  type ItemKind,
  type ItemPage,
  LOG_TYPES,
  type LogInput,
  type LogPage,
  type LogType,
  type ModerationItem,
  type OpenCounts,
} from "./moderation.contract"
import { OpenItems } from "./open-items"

export const MODERATION_VIEWS = ["open", "handled", "log"] as const
export type ModerationView = (typeof MODERATION_VIEWS)[number]

const DESCRIPTION = {
  open: "What the bot asks moderators to decide, here or in Telegram",
  handled: "How each card ended, wherever it was decided",
  log: "Bans, kicks and mutes in every group, by people and by the bot",
} satisfies Record<ModerationView, string>

const KIND_ICON = {
  report: Flag,
  campaign_review: ShieldAlert,
  granted_message: KeyRound,
} satisfies Record<ItemKind, LucideIcon>

export type ModerationData =
  | { view: "open"; counts: OpenCounts; items: Record<ItemKind, ModerationItem[]> }
  | { view: "handled"; kind: ItemKind | undefined; page: ItemPage; counts: OpenCounts | null }
  | { view: "log"; filters: Pick<LogInput, "type" | "view">; page: LogPage; counts: OpenCounts | null }

type ModerationPageProps = {
  data: ModerationData
  /** The views the user may open: the cards and the log have separate permissions. */
  views: readonly ModerationView[]
}

const moderationRoute = getRouteApi("/dashboard/telegram/moderation")

const firstKind = (counts: OpenCounts | null) => KIND_ORDER.find((kind) => counts?.[kind]) ?? KIND_ORDER[0]

/** Telegram › Moderation: the cards waiting for a decision by kind, those that ended, and the moderation log. */
export function ModerationPage({ data, views }: ModerationPageProps) {
  const chosen = moderationRoute.useSearch({ select: (search) => search.kind })
  // Picked on entering the queue: handling a tab's last card doesn't move the moderator to another.
  const [first, setFirst] = useState({ view: data.view, kind: firstKind(data.counts) })
  if (first.view !== data.view) setFirst({ view: data.view, kind: firstKind(data.counts) })
  const kind = chosen ?? first.kind
  return (
    <>
      <PageBar
        description={DESCRIPTION[data.view]}
        left={
          <div className="flex w-full min-w-0 flex-col gap-4">
            {views.length > 1 && (
              <ModerationTabs current={data.view === "open" ? kind : data.view} counts={data.counts} views={views} />
            )}
            {data.view !== "open" && <Toolbar filters={<Filters data={data} />} />}
          </div>
        }
      />
      <PageContent>
        {data.view === "open" && <OpenItems kind={kind} counts={data.counts} items={data.items} />}
        {data.view === "handled" && <HandledItems page={data.page} kind={data.kind} />}
        {data.view === "log" && <ModerationLog page={data.page} filters={data.filters} />}
      </PageContent>
    </>
  )
}

type ModerationTabsProps = {
  current: ItemKind | "handled" | "log"
  counts: OpenCounts | null
  views: readonly ModerationView[]
}

/** One row for the whole section: what waits, by kind, and at the far end what is over. */
function ModerationTabs({ current, counts, views }: ModerationTabsProps) {
  return (
    <PortalTabs
      label="Moderation"
      current={current}
      tabs={[
        ...KIND_ORDER.map((id) => ({ id, label: KIND[id].title, icon: KIND_ICON[id], count: counts?.[id] })),
        { id: "handled" as const, label: "Handled", icon: History, apart: true },
        ...(views.includes("log") ? [{ id: "log" as const, label: "Log", icon: ScrollText }] : []),
      ]}
      renderLink={(id, props) => (
        <Link
          to="/dashboard/telegram/moderation"
          // Each view has its own filters: they don't follow.
          search={id === "handled" || id === "log" ? { view: id } : { kind: id }}
          activeOptions={{ exact: true }}
          resetScroll={false}
          {...props}
        />
      )}
    />
  )
}

function Filters({ data }: { data: ModerationData }) {
  const navigate = useNavigate({ from: "/dashboard/telegram/moderation" })
  if (data.view === "handled")
    return (
      <FilterMenu<ItemKind>
        label="Type"
        allLabel="Any type"
        options={KIND_ORDER.map((value) => ({ value, label: KIND[value].one }))}
        value={data.kind ?? null}
        onChange={(kind) => void navigate({ search: (prev) => ({ ...prev, kind: kind ?? undefined }), replace: true })}
      />
    )
  if (data.view === "log")
    return (
      <>
        <FilterMenu<LogType>
          label="Action"
          allLabel="Any action"
          options={LOG_TYPES.map((value) => ({ value, label: LOG_TYPE_LABEL[value] }))}
          value={data.filters.type ?? null}
          onChange={(type) =>
            void navigate({ search: (prev) => ({ ...prev, type: type ?? undefined }), replace: true })
          }
        />
        <FilterMenu<NonNullable<LogInput["view"]>>
          label="By"
          allLabel="Anyone"
          options={[
            { value: "people", label: "People" },
            { value: "automatic", label: "Moderation bot" },
            { value: "review", label: "To check" },
          ]}
          value={data.filters.view ?? null}
          onChange={(by) => void navigate({ search: (prev) => ({ ...prev, by: by ?? undefined }), replace: true })}
        />
      </>
    )
  return null
}
