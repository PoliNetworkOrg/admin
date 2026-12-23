import { useServerFn } from "@tanstack/react-start"
import { History } from "lucide-react"

import {
  DataTable,
  type DataTableColumn,
  EmptyState,
  LoadingButton,
  Sensitive,
  StatusBadge,
  Unset,
  useUnlessPrivate,
} from "@/components/primitives"
import { useLiveReload } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"
import { useDialog } from "@/features/people/people-hooks"
import { PersonCell } from "@/features/people/people-ui"
import { formatDateTime } from "@/lib/format"

import { ItemDialog } from "./item-dialog"
import { decidedBy, endedAt, kindName, outcomeOf, personName } from "./moderation-copy"
import { getModerationItems } from "./moderation.functions"
import type { ItemCursor, ItemKind, ItemPage, ModerationItem } from "./moderation.types"
import { ChatName } from "./person-link"
import { TwoLines } from "./two-lines"
import { type OlderPage, useOlder } from "./use-older"

const columns: DataTableColumn<ModerationItem>[] = [
  {
    id: "person",
    label: "Person",
    minWidth: 190,
    fill: true,
    cell: ({ target }) => (
      <PersonCell name={personName(target)} secondary={target.username ? `@${target.username}` : null} />
    ),
  },
  {
    id: "card",
    label: "Card",
    priority: 2,
    width: 260,
    mobile: "full",
    cell: ({ kind, chat }) => <TwoLines first={kindName(kind)} second={<ChatName chat={chat} />} />,
  },
  {
    id: "by",
    label: "By",
    priority: 3,
    width: 170,
    mobile: "meta",
    cell: (item) => {
      const by = decidedBy(item)
      return by ? <TwoLines first={<Sensitive>{by}</Sensitive>} /> : <Unset />
    },
  },
  {
    id: "ended",
    label: "Ended",
    priority: 1,
    width: 170,
    mobile: "meta",
    className: "whitespace-nowrap tabular-nums",
    cell: (item) => formatDateTime(endedAt(item)),
  },
  {
    id: "outcome",
    label: "Outcome",
    width: 185,
    mobile: "meta",
    cell: (item) => {
      const { label, tone } = outcomeOf(item)
      return (
        <StatusBadge tone={tone} dot={false} className="justify-center shell:w-full">
          {label}
        </StatusBadge>
      )
    },
  },
]

const LIVE: readonly LiveTopic[] = ["tg.moderation"]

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
  // The list starts over from its newest page: not while older ones are open.
  useLiveReload(LIVE, rows.length > page.items.length)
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
