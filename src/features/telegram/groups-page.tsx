import { Database } from "lucide-react"
import { useMemo } from "react"

import {
  CopyableText,
  buttonMotion,
  DataTable,
  type DataTableColumn,
  EmptyState,
  GroupLabelBadges,
  Hint,
  SegmentedControl,
  Unset,
} from "@/components/primitives"
import { Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import type { GroupLabel } from "@/features/group-labels/types"
import {
  groupActionsWidth,
  GroupRowActions,
  groupKey,
  labelLink,
  resolveLabels,
  useGroupActions,
  useLabelsByPath,
} from "@/features/groups/group-row-actions"
import {
  compareText,
  LabelsFilterPopover,
  matchesLabelFilter,
  sortRows,
  useGroupListState,
} from "@/features/groups/labels-filter-popover"
import { shortLinkColumn } from "@/features/groups/short-link-column"
import type { ShortLinksStatus } from "@/features/groups/short-links"
import { ShortLinksNotice } from "@/features/groups/short-links-notice"
import { useJoinCodeSearch } from "@/features/groups/use-join-code-search"
import { matchesVisibility, type VisibilityFilter, visibilityItems } from "@/features/groups/visibility"
import { useLiveReload } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"
import type { GroupWithLabels, TgGroup } from "@/lib/api/types"
import { pluralize } from "@/lib/format"

const LIVE: readonly LiveTopic[] = ["tg.groups"]

type TelegramGroupRow = GroupWithLabels & { tag: string | null }

function comparatorFor(column: string): (a: TelegramGroupRow, b: TelegramGroupRow) => number {
  if (column === "telegramId") return (a, b) => a.id - b.id
  if (column === "tag") return (a, b) => compareText(a.tag ?? "", b.tag ?? "")
  return (a, b) => compareText(a.title, b.title)
}

type TelegramGroupsPageProps = {
  groups: TgGroup[]
  labels: GroupLabel[]
  groupsWithLabels: GroupWithLabels[]
  shortLinks: ShortLinksStatus | null
  initialQuery: string
  visibility: VisibilityFilter
  onVisibilityChange: (visibility: VisibilityFilter) => void
}

/** Telegram › Groups: bot-managed groups with visibility, labels and leave. */
export function TelegramGroupsPage({
  groups,
  labels,
  groupsWithLabels,
  shortLinks,
  initialQuery,
  visibility,
  onVisibilityChange,
}: TelegramGroupsPageProps) {
  const canLabels = useCan("groups:labels:write")
  const canWrite = useCan("tg:groups:manage")
  const labelsByPath = useLabelsByPath(labels)
  const list = useGroupListState({
    defaultSort: { column: "title", direction: "asc" },
    urlQuery: initialQuery,
    visibility,
    onVisibilityChange,
  })

  // `tg.groups.getAll` is the list; the cross-platform search adds each group's label paths.
  const all = useMemo(() => {
    const labelsById = new Map(
      groupsWithLabels.filter((group) => group.type === "tg").map((group) => [group.id, group.labels])
    )
    return groups.map((group): TelegramGroupRow => ({
      type: "tg",
      id: group.telegramId,
      title: group.title,
      link: group.link,
      joinUrl: group.joinUrl,
      hide: group.hide,
      labels: labelsById.get(group.telegramId) ?? [],
      tag: group.tag,
    }))
  }, [groups, groupsWithLabels])
  const groupActions = useGroupActions(labels, all, shortLinks)
  useLiveReload(LIVE, groupActions.busy)

  const { deferredQuery, filter, sort } = list
  const hasSearchedCode = useJoinCodeSearch(deferredQuery, all, shortLinks?.enabled === true)
  const matching = useMemo(() => {
    const query = deferredQuery.replace(/^@/, "")
    const filtered = all.filter(
      (group) =>
        // A whole ID is that one group: how the search opens it.
        (String(group.id) === query ||
          hasSearchedCode(group) ||
          [group.title, group.tag].join(" ").toLocaleLowerCase().includes(query)) &&
        matchesVisibility(group.hide, visibility) &&
        matchesLabelFilter(group.labels, filter)
    )
    return sortRows(
      filtered,
      comparatorFor(sort.column),
      sort.direction,
      (row) => sort.column === "tag" && row.tag === null
    )
  }, [all, deferredQuery, filter, hasSearchedCode, sort, visibility])

  const { rows, pagination } = list.paginate(matching)

  const columns: DataTableColumn<TelegramGroupRow>[] = [
    {
      id: "title",
      label: "Group",
      sortable: true,
      // 168px of title plus cell padding.
      minWidth: 200,
      fill: true,
      cell: (row) => (
        <Hint overflowOnly label={row.title}>
          <span className="block truncate">{row.title}</span>
        </Hint>
      ),
    },
    ...shortLinkColumn<TelegramGroupRow>(shortLinks, 2),
    {
      id: "telegramId",
      label: "Telegram ID",
      sortable: true,
      mono: true,
      priority: 3,
      width: 150,
      cell: (row) => <CopyableText value={String(row.id)} what="Telegram ID" />,
    },
    {
      id: "tag",
      label: "Tag",
      sortable: true,
      mono: true,
      priority: 4,
      width: 128,
      cell: (row) =>
        row.tag ? (
          <CopyableText value={row.tag} what="Tag">
            @{row.tag}
          </CopyableText>
        ) : (
          <Unset />
        ),
    },
    {
      id: "labels",
      label: "Labels",
      priority: 1,
      width: 280,
      mobile: "full",
      cell: (row) => <GroupLabelBadges labels={resolveLabels(row.labels, labelsByPath)} renderLink={labelLink} />,
    },
  ]

  const empty = list.filtering ? (
    <EmptyState
      icon={Database}
      title="No groups match"
      text="Clear the search or filters and try again."
      action={
        <Button variant="ghost" size="sm" onClick={list.clear} className={buttonMotion}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState icon={Database} title="No Telegram groups yet" text="Groups appear here once the bot joins them." />
  )

  return (
    <>
      <PageBar
        description={`${pluralize(all.length, "group")} managed by the bot`}
        left={
          <Toolbar
            search={{
              value: list.query,
              onChange: list.setQuery,
              placeholder: shortLinks?.enabled ? "Search by name, tag or join code…" : "Search by group name or tag…",
            }}
            filters={
              <>
                <LabelsFilterPopover
                  groupCount={matching.length}
                  labels={labels}
                  value={filter}
                  onChange={list.setFilter}
                />
                <SegmentedControl
                  label="Visibility"
                  items={visibilityItems(all)}
                  value={visibility}
                  onValueChange={list.setVisibility}
                />
              </>
            }
            // Segment counts already show each option's total; the count appears only when search or labels narrow
            // the list further, and then just the matching number.
            count={list.narrowed ? <Count value={matching.length} noun="group" /> : undefined}
          />
        }
      />
      <PageContent width="wide">
        <ShortLinksNotice status={shortLinks} hold={groupActions.busy} />
        <div ref={groupActions.surfaceRef} tabIndex={-1} className="rounded-(--pn-r-4)">
          <DataTable
            label="Telegram groups"
            columns={columns}
            rows={rows}
            getRowId={groupKey}
            sort={sort}
            onSort={list.setSort}
            actions={(row) => <GroupRowActions group={row} controller={groupActions} canWrite={canWrite} />}
            actionsWidth={groupActionsWidth(3, canWrite || canLabels, shortLinks)}
            pagination={pagination}
            empty={empty}
          />
        </div>
        {groupActions.dialogs}
      </PageContent>
    </>
  )
}
