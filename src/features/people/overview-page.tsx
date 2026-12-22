import { Link2, ListPlus, Mail, Plus, Trash2, UsersRound } from "lucide-react"
import { useDeferredValue, useState } from "react"

import {
  buttonMotion,
  Chip,
  ChipOverflow,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  IconButton,
  RowActions,
  Sensitive,
  SensitiveDetails,
  StatusBadge,
  type TableSort,
  Unset,
  useOpenGeneration,
  useUnlessPrivate,
} from "@/components/primitives"
import { Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { pluralize } from "@/lib/format"

import { type AccountAction, AccountActionDialog } from "./account-action-dialog"
import { AddPeopleDialog } from "./add-people-dialog"
import { BulkActionDialog } from "./bulk-action-dialog"
import { DeletePersonDialog } from "./delete-person-dialog"
import { LinkAccountDialog } from "./link-account-dialog"
import { type BulkAction, bulkTargets, type InvitesById } from "./people-bulk"
import {
  ACCOUNT_STATUS,
  accountState,
  CAMPUS_LABEL,
  currentAdmin,
  currentAssignments,
  currentCapo,
  currentTeams,
  hasNoRoles,
  hasSocioNumbers,
  mayBeDeleted,
  openRefusals,
  personName,
  roleLabels,
  teamName,
  TELEGRAM_FILTER_LABEL,
  TELEGRAM_TEST,
  type TelegramFilter,
  telegramSearchText,
} from "./people-format"
import { useDialog, useDialogState } from "./people-hooks"
import { ActionMenu, PersonCell, socioColumn, StateBadge, TruncatedChip } from "./people-ui"
import {
  ACCOUNT_STATUSES,
  type AccountStatus,
  CAMPUS_IDS,
  type CampusId,
  type Invite,
  type PersonRow,
  SCHOOL_IDS,
  SCHOOLS,
  type SchoolId,
  TEAM_IDS,
  type TeamId,
  type TeamSummary,
} from "./people.contract"
import { PersonDialog } from "./person-dialog"
import { SelectionBar } from "./selection-bar"
import { OpenInTelegramButton, TelegramAccount } from "./telegram-ui"

type RoleFilter = "admin" | "capo" | "team" | "none"
type ChangeFilter = "pending" | "sent" | "refused"
type Filters = {
  role: RoleFilter | null
  team: TeamId | null
  account: AccountStatus | null
  change: ChangeFilter | null
  campus: CampusId | null
  school: SchoolId | null
  telegram: TelegramFilter | null
}

const NO_FILTERS: Filters = {
  role: null,
  team: null,
  account: null,
  change: null,
  campus: null,
  school: null,
  telegram: null,
}

const ROLE_TEST = {
  admin: (person) => currentAdmin(person) !== null,
  capo: (person) => currentCapo(person) !== null,
  team: (person) => currentTeams(person).length > 0,
  none: hasNoRoles,
} satisfies Record<RoleFilter, (person: PersonRow) => boolean>

/** Roles waiting for a link, waiting for Auth, or refused by Auth (and not assigned again). */
const CHANGE_TEST = {
  pending: (person) => person.assignments.some((a) => a.endedOn === null && a.status === "pending"),
  sent: (person) => person.assignments.some((a) => a.status === "sent"),
  refused: (person) => openRefusals(person).length > 0,
} satisfies Record<ChangeFilter, (person: PersonRow) => boolean>

const CHANGE_LABEL = {
  pending: "Pending until linked",
  sent: "Waiting for Auth",
  refused: "Refused by Auth",
} satisfies Record<ChangeFilter, string>

function matchesFilters(person: PersonRow, filters: Filters) {
  if (filters.role && !ROLE_TEST[filters.role](person)) return false
  if (filters.team && !currentTeams(person).some((team) => team.team === filters.team)) return false
  if (filters.account && person.account.status !== filters.account) return false
  if (filters.change && !CHANGE_TEST[filters.change](person)) return false
  if (filters.campus && person.campus !== filters.campus) return false
  if (filters.school && person.course?.school !== filters.school) return false
  if (filters.telegram && !TELEGRAM_TEST[filters.telegram](person)) return false
  return true
}

function matchesQuery(person: PersonRow, query: string) {
  if (query === "") return true
  const haystack = `${personName(person)} ${person.contactEmail ?? ""} ${telegramSearchText(person.telegram)} ${person.id} ${person.course?.name ?? ""}`
  return haystack.toLocaleLowerCase().includes(query.replace(/^@/, ""))
}

/** The most urgent thing about the record's roles: a refusal, then a change waiting for Auth, then a link. */
function ChangesBadge({ person }: { person: PersonRow }) {
  const refused = openRefusals(person).length
  if (refused)
    return (
      <StatusBadge tone="danger">
        {refused > 1 ? (
          <>
            <Sensitive>{refused}</Sensitive> refused
          </>
        ) : (
          "Refused by Auth"
        )}
      </StatusBadge>
    )
  if (CHANGE_TEST.sent(person)) return <StatusBadge tone="brand">Waiting for Auth</StatusBadge>
  const pending = person.assignments.filter((a) => a.endedOn === null && a.status === "pending").length
  if (pending)
    return (
      <StatusBadge tone="neutral">
        <SensitiveDetails>{`${pluralize(pending, "role")} pending`}</SensitiveDetails>
      </StatusBadge>
    )
  return null
}

const columns = (invites: InvitesById, canReadSoci: boolean): DataTableColumn<PersonRow>[] => [
  {
    id: "name",
    label: "Name",
    sortable: true,
    fill: true,
    minWidth: 220,
    mobile: "main",
    cell: (person) => {
      const roles = roleLabels(person)
      return (
        <>
          <PersonCell name={personName(person)} secondary={person.contactEmail} muted={hasNoRoles(person)} />
          {/* Mobile cards: one labelled summary line instead of unlabelled column values. */}
          <span className="mt-2 hidden flex-wrap items-center gap-1.5 pl-11 max-shell:flex">
            {roles.length ? (
              roles.map((role) => <Chip key={role}>{role}</Chip>)
            ) : (
              <span className="text-xs text-(--pn-fg-muted)">No roles</span>
            )}
            <StateBadge state={accountState(person.account, invites.get(person.id))} />
            <ChangesBadge person={person} />
          </span>
        </>
      )
    },
  },
  {
    id: "roles",
    label: "Roles",
    width: 232,
    mobile: "hidden",
    cell: (person) => {
      const roles = roleLabels(person)
      return roles.length ? (
        <ChipOverflow
          items={roles}
          max={2}
          itemLabel={(role) => role}
          renderItem={(role) => <TruncatedChip key={role} label={role} />}
        />
      ) : (
        <Unset />
      )
    },
  },
  {
    id: "changes",
    label: "With Auth",
    width: 176,
    priority: 3,
    mobile: "hidden",
    cell: (person) => <ChangesBadge person={person} />,
  },
  {
    id: "account",
    label: "Account",
    width: 136,
    priority: 1,
    mobile: "hidden",
    cell: (person) => <StateBadge state={accountState(person.account, invites.get(person.id))} />,
  },
  {
    id: "telegram",
    label: "Telegram",
    width: 176,
    priority: 2,
    mobile: "hidden",
    cell: (person) => <TelegramAccount telegram={person.telegram} size="cell" />,
  },
  ...(canReadSoci ? [socioColumn((person: PersonRow) => person, 4)] : []),
]

const DEFAULT_SORT: TableSort = { column: "name", direction: "asc" }

/**
 * People › Overview: one row per record, with its roles, where they stand with Auth, and its account. People writers
 * select rows (or every row the filters match) for bulk invites and roles, and add people in bulk.
 */
export function PeopleOverviewPage({
  people,
  teams,
  invites,
}: {
  people: PersonRow[]
  teams: TeamSummary[]
  /** Open and expired invites, which tell Send from Resend. */
  invites: Invite[]
}) {
  const canWrite = useCan("people:write")
  const canAppoint = useCan("people:appoint")
  const canLink = useCan("people:link")
  const canReadSoci = useCan("soci:read")
  const canDelete = useCan("people:delete")
  const unlessPrivate = useUnlessPrivate()
  const hasMenu = canWrite || canLink || canDelete
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase())
  const [filters, setFilters] = useState(NO_FILTERS)
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [addOpen, setAddOpen] = useState(false)
  const addKey = useOpenGeneration(addOpen)
  const [accountAction, setAccountAction] = useState<AccountAction | null>(null)
  const [accountOpen, setAccountOpen] = useState(false)
  const [linkTarget, setLinkTarget] = useState<PersonRow | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  const linkKey = useOpenGeneration(linkOpen)
  const [selected, setSelected] = useState<ReadonlySet<string | number>>(new Set())
  const bulk = useDialog<{ action: BulkAction; people: PersonRow[] }>()
  const addPeople = useDialogState()
  const deletion = useDialog<{ id: string; name: string; capo: boolean }>()
  const invitesById: InvitesById = new Map(invites.map((invite) => [invite.personId, invite]))

  const filtered = people.filter((person) => matchesFilters(person, filters) && matchesQuery(person, deferredQuery))
  const sign = sort.direction === "asc" ? 1 : -1
  const sorted = filtered.toSorted((a, b) => personName(a).localeCompare(personName(b)) * sign)
  // The page keeps its position when rows change; it only clamps when rows disappear (a delete, a merge).
  const currentPage = Math.min(page, Math.max(1, Math.ceil(sorted.length / pageSize)))
  const rows = sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const narrowed = deferredQuery !== "" || Object.values(filters).some((value) => value !== null)
  // Only the selected rows the search and filters show: an action never reaches rows out of sight.
  const selectedPeople = filtered.filter((person) => selected.has(person.id))
  const targets = bulkTargets(selectedPeople, invitesById)

  // A new search or filter starts a new selection, so an action never reaches rows out of sight.
  function setFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((current) => ({ ...current, [key]: value }))
    setPage(1)
    setSelected(new Set())
  }

  function clearFilters() {
    setQuery("")
    setFilters(NO_FILTERS)
    setPage(1)
    setSelected(new Set())
  }

  function openAdd() {
    setAddOpen(true)
  }

  function openInvite(person: PersonRow) {
    if (!person.contactEmail) return
    setAccountAction({ kind: "invite", personId: person.id, name: personName(person), email: person.contactEmail })
    setAccountOpen(true)
  }

  const count = (test: (person: PersonRow) => boolean) => people.filter(test).length

  return (
    <>
      <PageBar
        description={pluralize(people.length, "person")}
        right={
          canWrite ? (
            <>
              <Button size="sm" variant="outline" className={buttonMotion} onClick={addPeople.show}>
                <ListPlus data-icon="inline-start" />
                Add people
              </Button>
              <Button size="sm" className={buttonMotion} onClick={openAdd}>
                <Plus data-icon="inline-start" />
                Add person
              </Button>
            </>
          ) : undefined
        }
        left={
          <Toolbar
            search={{
              value: query,
              onChange: (value) => {
                setQuery(value)
                setPage(1)
                setSelected(new Set())
              },
            }}
            filters={
              <>
                <FilterMenu<RoleFilter>
                  label="Role"
                  allLabel="All roles"
                  value={filters.role}
                  onChange={(value) => setFilter("role", value)}
                  options={[
                    { value: "admin", label: "Admin", count: count(ROLE_TEST.admin) },
                    { value: "capo", label: "Capo Admin", count: count(ROLE_TEST.capo) },
                    { value: "team", label: "Team member", count: count(ROLE_TEST.team) },
                    { value: "none", label: "No roles", count: count(ROLE_TEST.none) },
                  ]}
                />
                <FilterMenu<TeamId>
                  label="Team"
                  allLabel="All teams"
                  value={filters.team}
                  onChange={(value) => setFilter("team", value)}
                  options={TEAM_IDS.map((team) => ({ value: team, label: teamName(team) }))}
                />
                <FilterMenu<AccountStatus>
                  label="Account"
                  allLabel="All accounts"
                  value={filters.account}
                  onChange={(value) => setFilter("account", value)}
                  options={ACCOUNT_STATUSES.map((status) => ({
                    value: status,
                    label: ACCOUNT_STATUS[status].label,
                    count: count((person) => person.account.status === status),
                  }))}
                />
                <FilterMenu<CampusId>
                  label="Campus"
                  allLabel="All campuses"
                  value={filters.campus}
                  onChange={(value) => setFilter("campus", value)}
                  options={CAMPUS_IDS.map((campus) => ({
                    value: campus,
                    label: CAMPUS_LABEL[campus],
                    count: count((person) => person.campus === campus),
                  }))}
                />
                <FilterMenu<SchoolId>
                  label="School"
                  allLabel="All schools"
                  value={filters.school}
                  onChange={(value) => setFilter("school", value)}
                  options={SCHOOL_IDS.map((school) => ({
                    value: school,
                    label: SCHOOLS[school].short,
                    count: count((person) => person.course?.school === school),
                  }))}
                />
                <FilterMenu<TelegramFilter>
                  label="Telegram"
                  allLabel="Any Telegram"
                  value={filters.telegram}
                  onChange={(value) => setFilter("telegram", value)}
                  options={(["linked", "not_linked"] as const).map((telegram) => ({
                    value: telegram,
                    label: TELEGRAM_FILTER_LABEL[telegram],
                    count: count(TELEGRAM_TEST[telegram]),
                  }))}
                />
                <FilterMenu<ChangeFilter>
                  label="With Auth"
                  allLabel="Any state"
                  value={filters.change}
                  onChange={(value) => setFilter("change", value)}
                  options={(["pending", "sent", "refused"] as const).map((change) => ({
                    value: change,
                    label: CHANGE_LABEL[change],
                    count: count(CHANGE_TEST[change]),
                  }))}
                />
              </>
            }
            count={
              narrowed ? (
                <Count value={filtered.length} total={people.length} noun="person" plural="people" />
              ) : undefined
            }
          />
        }
      />
      <PageContent>
        {canWrite ? (
          <SelectionBar
            selected={selectedPeople.length}
            matching={filtered.length}
            counts={{
              invite: targets.invite.length,
              resend: targets.resend.length,
              revoke: targets.revoke.length,
              admin: targets.admin.length,
              team: targets.team.length,
            }}
            onSelectAll={() => setSelected(new Set(filtered.map((person) => person.id)))}
            onClear={() => setSelected(new Set())}
            onAction={(action) => bulk.show({ action, people: targets[action] })}
          />
        ) : null}
        <DataTable
          label="People"
          columns={columns(invitesById, canReadSoci && hasSocioNumbers(people))}
          rows={rows}
          selection={canWrite ? { selected, onChange: setSelected } : undefined}
          getRowId={(person) => person.id}
          rowLabel={(person) => unlessPrivate(personName(person), "person")}
          rowHref={(person) => `/dashboard/people/${person.id}`}
          rowProps={(person) => ({ className: hasNoRoles(person) ? "text-(--pn-fg-muted)" : undefined })}
          sort={sort}
          onSort={(next) => {
            setSort(next)
            setPage(1)
          }}
          actions={(person) => (
            <RowActions>
              <OpenInTelegramButton name={personName(person)} telegram={person.telegram} />
              {hasMenu ? (
                <>
                  {canWrite && person.account.status === "none" && person.contactEmail ? (
                    <IconButton
                      label="Send invite"
                      ariaLabel={unlessPrivate(`Send invite to ${personName(person)}`, "Send invite to the person")}
                      icon={Mail}
                      onClick={() => openInvite(person)}
                    />
                  ) : (
                    <span aria-hidden className="size-9 max-shell:hidden" />
                  )}
                  <ActionMenu
                    keepSlot
                    label={unlessPrivate(`More actions for ${personName(person)}`, "More actions for the person")}
                    actions={[
                      canLink &&
                        person.account.status !== "linked" && {
                          label: "Link account",
                          ariaLabel: unlessPrivate(
                            `Link an account to ${personName(person)}`,
                            "Link an account to the person"
                          ),
                          icon: Link2,
                          onClick: () => {
                            setLinkTarget(person)
                            setLinkOpen(true)
                          },
                        },
                      // The dialog's dry run has the last word: rows don't carry the record's history.
                      canDelete &&
                        mayBeDeleted(person) && {
                          label: "Delete record",
                          ariaLabel: unlessPrivate(
                            `Delete ${personName(person)}'s record`,
                            "Delete the person's record"
                          ),
                          icon: Trash2,
                          destructive: true,
                          onClick: () =>
                            deletion.show({ id: person.id, name: personName(person), capo: !!currentCapo(person) }),
                        },
                    ]}
                  />
                </>
              ) : null}
            </RowActions>
          )}
          actionsWidth={hasMenu ? 136 : 56}
          pagination={{
            page: currentPage,
            pageSize,
            total: sorted.length,
            onPage: setPage,
            onPageSize: (size) => {
              setPageSize(size)
              setPage(1)
            },
          }}
          empty={
            narrowed ? (
              <EmptyState
                icon={UsersRound}
                title="No people match"
                text="Try another search or remove a filter."
                action={
                  <Button size="sm" variant="ghost" className={buttonMotion} onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={UsersRound}
                title="No people yet"
                text="People appear here when you add them, or when someone gets a People role in PoliNetwork Auth."
                action={
                  canWrite ? (
                    <Button size="sm" variant="outline" className={buttonMotion} onClick={openAdd}>
                      <Plus data-icon="inline-start" />
                      Add person
                    </Button>
                  ) : undefined
                }
              />
            )
          }
        />
      </PageContent>
      {canWrite ? (
        <>
          <PersonDialog key={addKey} open={addOpen} onOpenChange={setAddOpen} teams={teams} />
          <AddPeopleDialog
            key={`add-people-${addPeople.key}`}
            open={addPeople.open}
            onOpenChange={addPeople.onOpenChange}
          />
          <AccountActionDialog action={accountAction} open={accountOpen} onOpenChange={setAccountOpen} />
          {bulk.target ? (
            <BulkActionDialog
              key={`bulk-${bulk.key}`}
              open={bulk.open}
              onOpenChange={bulk.onOpenChange}
              action={bulk.target.action}
              people={bulk.target.people}
              teams={teams}
              canAppoint={canAppoint}
              onDone={() => setSelected(new Set())}
            />
          ) : null}
        </>
      ) : null}
      {canDelete && deletion.target ? (
        <DeletePersonDialog
          key={`delete-${deletion.key}`}
          open={deletion.open}
          onOpenChange={deletion.onOpenChange}
          person={deletion.target}
        />
      ) : null}
      {canLink && linkTarget ? (
        <LinkAccountDialog
          key={`${linkTarget.id}-${linkKey}`}
          open={linkOpen}
          onOpenChange={setLinkOpen}
          person={{
            id: linkTarget.id,
            name: personName(linkTarget),
            firstName: linkTarget.firstName,
            roles: currentAssignments(linkTarget).length,
          }}
        />
      ) : null}
    </>
  )
}
