import { useServerFn } from "@tanstack/react-start"
import { History, ScrollText, TriangleAlert } from "lucide-react"

import {
  DataTable,
  type DataTableColumn,
  EmptyState,
  Hint,
  LoadingButton,
  Sensitive,
  StatusBadge,
} from "@/components/primitives"
import { useLiveReload } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"
import { PersonAvatar } from "@/features/people/people-ui"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

import { LOG_REVIEW_HINT, LOG_TYPE_LABEL, LOG_TYPE_TONE, logActor, personParts } from "./moderation-copy"
import { getModerationLog } from "./moderation.functions"
import type { LogPage, LogRecord } from "./moderation.types"
import type { LogInput } from "./moderation.validation"
import { ChatName, PersonLink } from "./person-link"
import { TwoLines } from "./two-lines"
import { type OlderPage, useOlder } from "./use-older"

/** Filled like the Ban all button, so it stands out from a ban in one group. */
const banAll = "bg-(--pn-ban-all-bg) font-semibold text-(--pn-ban-all-fg)"

const columns: DataTableColumn<LogRecord>[] = [
  {
    id: "person",
    label: "Person",
    minWidth: 190,
    fill: true,
    cell: ({ target }) => (
      <span className="flex min-w-0 items-center gap-3 font-medium">
        <PersonAvatar name={personParts(target).name} />
        <PersonLink person={target} />
      </span>
    ),
  },
  {
    id: "group",
    label: "Group and reason",
    priority: 2,
    width: 260,
    mobile: "full",
    cell: ({ group, reason }) => (
      <TwoLines
        first={group ? <ChatName chat={group} /> : "All groups"}
        second={reason && <Sensitive>{reason}</Sensitive>}
      />
    ),
  },
  {
    id: "by",
    label: "By",
    priority: 3,
    width: 170,
    mobile: "meta",
    cell: (record) => (
      <span className="flex min-w-0 flex-col items-start gap-1 max-shell:flex-row max-shell:items-center max-shell:gap-2">
        {record.actor ? <PersonLink person={record.actor} /> : logActor(record)}
        {record.review && (
          <Hint label={LOG_REVIEW_HINT[record.review]}>
            <span tabIndex={0} className="flex items-center gap-1 text-xs font-medium text-(--pn-warning-fg)">
              <TriangleAlert aria-hidden className="size-3.5" />
              To check
            </span>
          </Hint>
        )}
      </span>
    ),
  },
  {
    id: "when",
    label: "When",
    priority: 1,
    width: 175,
    mobile: "meta",
    className: "whitespace-nowrap tabular-nums",
    cell: ({ createdAt, until }) => (
      <TwoLines first={formatDateTime(createdAt)} second={until && `until ${formatDateTime(until)}`} />
    ),
  },
  {
    id: "action",
    label: "Action",
    width: 185,
    mobile: "meta",
    cell: ({ type }) => (
      <StatusBadge
        tone={LOG_TYPE_TONE[type]}
        dot={false}
        className={cn("justify-center shell:w-full", type === "ban_all" && banAll)}
      >
        {LOG_TYPE_LABEL[type]}
      </StatusBadge>
    ),
  },
]

/** The cards too, for the tabs' counts. */
const LIVE: readonly LiveTopic[] = ["tg.auditLog", "tg.moderation"]

const readPage = (page: LogPage): OlderPage<LogRecord, number> => ({
  rows: page.records,
  next: page.nextCursor,
})

type ModerationLogProps = { page: LogPage; filters: Pick<LogInput, "type" | "view"> }

/** Moderation › Log: every ban, kick and mute in the groups, by people and by the bot, newest first. */
export function ModerationLog({ page, filters }: ModerationLogProps) {
  const fetchLog = useServerFn(getModerationLog)
  const { rows, more, loading, loadOlder } = useOlder(page, readPage, (cursor: number) =>
    fetchLog({ data: { ...filters, cursor } })
  )
  // The list starts over from its newest page: not while older ones are open.
  useLiveReload(LIVE, rows.length > page.records.length)
  const filtered = filters.type !== undefined || filters.view !== undefined
  return (
    <div className="flex flex-col gap-4">
      <DataTable
        label="Moderation log"
        columns={columns}
        rows={rows}
        getRowId={(record) => record.id}
        empty={
          <EmptyState
            icon={ScrollText}
            title={filtered ? "No actions match" : "No actions yet"}
            text={
              filtered
                ? "Choose another type or another author."
                : "Bans, kicks and mutes appear here, whoever made them."
            }
          />
        }
      />
      {more && (
        <div className="flex justify-center">
          <LoadingButton variant="outline" icon={History} pending={loading} onClick={() => void loadOlder()}>
            Load older
          </LoadingButton>
        </div>
      )}
    </div>
  )
}
