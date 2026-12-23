import { Crown, Pencil, ShieldPlus, ShieldUser, UserMinus, UserRoundCog } from "lucide-react"
import { useDeferredValue, useState } from "react"

import {
  buttonMotion,
  Chip,
  ChipOverflow,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  RowActions,
  SegmentedControl,
  Sensitive,
  type TableSort,
  Unset,
  useUnlessPrivate,
} from "@/components/primitives"
import { Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { pluralize } from "@/lib/format"

import {
  AppointCapoDialog,
  AssignAdminDialog,
  CapoOfReferenceDialog,
  CapoScopeDialog,
  EndAdminDialog,
  EndCapoDialog,
} from "./admin-dialogs"
import { BulkActionDialog } from "./bulk-action-dialog"
import { type BulkAction, bulkTargets, type InvitesById } from "./people-bulk"
import {
  accountState,
  CAMPUS_LABEL,
  currentAdmin,
  formatDay,
  hasSocioNumbers,
  personName,
  TELEGRAM_FILTER_LABEL,
  TELEGRAM_TEST,
  type TelegramFilter,
  telegramSearchText,
  waitingForAuth,
} from "./people-format"
import { useDialog, useDialogState } from "./people-hooks"
import {
  ActionMenu,
  AssignmentBadge,
  PersonCell,
  RefusalText,
  socioColumn,
  StateBadge,
  TruncatedChip,
} from "./people-ui"
import type { AdminSummary, CapoSummary, Invite, PersonRow } from "./people.contract"
import { SelectionBar } from "./selection-bar"
import { OpenInTelegramButton, TelegramAccount } from "./telegram-ui"

type Tab = "admins" | "capos"
type AdminDialog = { kind: "end" | "capoRef" | "appointCapo"; row: AdminSummary }
type CapoDialog = { kind: "scope" | "end"; row: CapoSummary }

const NO_CAPO = "none"
const DEFAULT_SORT: TableSort = { column: "name", direction: "asc" }

function matches(person: PersonRow, query: string, extra: (string | null)[] = []) {
  if (!query) return true
  return [personName(person), telegramSearchText(person.telegram), ...extra].some((value) =>
    (value ?? "").toLocaleLowerCase().includes(query.replace(/^@/, ""))
  )
}

const adminColumns = (invites: InvitesById, canReadSoci: boolean): DataTableColumn<AdminSummary>[] => [
  {
    id: "name",
    label: "Name",
    sortable: true,
    fill: true,
    minWidth: 220,
    mobile: "main",
    cell: ({ person, admin, capo }) => (
      <>
        <PersonCell name={personName(person)} secondary={person.course?.name} secondaryPublic />
        <span className="mt-2 hidden flex-wrap items-center gap-1.5 pl-11 max-shell:flex">
          {person.campus ? <Chip>{CAMPUS_LABEL[person.campus]}</Chip> : null}
          {capo?.capoScope ? <Chip>Capo Admin · {capo.capoScope}</Chip> : null}
          {admin.capoOfReference ? (
            <span className="text-xs text-(--pn-fg-muted)">
              Capo Admin: <Sensitive>{admin.capoOfReference.name}</Sensitive>
            </span>
          ) : null}
          <AssignmentBadge assignment={admin} />
        </span>
      </>
    ),
  },
  {
    id: "capoOfReference",
    label: "Capo Admin of reference",
    width: 208,
    mobile: "hidden",
    cell: ({ admin, capo }) =>
      capo ? (
        <TruncatedChip label={`Capo Admin · ${capo.capoScope ?? ""}`} />
      ) : admin.capoOfReference ? (
        <span className="block truncate">
          <Sensitive>{admin.capoOfReference.name}</Sensitive>
        </span>
      ) : (
        <Unset />
      ),
  },
  {
    id: "telegram",
    label: "Telegram",
    width: 176,
    priority: 2,
    mobile: "hidden",
    cell: ({ person }) => <TelegramAccount telegram={person.telegram} size="cell" />,
  },
  {
    id: "account",
    label: "Account",
    width: 168,
    priority: 3,
    mobile: "hidden",
    cell: ({ person }) => <StateBadge state={accountState(person.account, invites.get(person.id))} />,
  },
  ...(canReadSoci ? [socioColumn((row: AdminSummary) => row.person, 5)] : []),
  {
    id: "campus",
    label: "Campus",
    width: 120,
    priority: 6,
    mobile: "hidden",
    cell: ({ person }) => (person.campus ? CAMPUS_LABEL[person.campus] : <Unset />),
  },
  {
    id: "since",
    label: "Since",
    sortable: true,
    width: 128,
    priority: 7,
    mobile: "hidden",
    cell: ({ admin }) => <span className="whitespace-nowrap">{formatDay(admin.since)}</span>,
  },
  {
    id: "status",
    label: "With Auth",
    width: 184,
    priority: 4,
    mobile: "hidden",
    cell: ({ admin }) => <AssignmentBadge assignment={admin} showApplied />,
  },
]

const capoColumns: DataTableColumn<CapoSummary>[] = [
  {
    id: "name",
    label: "Name",
    sortable: true,
    fill: true,
    minWidth: 220,
    mobile: "main",
    cell: ({ person, capo }) => (
      <>
        <PersonCell name={personName(person)} secondary={capo.capoScope} secondaryPublic />
        <span className="mt-2 hidden flex-wrap items-center gap-1.5 pl-11 max-shell:flex">
          <AssignmentBadge assignment={capo} />
        </span>
        {capo.status === "refused" ? (
          <span className="mt-1 block pl-11">
            <RefusalText refusal={capo.refusal} />
          </span>
        ) : null}
      </>
    ),
  },
  {
    id: "admins",
    label: "Their admins",
    width: 232,
    mobile: "full",
    cell: ({ admins }) =>
      admins.length ? (
        <ChipOverflow
          items={admins.map((admin) => admin.name)}
          max={2}
          itemLabel={(admin) => admin}
          sensitive
          renderItem={(admin) => <TruncatedChip key={admin} label={admin} sensitive />}
        />
      ) : (
        <Unset />
      ),
  },
  {
    id: "telegram",
    label: "Telegram",
    width: 176,
    priority: 2,
    mobile: "hidden",
    cell: ({ person }) => <TelegramAccount telegram={person.telegram} size="cell" />,
  },
  {
    id: "since",
    label: "Since",
    sortable: true,
    width: 128,
    priority: 4,
    mobile: "hidden",
    cell: ({ capo }) => <span className="whitespace-nowrap">{formatDay(capo.since)}</span>,
  },
  {
    id: "status",
    label: "With Auth",
    width: 184,
    priority: 3,
    mobile: "hidden",
    cell: ({ capo }) => <AssignmentBadge assignment={capo} showApplied />,
  },
]

function sortBy<T extends { person: PersonRow }>(rows: T[], sort: TableSort, since: (row: T) => string) {
  const sign = sort.direction === "asc" ? 1 : -1
  return rows.toSorted(
    (a, b) =>
      (sort.column === "since"
        ? since(a).localeCompare(since(b))
        : personName(a.person).localeCompare(personName(b.person))) * sign
  )
}

/**
 * People › Admins: the current admins of the Telegram groups with their Capo Admin of reference, and the Capo Admins
 * with their scope and admins. Each role shows where it stands with PoliNetwork Auth.
 */
export function AdminsPage({
  admins,
  capos,
  people,
  invites,
}: {
  admins: AdminSummary[]
  capos: CapoSummary[]
  people: PersonRow[]
  /** Open and expired invites, which tell Send from Resend. */
  invites: Invite[]
}) {
  const canWrite = useCan("people:write")
  const canAppoint = useCan("people:appoint")
  const canReadSoci = useCan("soci:read")
  const unlessPrivate = useUnlessPrivate()
  const [tab, setTab] = useState<Tab>("admins")
  const [capoFilter, setCapoFilter] = useState<string | null>(null)
  const [telegramFilter, setTelegramFilter] = useState<TelegramFilter | null>(null)
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase())
  const [sort, setSort] = useState(DEFAULT_SORT)
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const assign = useDialogState()
  const appoint = useDialogState()
  const adminDialog = useDialog<AdminDialog>()
  const capoDialog = useDialog<CapoDialog>()
  const [selected, setSelected] = useState<ReadonlySet<string | number>>(new Set())
  const bulk = useDialog<{ action: BulkAction; people: PersonRow[] }>()
  const invitesById: InvitesById = new Map(invites.map((invite) => [invite.personId, invite]))

  const filteredAdmins = admins.filter(
    (row) =>
      (capoFilter === null ||
        (capoFilter === NO_CAPO
          ? !row.admin.capoOfReference && !row.capo
          : row.admin.capoOfReference?.id === capoFilter)) &&
      (telegramFilter === null || TELEGRAM_TEST[telegramFilter](row.person)) &&
      matches(row.person, deferredQuery, [row.admin.capoOfReference?.name ?? null, row.person.course?.name ?? null])
  )
  const filteredCapos = capos.filter((row) => matches(row.person, deferredQuery, [row.capo.capoScope]))
  const sortedAdmins = sortBy(filteredAdmins, sort, (row) => row.admin.since)
  const sortedCapos = sortBy(filteredCapos, sort, (row) => row.capo.since)
  const total = tab === "admins" ? sortedAdmins.length : sortedCapos.length
  const narrowed = deferredQuery !== "" || (tab === "admins" && (capoFilter !== null || telegramFilter !== null))
  // Only the selected rows the search and filters show: an action never reaches rows out of sight.
  const selectedPeople = filteredAdmins.filter((row) => selected.has(row.person.id)).map((row) => row.person)
  const targets = bulkTargets(selectedPeople, invitesById)

  const linked = (person: PersonRow) => person.account.status === "linked"
  const option = (person: PersonRow) => ({ id: person.id, name: personName(person), linked: linked(person) })
  const adminCandidates = people.filter((person) => !currentAdmin(person) && !waitingForAuth(person)).map(option)
  const capoCandidates = admins
    .filter((row) => !row.capo && !waitingForAuth(row.person))
    .map((row) => option(row.person))

  /** A new search, filter or tab starts a new selection, so an action never reaches rows out of sight. */
  function resetPage<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value)
      setPage(1)
      setSelected(new Set())
    }
  }

  function clearFilters() {
    setQuery("")
    setCapoFilter(null)
    setTelegramFilter(null)
    setPage(1)
    setSelected(new Set())
  }

  const pagination = {
    page,
    pageSize,
    total,
    onPage: setPage,
    onPageSize: (size: number) => {
      setPageSize(size)
      setPage(1)
    },
  }
  const pageOf = <T,>(rows: T[]) => rows.slice((page - 1) * pageSize, page * pageSize)

  const noMatch = (
    <EmptyState
      icon={ShieldUser}
      title="Nothing matches"
      text="Try another search or remove the filter."
      action={
        <Button size="sm" variant="ghost" className={buttonMotion} onClick={clearFilters}>
          Clear filters
        </Button>
      }
    />
  )

  return (
    <>
      <PageBar
        description={`${pluralize(admins.length, "admin")} · ${pluralize(capos.length, "Capo Admin")}`}
        right={
          tab === "admins" ? (
            canWrite ? (
              <Button size="sm" className={buttonMotion} onClick={assign.show}>
                <ShieldPlus data-icon="inline-start" />
                Make admin
              </Button>
            ) : undefined
          ) : canAppoint ? (
            <Button size="sm" className={buttonMotion} onClick={appoint.show}>
              <Crown data-icon="inline-start" />
              Appoint Capo Admin
            </Button>
          ) : undefined
        }
        left={
          <Toolbar
            search={{
              value: query,
              onChange: resetPage(setQuery),
              placeholder: tab === "admins" ? "Search admins or courses…" : "Search Capo Admins or scopes…",
            }}
            filters={
              <>
                <SegmentedControl<Tab>
                  label="Show"
                  items={[
                    { value: "admins", label: "Admins", count: admins.length },
                    { value: "capos", label: "Capo Admins", count: capos.length },
                  ]}
                  value={tab}
                  onValueChange={(value) => {
                    setTab(value)
                    setSort(DEFAULT_SORT)
                    setPage(1)
                    setSelected(new Set())
                  }}
                />
                {tab === "admins" ? (
                  <FilterMenu<string>
                    label="Capo Admin"
                    allLabel="Any Capo Admin"
                    value={capoFilter}
                    onChange={resetPage(setCapoFilter)}
                    options={[
                      {
                        value: NO_CAPO,
                        label: "No Capo Admin",
                        count: admins.filter((row) => !row.admin.capoOfReference && !row.capo).length,
                      },
                      ...capos.map((row) => ({
                        value: row.person.id,
                        label: `${personName(row.person)}${row.capo.capoScope ? ` · ${row.capo.capoScope}` : ""}`,
                        sensitive: true,
                        count: row.admins.length,
                      })),
                    ]}
                  />
                ) : null}
                {tab === "admins" ? (
                  <FilterMenu<TelegramFilter>
                    label="Telegram"
                    allLabel="Any Telegram"
                    value={telegramFilter}
                    onChange={resetPage(setTelegramFilter)}
                    options={(["linked", "not_linked"] as const).map((telegram) => ({
                      value: telegram,
                      label: TELEGRAM_FILTER_LABEL[telegram],
                      count: admins.filter((row) => TELEGRAM_TEST[telegram](row.person)).length,
                    }))}
                  />
                ) : null}
              </>
            }
            count={
              narrowed ? (
                tab === "admins" ? (
                  <Count value={filteredAdmins.length} total={admins.length} noun="admin" plural="admins" />
                ) : (
                  <Count value={filteredCapos.length} total={capos.length} noun="Capo Admin" plural="Capo Admins" />
                )
              ) : undefined
            }
          />
        }
      />
      <PageContent>
        {tab === "admins" && canWrite ? (
          <SelectionBar
            selected={selectedPeople.length}
            matching={sortedAdmins.length}
            counts={{
              invite: targets.invite.length,
              resend: targets.resend.length,
              revoke: targets.revoke.length,
              admin: targets.admin.length,
              team: targets.team.length,
            }}
            onSelectAll={() => setSelected(new Set(sortedAdmins.map((row) => row.person.id)))}
            onClear={() => setSelected(new Set())}
            onAction={(action) => bulk.show({ action, people: targets[action] })}
          />
        ) : null}
        {tab === "admins" ? (
          <DataTable
            label="Admins"
            columns={adminColumns(invitesById, canReadSoci && hasSocioNumbers(admins.map((row) => row.person)))}
            rows={pageOf(sortedAdmins)}
            selection={canWrite ? { selected, onChange: setSelected } : undefined}
            getRowId={(row) => row.person.id}
            rowLabel={(row) => unlessPrivate(personName(row.person), "person")}
            rowHref={(row) => `/dashboard/people/${row.person.id}`}
            sort={sort}
            onSort={(next) => {
              setSort(next)
              setPage(1)
            }}
            actions={(row) => {
              const waiting = waitingForAuth(row.person)
              return (
                <RowActions>
                  <OpenInTelegramButton name={personName(row.person)} telegram={row.person.telegram} />
                  <ActionMenu
                    keepSlot
                    label={unlessPrivate(`More actions for ${personName(row.person)}`, "More actions for the person")}
                    actions={[
                      canWrite &&
                        !row.capo && {
                          label: "Capo Admin of reference",
                          ariaLabel: unlessPrivate(
                            `Capo Admin of reference for ${personName(row.person)}`,
                            "Capo Admin of reference for the person"
                          ),
                          icon: UserRoundCog,
                          onClick: () => adminDialog.show({ kind: "capoRef", row }),
                        },
                      canAppoint &&
                        !row.capo &&
                        !waiting && {
                          label: "Appoint as Capo Admin",
                          ariaLabel: unlessPrivate(
                            `Appoint ${personName(row.person)} as Capo Admin`,
                            "Appoint the person as Capo Admin"
                          ),
                          icon: Crown,
                          onClick: () => adminDialog.show({ kind: "appointCapo", row }),
                        },
                      // A Capo Admin's appointment ends first, from Capo Admins.
                      canWrite &&
                        !row.capo &&
                        !waiting && {
                          label: "End admin role",
                          ariaLabel: unlessPrivate(
                            `End the admin role of ${personName(row.person)}`,
                            "End the person's admin role"
                          ),
                          icon: UserMinus,
                          destructive: true,
                          onClick: () => adminDialog.show({ kind: "end", row }),
                        },
                    ]}
                  />
                </RowActions>
              )
            }}
            actionsWidth={96}
            pagination={pagination}
            empty={
              narrowed ? (
                noMatch
              ) : (
                <EmptyState
                  icon={ShieldUser}
                  title="No admins yet"
                  text="Admins appear here when you make someone an admin."
                />
              )
            }
          />
        ) : (
          <DataTable
            label="Capo Admins"
            columns={capoColumns}
            rows={pageOf(sortedCapos)}
            getRowId={(row) => row.person.id}
            rowLabel={(row) => unlessPrivate(personName(row.person), "person")}
            rowHref={(row) => `/dashboard/people/${row.person.id}`}
            sort={sort}
            onSort={(next) => {
              setSort(next)
              setPage(1)
            }}
            actions={(row) => (
              <RowActions>
                <OpenInTelegramButton name={personName(row.person)} telegram={row.person.telegram} />
                <ActionMenu
                  keepSlot
                  label={unlessPrivate(`More actions for ${personName(row.person)}`, "More actions for the person")}
                  actions={[
                    canAppoint && {
                      label: "Change scope",
                      ariaLabel: unlessPrivate(
                        `Change the scope of ${personName(row.person)}`,
                        "Change the person's scope"
                      ),
                      icon: Pencil,
                      onClick: () => capoDialog.show({ kind: "scope", row }),
                    },
                    canAppoint &&
                      !waitingForAuth(row.person) && {
                        label: "End Capo Admin role",
                        ariaLabel: unlessPrivate(
                          `End the Capo Admin role of ${personName(row.person)}`,
                          "End the person's Capo Admin role"
                        ),
                        icon: Crown,
                        destructive: true,
                        onClick: () => capoDialog.show({ kind: "end", row }),
                      },
                  ]}
                />
              </RowActions>
            )}
            actionsWidth={96}
            pagination={pagination}
            empty={
              narrowed ? (
                noMatch
              ) : (
                <EmptyState
                  icon={Crown}
                  title="No Capo Admins yet"
                  text="Appoint an admin as Capo Admin to coordinate other admins."
                />
              )
            }
          />
        )}
      </PageContent>
      {canWrite && bulk.target ? (
        <BulkActionDialog
          key={`bulk-${bulk.key}`}
          open={bulk.open}
          onOpenChange={bulk.onOpenChange}
          action={bulk.target.action}
          people={bulk.target.people}
          capos={capos}
          canAppoint={canAppoint}
          onDone={() => setSelected(new Set())}
        />
      ) : null}
      {canWrite ? (
        <AssignAdminDialog
          key={`assign-${assign.key}`}
          open={assign.open}
          onOpenChange={assign.onOpenChange}
          candidates={adminCandidates}
          capos={capos}
        />
      ) : null}
      {canAppoint ? (
        <AppointCapoDialog
          key={`appoint-${appoint.key}`}
          open={appoint.open}
          onOpenChange={appoint.onOpenChange}
          candidates={capoCandidates}
        />
      ) : null}
      {adminDialog.target ? (
        adminDialog.target.kind === "end" ? (
          <EndAdminDialog
            key={`end-${adminDialog.key}`}
            open={adminDialog.open}
            onOpenChange={adminDialog.onOpenChange}
            target={{ personId: adminDialog.target.row.person.id, name: personName(adminDialog.target.row.person) }}
            linked={linked(adminDialog.target.row.person)}
          />
        ) : adminDialog.target.kind === "capoRef" ? (
          <CapoOfReferenceDialog
            key={`ref-${adminDialog.key}`}
            open={adminDialog.open}
            onOpenChange={adminDialog.onOpenChange}
            target={{ personId: adminDialog.target.row.person.id, name: personName(adminDialog.target.row.person) }}
            current={adminDialog.target.row.admin.capoOfReference?.id ?? null}
            capos={capos}
          />
        ) : (
          <AppointCapoDialog
            key={`appoint-row-${adminDialog.key}`}
            open={adminDialog.open}
            onOpenChange={adminDialog.onOpenChange}
            person={option(adminDialog.target.row.person)}
          />
        )
      ) : null}
      {capoDialog.target ? (
        capoDialog.target.kind === "scope" ? (
          <CapoScopeDialog
            key={`scope-${capoDialog.key}`}
            open={capoDialog.open}
            onOpenChange={capoDialog.onOpenChange}
            target={{ personId: capoDialog.target.row.person.id, name: personName(capoDialog.target.row.person) }}
            scope={capoDialog.target.row.capo.capoScope ?? ""}
          />
        ) : (
          <EndCapoDialog
            key={`end-capo-${capoDialog.key}`}
            open={capoDialog.open}
            onOpenChange={capoDialog.onOpenChange}
            target={{ personId: capoDialog.target.row.person.id, name: personName(capoDialog.target.row.person) }}
            linked={linked(capoDialog.target.row.person)}
            scope={capoDialog.target.row.capo.capoScope ?? ""}
          />
        )
      ) : null}
    </>
  )
}
