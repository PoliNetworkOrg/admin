import { useServerFn } from "@tanstack/react-start"
import { History, ScrollText } from "lucide-react"

import {
  DataTable,
  type DataTableColumn,
  EmptyState,
  Hint,
  LoadingButton,
  Sensitive,
  StatusBadge,
  Unset,
} from "@/components/primitives"
import { formatDateTime } from "@/lib/format"

import { LOG_REVIEW_HINT, LOG_TYPE_LABEL, logActor } from "./moderation-copy"
import type { LogInput, LogPage, LogRecord } from "./moderation.contract"
import { getModerationLog } from "./moderation.functions"
import { ChatName, PersonLink } from "./person-link"
import { type OlderPage, useOlder } from "./use-older"

const columns: DataTableColumn<LogRecord>[] = [
  {
    id: "person",
    label: "Person",
    minWidth: 170,
    fill: true,
    cell: ({ target }) => (
      <span className="flex min-w-0 font-medium">
        <PersonLink person={target} />
      </span>
    ),
  },
  {
    id: "action",
    label: "Action",
    minWidth: 200,
    mobile: "full",
    cell: ({ type, review }) => (
      <span className="flex items-center gap-2 whitespace-nowrap">
        {LOG_TYPE_LABEL[type]}
        {review && (
          <Hint label={LOG_REVIEW_HINT[review]}>
            <StatusBadge tone="warning" tabIndex={0}>
              To check
            </StatusBadge>
          </Hint>
        )}
      </span>
    ),
  },
  {
    id: "group",
    label: "Group",
    priority: 2,
    minWidth: 190,
    mobile: "meta",
    className: "max-w-[200px]",
    cell: ({ group }) => {
      const name = group ? <ChatName chat={group} /> : "All groups"
      return (
        <Hint overflowOnly label={name}>
          <span className="block truncate">{name}</span>
        </Hint>
      )
    },
  },
  {
    id: "until",
    label: "Until",
    priority: 6,
    minWidth: 150,
    mobile: "hidden",
    className: "whitespace-nowrap tabular-nums",
    cell: ({ until }) => (until ? formatDateTime(until) : <Unset />),
  },
  {
    id: "by",
    label: "By",
    priority: 3,
    minWidth: 150,
    mobile: "meta",
    cell: (record) => (record.actor ? <Sensitive>{logActor(record)}</Sensitive> : logActor(record)),
  },
  {
    id: "reason",
    label: "Reason",
    priority: 5,
    minWidth: 190,
    mobile: "text",
    className: "max-w-[200px]",
    cell: ({ reason }) =>
      reason ? (
        <Hint overflowOnly label={<Sensitive>{reason}</Sensitive>}>
          <span className="block truncate max-shell:whitespace-normal">
            <Sensitive>{reason}</Sensitive>
          </span>
        </Hint>
      ) : (
        <Unset />
      ),
  },
  {
    id: "when",
    label: "When",
    priority: 1,
    minWidth: 150,
    mobile: "meta",
    className: "whitespace-nowrap tabular-nums",
    cell: ({ createdAt }) => formatDateTime(createdAt),
  },
]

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
