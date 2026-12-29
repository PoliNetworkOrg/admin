import { Database, Plus } from "lucide-react"
import { useMemo, useState } from "react"

import {
  buttonMotion,
  DataTable,
  type DataTableColumn,
  EmptyState,
  GroupLabelBadges,
  Hint,
  SegmentedControl,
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
  useRefreshGroups,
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
import { WhatsappGroupDialog } from "@/features/whatsapp/whatsapp-group-dialog"
import type { GroupWithLabels, WaGroup } from "@/lib/api/types"
import { pluralize } from "@/lib/format"

type WhatsappGroupsPageProps = {
  groups: WaGroup[]
  labels: GroupLabel[]
  groupsWithLabels: GroupWithLabels[]
  shortLinks: ShortLinksStatus | null
  initialQuery: string
  visibility: VisibilityFilter
  onVisibilityChange: (visibility: VisibilityFilter) => void
}

/** WhatsApp › Groups: manually registered groups with visibility, labels, edit and delete. */
export function WhatsappGroupsPage({
  groups,
  labels,
  groupsWithLabels,
  shortLinks,
  initialQuery,
  visibility,
  onVisibilityChange,
}: WhatsappGroupsPageProps) {
  const canLabels = useCan("groups:labels:write")
  const canWrite = useCan("wa:groups:manage")
  const refresh = useRefreshGroups()
  const labelsByPath = useLabelsByPath(labels)
  const list = useGroupListState({
    defaultSort: { column: "title", direction: "asc" },
    urlQuery: initialQuery,
    visibility,
    onVisibilityChange,
  })
  const [creating, setCreating] = useState(false)

  // `wa.groups.getAll` is the list; the cross-platform search adds each group's label paths.
  const all = useMemo(() => {
    const labelsById = new Map(
      groupsWithLabels.filter((group) => group.type === "wa").map((group) => [group.id, group.labels])
    )
    return groups.map((group): GroupWithLabels => ({
      type: "wa",
      id: group.id,
      title: group.title,
      link: group.link,
      joinUrl: group.joinUrl,
      hide: group.hide,
      labels: labelsById.get(group.id) ?? [],
    }))
  }, [groups, groupsWithLabels])
  const groupActions = useGroupActions(labels, all, shortLinks)

  const { deferredQuery, filter, sort } = list
  const hasSearchedCode = useJoinCodeSearch(deferredQuery, all, shortLinks?.enabled === true)
  const matching = useMemo(() => {
    const filtered = all.filter(
      (group) =>
        (hasSearchedCode(group) || group.title.toLocaleLowerCase().includes(deferredQuery)) &&
        matchesVisibility(group.hide, visibility) &&
        matchesLabelFilter(group.labels, filter)
    )
    return sortRows(filtered, (a, b) => compareText(a.title, b.title), sort.direction)
  }, [all, deferredQuery, filter, hasSearchedCode, sort, visibility])

  const { rows, pagination } = list.paginate(matching)

  const columns: DataTableColumn<GroupWithLabels>[] = [
    {
      id: "title",
      label: "Group",
      sortable: true,
      // 240px of title plus cell padding.
      minWidth: 276,
      fill: true,
      cell: (row) => (
        <Hint overflowOnly label={row.title}>
          <span className="block truncate">{row.title}</span>
        </Hint>
      ),
    },
    ...shortLinkColumn<GroupWithLabels>(shortLinks, 2),
    {
      id: "labels",
      label: "Labels",
      priority: 1,
      width: 320,
      mobile: "full",
      cell: (row) => <GroupLabelBadges labels={resolveLabels(row.labels, labelsByPath)} renderLink={labelLink} />,
    },
  ]

  // The empty state repeats the header primary as outline.
  const addGroup = (variant: "default" | "outline") => (
    <Button variant={variant} size="sm" onClick={() => setCreating(true)} className={buttonMotion}>
      <Plus aria-hidden data-icon="inline-start" />
      Add group
    </Button>
  )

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
    <EmptyState
      icon={Database}
      title="No WhatsApp groups yet"
      text="Add the first WhatsApp group to list it on the site."
      action={canWrite ? addGroup("outline") : undefined}
    />
  )

  return (
    <>
      <PageBar
        title="WhatsApp groups"
        description={`${pluralize(all.length, "group")}, registered by hand`}
        left={
          <Toolbar
            search={{
              value: list.query,
              onChange: list.setQuery,
              placeholder: shortLinks?.enabled ? "Search by name or join code…" : "Search by group name…",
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
        right={canWrite ? addGroup("default") : undefined}
      />
      <PageContent width="wide">
        <ShortLinksNotice status={shortLinks} hold={groupActions.busy || creating} />
        <div ref={groupActions.surfaceRef} tabIndex={-1} className="rounded-(--pn-r-4)">
          <DataTable
            label="WhatsApp groups"
            columns={columns}
            rows={rows}
            getRowId={groupKey}
            sort={sort}
            onSort={list.setSort}
            actions={(row) => <GroupRowActions group={row} controller={groupActions} canWrite={canWrite} />}
            actionsWidth={groupActionsWidth(4, canWrite || canLabels, shortLinks)}
            pagination={pagination}
            empty={empty}
          />
        </div>
        {groupActions.dialogs}
        {canWrite && (
          <WhatsappGroupDialog
            open={creating}
            onOpenChange={setCreating}
            shortLinks={shortLinks}
            onSaved={() => refresh("The group was saved, but the group list could not be refreshed.")}
          />
        )}
      </PageContent>
    </>
  )
}
