import { ChevronRight, Database, UsersRound } from "lucide-react"
import { type ReactNode, useDeferredValue, useId, useLayoutEffect, useMemo, useState } from "react"

import {
  AvatarGroup,
  EmptyState,
  IconButton,
  Reveal,
  SectionEmpty,
  Sensitive,
  SensitiveDetails,
  Unset,
} from "@/components/primitives"
import { Hint } from "@/components/primitives/hint"
import { Count, PageBar, PageContent, Toolbar } from "@/components/shell"
import { Button } from "@/components/ui/button"
import type { AzureGroup, AzureMember } from "@/lib/api/types"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"

import { GroupMembersDialog } from "./group-members-dialog"

type SectionId = "multi" | "single"
type OpenState = { multi: boolean; single: boolean }

const OPEN_STATE_KEY = "pn:m365-groups:open"
const DEFAULT_OPEN: OpenState = { multi: true, single: false }

function readOpenState(): OpenState {
  const stored = window.sessionStorage.getItem(OPEN_STATE_KEY)
  if (stored === null) return DEFAULT_OPEN
  const [multi, single] = stored.split(",")
  return { multi: multi === "1", single: single === "1" }
}

function writeOpenState(state: OpenState) {
  window.sessionStorage.setItem(OPEN_STATE_KEY, `${state.multi ? 1 : 0},${state.single ? 1 : 0}`)
}

function matches(group: AzureGroup, query: string) {
  if (query === "") return true
  return `${group.displayName} ${group.mailAddress ?? ""}`.toLocaleLowerCase().includes(query)
}

type DialogTarget = { groupId: string }

/**
 * Microsoft 365 groups, read-only: groups with 2+ members and the rest, in two collapsibles. `directoryMembers` is null
 * without the member read permission, so member emails are not shown.
 */
export function AzureGroupsPage({
  groups,
  directoryMembers,
}: {
  groups: AzureGroup[]
  directoryMembers: AzureMember[] | null
}) {
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase())
  const [openState, setOpenState] = useState(DEFAULT_OPEN)
  // The stored state is applied without animating, before the first paint on client navigations.
  const [restored, setRestored] = useState(false)
  const [dialog, setDialog] = useState<DialogTarget | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  useLayoutEffect(() => {
    setOpenState(readOpenState())
    setRestored(true)
  }, [])

  const sorted = useMemo(() => groups.toSorted((a, b) => a.displayName.localeCompare(b.displayName)), [groups])
  const visible = sorted.filter((group) => matches(group, deferredQuery))
  const multi = visible.filter((group) => group.members.length > 1)
  const single = visible.filter((group) => group.members.length <= 1)
  const memberships = visible.reduce((sum, group) => sum + group.members.length, 0)
  const totalMemberships = groups.reduce((sum, group) => sum + group.members.length, 0)
  const searching = deferredQuery !== ""

  function toggle(section: SectionId) {
    setOpenState((current) => {
      const next = { ...current, [section]: !current[section] }
      writeOpenState(next)
      return next
    })
  }

  function openDialog(groupId: string) {
    setDialog({ groupId })
    setDialogOpen(true)
  }

  const rowProps = { onOpenDialog: openDialog }
  const dialogGroup = dialog ? groups.find((group) => group.id === dialog.groupId) : undefined
  const revealClass = restored ? undefined : "transition-none"

  function renderContent() {
    if (groups.length === 0) {
      return (
        <Surface>
          <EmptyState
            icon={Database}
            title="No Microsoft 365 groups yet"
            text="No groups were returned from Microsoft Entra."
          />
        </Surface>
      )
    }
    if (visible.length === 0) {
      return (
        <Surface>
          <EmptyState
            icon={Database}
            title="No groups match"
            text="Try another group name or email address."
            action={
              <Button size="sm" variant="ghost" onClick={() => setQuery("")}>
                Clear search
              </Button>
            }
          />
        </Surface>
      )
    }
    return (
      <div className="flex flex-col gap-4">
        {multi.length > 0 || !searching ? (
          <GroupSection
            title="Groups with 2+ members"
            emptyTitle="No groups with 2+ members"
            groups={multi}
            open={searching || openState.multi}
            onToggle={() => toggle("multi")}
            revealClassName={revealClass}
            {...rowProps}
          />
        ) : null}
        {single.length > 0 || !searching ? (
          <GroupSection
            title="Groups with 0–1 member"
            emptyTitle="No groups with 0–1 member"
            groups={single}
            open={searching || openState.single}
            onToggle={() => toggle("single")}
            revealClassName={revealClass}
            {...rowProps}
          />
        ) : null}
      </div>
    )
  }

  return (
    <>
      <PageBar
        description={`${pluralize(groups.length, "group")}, ${pluralize(totalMemberships, "membership")}`}
        left={
          <Toolbar
            search={{ value: query, onChange: setQuery }}
            count={
              searching ? (
                <Count
                  value={visible.length}
                  total={groups.length}
                  noun="group"
                  parts={[{ value: memberships, noun: "membership" }]}
                />
              ) : undefined
            }
          />
        }
      />
      <PageContent>{renderContent()}</PageContent>
      {dialog && dialogGroup ? (
        <GroupMembersDialog
          key={dialog.groupId}
          group={dialogGroup}
          directoryMembers={directoryMembers}
          open={dialogOpen}
          onOpenChange={setDialogOpen}
        />
      ) : null}
    </>
  )
}

function Surface({ children }: { children: ReactNode }) {
  return <div className="rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)">{children}</div>
}

type RowActionsProps = {
  onOpenDialog: (groupId: string) => void
}

type GroupSectionProps = RowActionsProps & {
  title: string
  emptyTitle: string
  groups: AzureGroup[]
  open: boolean
  onToggle: () => void
  revealClassName?: string
}

function GroupSection({ title, emptyTitle, groups, open, onToggle, revealClassName, ...rowProps }: GroupSectionProps) {
  const contentId = useId()
  return (
    <section className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={onToggle}
          className="flex h-13 w-full items-center gap-2.5 px-4.5 text-left transition-[background-color] duration-120 hover:bg-(--pn-hover)"
        >
          <ChevronRight
            aria-hidden
            className={cn(
              "size-4 shrink-0 text-(--pn-fg-muted) transition-transform duration-150 ease-(--pn-ease-out)",
              open && "rotate-90",
              revealClassName
            )}
          />
          <span className="text-[15px] leading-5 font-semibold text-(--pn-fg)">{title}</span>
          <span className="font-mono text-xs text-(--pn-fg-muted) tabular-nums">
            <Sensitive>{groups.length}</Sensitive>
          </span>
        </button>
      </h2>
      <Reveal open={open} lazy className={revealClassName}>
        <ul id={contentId} aria-label={title} className="border-t border-(--pn-line)">
          {groups.length === 0 ? (
            <li>
              <SectionEmpty title={emptyTitle} />
            </li>
          ) : (
            groups.map((group) => <GroupRow key={group.id} group={group} {...rowProps} />)
          )}
        </ul>
      </Reveal>
    </section>
  )
}

function GroupRow({ group, onOpenDialog }: RowActionsProps & { group: AzureGroup }) {
  const people = useMemo(
    () =>
      group.members
        .map((member) => ({ id: member.id, name: member.displayName || "Unnamed user" }))
        .toSorted((a, b) => a.name.localeCompare(b.name)),
    [group.members]
  )
  return (
    <li className="@container flex min-h-15 flex-wrap items-center gap-x-4 gap-y-2 border-b border-(--pn-line) px-4.5 py-2 transition-[background-color] duration-120 last:border-b-0 hover:bg-(--pn-hover) max-shell:px-3.5 max-shell:py-3">
      <div className="flex min-w-0 flex-1 flex-col max-shell:basis-full">
        <Hint overflowOnly label={group.displayName}>
          <span className="truncate text-[14px] leading-5 font-medium text-(--pn-fg)">{group.displayName}</span>
        </Hint>
        {group.mailAddress ? (
          <Hint overflowOnly label={<Sensitive>{group.mailAddress}</Sensitive>}>
            <span className="truncate font-mono text-xs leading-4 text-(--pn-fg-muted)">
              <Sensitive>{group.mailAddress}</Sensitive>
            </span>
          </Hint>
        ) : (
          <Unset className="text-xs leading-4" />
        )}
      </div>
      <div className="hidden w-[212px] justify-end @min-[520px]:flex">
        <AvatarGroup people={people} listLabel={`Members of ${group.displayName}`} />
      </div>
      <span className="w-24 shrink-0 text-right text-[14px] whitespace-nowrap text-(--pn-fg) tabular-nums max-shell:w-auto max-shell:flex-1 max-shell:text-left max-shell:text-[13px] max-shell:text-(--pn-fg-muted)">
        <SensitiveDetails>{pluralize(group.members.length, "member")}</SensitiveDetails>
      </span>
      <div className="flex items-center gap-1.5">
        <IconButton
          label="View members"
          ariaLabel={`View the members of ${group.displayName}`}
          icon={UsersRound}
          appearance="boxed"
          onClick={() => onOpenDialog(group.id)}
        />
      </div>
    </li>
  )
}
