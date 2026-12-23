import { useServerFn } from "@tanstack/react-start"
import { History } from "lucide-react"

import {
  Chip,
  DataTable,
  type DataTableColumn,
  EmptyState,
  Hint,
  LoadingButton,
  Sensitive,
  StatusBadge,
  Unset,
  useUnlessPrivate,
} from "@/components/primitives"
import { useDialog } from "@/features/people/people-hooks"
import { PersonCell } from "@/features/people/people-ui"
import { formatDateTime } from "@/lib/format"

import { ItemDialog } from "./item-dialog"
import { decidedBy, endedAt, KIND, outcomeOf, personName } from "./moderation-copy"
import type { ItemCursor, ItemKind, ItemPage, ModerationItem } from "./moderation.contract"
import { getModerationItems } from "./moderation.functions"
import { ChatName } from "./person-link"
import { type OlderPage, useOlder } from "./use-older"

const columns: DataTableColumn<ModerationItem>[] = [
  {
    id: "person",
    label: "Person",
    minWidth: 220,
    fill: true,
    cell: ({ target }) => (
      <PersonCell name={personName(target)} secondary={target.username ? `@${target.username}` : null} />
    ),
  },
  {
    id: "outcome",
    label: "Outcome",
    minWidth: 180,
    mobile: "meta",
    cell: (item) => {
      const { label, tone } = outcomeOf(item)
      return <StatusBadge tone={tone}>{label}</StatusBadge>
    },
  },
  {
    id: "kind",
    label: "Type",
    priority: 3,
    minWidth: 130,
    mobile: "meta",
    cell: ({ kind }) => <Chip>{KIND[kind].one}</Chip>,
  },
  {
    id: "group",
    label: "Group",
    priority: 2,
    minWidth: 200,
    mobile: "full",
    className: "max-w-[260px] max-shell:text-xs max-shell:text-(--pn-fg-muted)",
    cell: ({ chat }) => (
      <Hint overflowOnly label={<ChatName chat={chat} />}>
        <span className="block truncate">
          <ChatName chat={chat} />
        </span>
      </Hint>
    ),
  },
  {
    id: "by",
    label: "By",
    priority: 4,
    minWidth: 150,
    mobile: "meta",
    cell: (item) => {
      const by = decidedBy(item)
      return by ? <Sensitive>{by}</Sensitive> : <Unset />
    },
  },
  {
    id: "ended",
    label: "Ended",
    priority: 1,
    minWidth: 150,
    mobile: "meta",
    className: "whitespace-nowrap tabular-nums",
    cell: (item) => formatDateTime(endedAt(item)),
  },
]

const readPage = (page: ItemPage): OlderPage<ModerationItem, ItemCursor> => ({
  rows: page.items,
  next: page.nextCursor,
})

type HandledItemsProps = { page: ItemPage; kind: ItemKind | undefined }

/** Moderation › Handled: the cards that ended, newest first. */
export function HandledItems({ page, kind }: HandledItemsProps) {
  const fetchItems = useServerFn(getModerationItems)
  const { rows, more, loading, loadOlder } = useOlder(page, readPage, (cursor: ItemCursor) =>
    fetchItems({ data: { state: "ended", kind, cursor } })
  )
  const dialog = useDialog<ModerationItem>()
  const unlessPrivate = useUnlessPrivate()
  return (
    <div className="flex flex-col gap-4">
      <DataTable
        label="Handled cards"
        columns={columns}
        rows={rows}
        getRowId={(item) => item.id}
        onRowClick={dialog.show}
        rowLabel={(item) => unlessPrivate(personName(item.target), "card")}
        empty={
          <EmptyState
            icon={History}
            title={kind ? "Nothing of this type yet" : "Nothing handled yet"}
            text="Reports, reviews and granted messages move here once someone decides, or when they expire."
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
      {dialog.target && <ItemDialog open={dialog.open} onOpenChange={dialog.onOpenChange} item={dialog.target} />}
    </div>
  )
}
