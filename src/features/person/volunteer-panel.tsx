import { Link } from "@tanstack/react-router"
import {
  Combine,
  Crown,
  History,
  NotebookPen,
  Pencil,
  Plus,
  ShieldUser,
  Trash2,
  UserMinus,
  UserPlus,
  UserRoundCog,
  Users,
} from "lucide-react"

import {
  buttonMotion,
  Chip,
  InlineAlert,
  inlineLink,
  KeyValueList,
  type KeyValueItem,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  SectionCard,
  SectionEmpty,
  Sensitive,
  SensitiveDetails,
  Unset,
} from "@/components/primitives"
import { useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import {
  AppointCapoDialog,
  AssignAdminDialog,
  CapoOfReferenceDialog,
  CapoScopeDialog,
  EndAdminDialog,
  EndCapoDialog,
} from "@/features/people/admin-dialogs"
import { DeletePersonDialog } from "@/features/people/delete-person-dialog"
import { MergeRecordsDialog } from "@/features/people/merge-records-dialog"
import { NotesDialog } from "@/features/people/notes-dialog"
import {
  assignmentLabel,
  CAMPUS_LABEL,
  courseDetail,
  currentAdmin,
  currentCapo,
  currentTeams,
  endedBeforeApproval,
  formatDay,
  isTeamAssignment,
  openAssignments,
  openRefusals,
  personName,
  representativeSeats,
  teamName,
  type TeamAssignment,
  waitingForAuth,
} from "@/features/people/people-format"
import { useDialog, useDialogState } from "@/features/people/people-hooks"
import {
  ActionMenu,
  AssignmentBadge,
  hidingIn,
  type MenuAction,
  RefusalText,
  Row,
  RowIcon,
  Rows,
  StateBadge,
} from "@/features/people/people-ui"
import { PersonDialog } from "@/features/people/person-dialog"
import {
  AddToTeamDialog,
  EditTeamFieldsDialog,
  EndTeamMembershipDialog,
  type TeamMemberTarget,
} from "@/features/people/team-dialogs"
import {
  type Assignment,
  type PersonDetail,
  type PersonRecord,
  type PersonRow,
  TEAM_IDS,
  teamFields,
  type TeamSummary,
} from "@/features/people/types"

import { CopyValue, Disclosure, PanelColumns, RetryAlert, TabLink } from "./person-ui"
import type { PersonOrigin } from "./person-view"

type RoleDialog =
  | { kind: "assignAdmin" | "endAdmin" | "capoRef" | "appointCapo" | "capoScope" | "endCapo" }
  | { kind: "teamFields" | "endTeam"; target: TeamMemberTarget }

const KIND_ICON = { admin: ShieldUser, capo: Crown, team: Users }

/** What they do for the association: the roles and where each stands with PoliNetwork Auth, their profile, HR's notes. */
export function VolunteerPanel({
  record,
  origin,
  people,
  teams,
}: {
  record: PersonDetail
  origin: PersonOrigin
  /** `null`: couldn't be read. */
  people: readonly PersonRow[] | null
  teams: readonly TeamSummary[] | null
}) {
  return (
    <div className="flex flex-col gap-4">
      <UnreadLists people={people} teams={teams} />
      <RecordAlerts record={record} origin={origin} />
      <PanelColumns
        main={
          <>
            <RolesCard record={record} teams={teams} />
            <NotesCard record={record} />
          </>
        }
        aside={<ProfileCard record={record} />}
      />
      <ManageRecordCard record={record} people={people} />
    </div>
  )
}

/** Without the teams, a taken Lead role would look free; without the records there is nobody to merge with. */
function UnreadLists({ people, teams }: { people: readonly PersonRow[] | null; teams: readonly TeamSummary[] | null }) {
  const canWrite = useCan("people:write")
  if (!canWrite || (people && teams)) return null
  return (
    <RetryAlert>
      {!teams && !people
        ? "The teams and the other records can't be read right now: Add to team and Merge are off."
        : !teams
          ? "The teams can't be read right now: Add to team is off."
          : "The other records can't be read right now: Merge is off."}
    </RetryAlert>
  )
}

/** Only what someone has to act on, or wait for: a record without roles says so in its tab and in its card. */
function RecordAlerts({ record, origin }: { record: PersonDetail; origin: PersonOrigin }) {
  const refusals = openRefusals(record)
  const waiting = waitingForAuth(record)
  const linked = record.account.status === "linked"
  const pending = !linked && record.assignments.some((a) => a.endedOn === null && a.status === "pending")
  if (!refusals.length && !waiting && !pending && !record.needsAttention) return null
  return (
    <div className="flex flex-col gap-2">
      {record.needsAttention ? (
        <InlineAlert tone="warning">
          {/* It may name the person whose account this one was merged into. */}
          <Sensitive>{record.needsAttention}</Sensitive>
        </InlineAlert>
      ) : null}
      {refusals.map((assignment) => (
        <InlineAlert key={assignment.id} tone="danger">
          PoliNetwork Auth refused to {assignment.change === "start" ? "give" : "take back"} the{" "}
          {assignmentLabel(assignment)} role:{" "}
          {assignment.refusal ? <SensitiveDetails>{assignment.refusal}</SensitiveDetails> : "no reason given"}
          {/[.!?]$/.test(assignment.refusal ?? "") ? "" : "."}
          {assignment.change === "start" ? " Someone with clearance can assign it again." : ""}
        </InlineAlert>
      ))}
      {waiting ? (
        <InlineAlert tone="info">
          A role change is waiting for PoliNetwork Auth. Other role changes for{" "}
          <Sensitive>{record.firstName}</Sensitive> wait until it answers.
        </InlineAlert>
      ) : null}
      {pending ? (
        <InlineAlert tone="neutral">
          <Sensitive>{record.firstName}</Sensitive>'s roles wait until the record is linked to an account: send an
          invite or link one by hand in{" "}
          <TabLink origin={origin} tab="accounts" className={inlineLink}>
            Accounts
          </TabLink>
          .
        </InlineAlert>
      ) : null}
    </div>
  )
}

/* ------------------------------------------------------------------------------------------------- Roles */

/** "Since 6 Oct 2026", or when and why it ended. */
function assignmentMeta(assignment: Assignment) {
  // A start Auth refused never took effect: its end date and reason only repeat the refusal.
  if (assignment.status === "refused" && assignment.change === "start") return `Assigned ${formatDay(assignment.since)}`
  const dates =
    assignment.endedOn && assignment.status !== "sent"
      ? `${formatDay(assignment.since)} – ${formatDay(assignment.endedOn)}`
      : `Since ${formatDay(assignment.since)}`
  return assignment.endReason ? (
    <>
      {dates}. <Sensitive>{assignment.endReason}</Sensitive>
    </>
  ) : (
    dates
  )
}

function TeamFieldValues({ assignment }: { assignment: TeamAssignment }) {
  const fields = teamFields(assignment.team)
  if (!fields.length) return null
  return (
    <span className="flex flex-wrap gap-x-4 gap-y-1">
      {fields.map((field) => {
        const value = assignment.fields[field.key]
        const text = Array.isArray(value) ? value.join(", ") : value
        return (
          <span key={field.key}>
            <span className="text-(--pn-fg-muted)">{field.label} </span>
            {text ? (
              <span className={field.mono ? "font-mono" : undefined}>
                {field.kind === "text" ? <Sensitive>{text}</Sensitive> : text}
              </span>
            ) : (
              <Unset />
            )}
          </span>
        )
      })}
    </span>
  )
}

function RolesCard({ record, teams: teamSummaries }: { record: PersonDetail; teams: readonly TeamSummary[] | null }) {
  const canWrite = useCan("people:write")
  const canAppoint = useCan("people:appoint")
  const name = personName(record)
  const linked = record.account.status === "linked"
  const admin = currentAdmin(record)
  const capo = currentCapo(record)
  const teams = currentTeams(record)
  const waiting = waitingForAuth(record)
  const open = openAssignments(record)
  const past = record.assignments.filter((assignment) => !open.includes(assignment))
  const option = { id: record.id, name, linked }
  const addTeam = useDialogState()
  const roleDialog = useDialog<RoleDialog>()

  function teamTarget(assignment: TeamAssignment): TeamMemberTarget {
    return { personId: record.id, name, team: assignment.team, fields: assignment.fields, linked }
  }

  /**
   * The actions on one current role. While a change waits for Auth, only those that stay in People (Capo Admin of
   * reference, scope, team fields): the backend refuses another role change until Auth answers.
   */
  function roleActions(assignment: Assignment): (MenuAction | false)[] {
    if (assignment.endedOn !== null) return []
    if (assignment.kind === "admin")
      return [
        canWrite && {
          label: "Capo Admin of reference",
          icon: UserRoundCog,
          onClick: () => roleDialog.show({ kind: "capoRef" }),
        },
        canAppoint &&
          !capo &&
          !waiting && {
            label: "Appoint as Capo Admin",
            icon: Crown,
            onClick: () => roleDialog.show({ kind: "appointCapo" }),
          },
        // The backend ends the Capo Admin role first: offering it here would only fail.
        canWrite &&
          !capo &&
          !waiting && {
            label: "End admin role",
            icon: UserMinus,
            destructive: true,
            onClick: () => roleDialog.show({ kind: "endAdmin" }),
          },
      ]
    if (assignment.kind === "capo")
      return [
        canAppoint && { label: "Change scope", icon: Pencil, onClick: () => roleDialog.show({ kind: "capoScope" }) },
        canAppoint &&
          !waiting && {
            label: "End Capo Admin role",
            icon: Crown,
            destructive: true,
            onClick: () => roleDialog.show({ kind: "endCapo" }),
          },
      ]
    if (!isTeamAssignment(assignment)) return []
    return [
      canWrite && {
        label: "Edit team fields",
        ariaLabel: `Edit the ${teamName(assignment.team)} team fields`,
        icon: Pencil,
        onClick: () => roleDialog.show({ kind: "teamFields", target: teamTarget(assignment) }),
      },
      (assignment.teamRole === "lead" ? canAppoint : canWrite) &&
        !waiting && {
          label: "End membership",
          ariaLabel: `End the ${teamName(assignment.team)} membership`,
          icon: UserMinus,
          destructive: true,
          onClick: () => roleDialog.show({ kind: "endTeam", target: teamTarget(assignment) }),
        },
    ]
  }

  const addActions: (MenuAction | false)[] = waiting
    ? []
    : [
        canWrite &&
          !admin && { label: "Make admin", icon: ShieldUser, onClick: () => roleDialog.show({ kind: "assignAdmin" }) },
        canAppoint &&
          admin !== null &&
          !capo && {
            label: "Appoint as Capo Admin",
            icon: Crown,
            onClick: () => roleDialog.show({ kind: "appointCapo" }),
          },
        canWrite &&
          teamSummaries !== null &&
          teams.length < TEAM_IDS.length && { label: "Add to team", icon: UserPlus, onClick: addTeam.show },
      ]

  return (
    <SectionCard title="Roles" padding="flush" action={<AddRole actions={addActions} />}>
      {open.length ? (
        <Rows>
          {open.map((assignment) => (
            <Row
              key={assignment.id}
              lead={<RowIcon icon={KIND_ICON[assignment.kind]} />}
              title={
                isTeamAssignment(assignment) ? (
                  <>
                    <Link
                      to="/dashboard/people/teams/$teamId"
                      params={{ teamId: assignment.team }}
                      className="hover:text-(--pn-accent)"
                    >
                      {teamName(assignment.team)}
                    </Link>
                    <Chip>{assignment.teamRole === "lead" ? "Lead" : "Member"}</Chip>
                  </>
                ) : (
                  assignmentLabel(assignment)
                )
              }
              meta={assignmentMeta(assignment)}
              detail={<RoleDetail assignment={assignment} />}
              end={
                <>
                  <AssignmentBadge assignment={assignment} showApplied />
                  <ActionMenu label={`${assignmentLabel(assignment)} actions`} actions={roleActions(assignment)} />
                </>
              }
            />
          ))}
        </Rows>
      ) : (
        <SectionEmpty
          title="No current roles"
          hint={past.length ? "The record stays for their past ones." : undefined}
        />
      )}
      {past.length ? (
        <Disclosure label={`${past.length} past ${past.length === 1 ? "role" : "roles"}`}>
          <Rows>
            {past.map((assignment) => (
              <PastRole key={assignment.id} assignment={assignment} />
            ))}
          </Rows>
        </Disclosure>
      ) : null}

      {canWrite && teamSummaries ? (
        <AddToTeamDialog
          key={`add-team-${addTeam.key}`}
          open={addTeam.open}
          onOpenChange={addTeam.onOpenChange}
          teams={TEAM_IDS.filter((team) => !teams.some((assignment) => assignment.team === team))}
          availability={teamSummaries}
          person={option}
          canAppoint={canAppoint}
        />
      ) : null}
      {roleDialog.target ? <RoleDialogs dialog={roleDialog} person={record} option={option} /> : null}
    </SectionCard>
  )
}

function RoleDetail({ assignment }: { assignment: Assignment }) {
  return (
    <span className="flex flex-col gap-1">
      {assignment.kind === "admin" ? (
        <span>
          {assignment.capoOfReference ? (
            <>
              <span className="text-(--pn-fg-muted)">Capo Admin of reference </span>
              <Link
                to="/dashboard/people/$personId"
                params={{ personId: assignment.capoOfReference.id }}
                className="text-(--pn-accent) hover:underline"
              >
                <Sensitive>{assignment.capoOfReference.name}</Sensitive>
              </Link>
            </>
          ) : (
            <span className="text-(--pn-fg-muted)">No Capo Admin of reference</span>
          )}
        </span>
      ) : null}
      {isTeamAssignment(assignment) ? <TeamFieldValues assignment={assignment} /> : null}
      {/* A refusal is the alert above the card, word for word: only a role waiting for HR explains itself here. */}
      {assignment.status === "needs_approval" ? <RefusalText refusal={assignment.refusal} /> : null}
    </span>
  )
}

function PastRole({ assignment }: { assignment: Assignment }) {
  const refused = assignment.status === "refused" || assignment.status === "needs_approval"
  return (
    <Row
      lead={<RowIcon icon={History} />}
      title={<span className="text-(--pn-fg-muted)">{assignmentLabel(assignment)}</span>}
      meta={assignmentMeta(assignment)}
      detail={refused ? <RefusalText refusal={assignment.refusal} /> : undefined}
      end={
        endedBeforeApproval(assignment) ? (
          <StateBadge state={{ label: "Ended before approval", tone: "neutral" }} />
        ) : assignment.status === "refused" ? (
          <AssignmentBadge assignment={assignment} />
        ) : undefined
      }
    />
  )
}

/** Named after the one role that can be added, or a menu of them. */
function AddRole({ actions }: { actions: (MenuAction | false)[] }) {
  const available = actions.filter((action) => action !== false)
  const [only] = available
  if (!only) return null
  if (available.length === 1)
    return (
      <Button size="sm" variant="outline" className={buttonMotion} onClick={only.onClick}>
        <only.icon data-icon="inline-start" />
        {only.label}
      </Button>
    )
  return (
    <Menu>
      <MenuTrigger
        render={
          <Button size="sm" variant="outline" className={buttonMotion}>
            <Plus data-icon="inline-start" />
            Add role
          </Button>
        }
      />
      <MenuContent>
        {available.map((action) => (
          <MenuItem key={action.label} onClick={action.onClick}>
            <action.icon />
            {action.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  )
}

/** The dialog of the role action that was chosen. */
function RoleDialogs({
  dialog,
  person,
  option,
}: {
  dialog: ReturnType<typeof useDialog<RoleDialog>>
  person: PersonRecord
  option: { id: string; name: string; linked: boolean }
}) {
  const state = { open: dialog.open, onOpenChange: dialog.onOpenChange }
  const target = { personId: option.id, name: option.name }
  const choice = dialog.target
  if (!choice) return null
  const admin = currentAdmin(person)
  const capo = currentCapo(person)
  switch (choice.kind) {
    case "assignAdmin":
      return <AssignAdminDialog key={`assign-${dialog.key}`} {...state} person={option} />
    case "endAdmin":
      return <EndAdminDialog key={`end-${dialog.key}`} {...state} target={target} linked={option.linked} />
    case "capoRef":
      return (
        <CapoOfReferenceDialog
          key={`ref-${dialog.key}`}
          {...state}
          target={target}
          current={admin?.capoOfReference?.id ?? null}
        />
      )
    case "appointCapo":
      return <AppointCapoDialog key={`appoint-${dialog.key}`} {...state} person={option} />
    case "capoScope":
      return <CapoScopeDialog key={`scope-${dialog.key}`} {...state} target={target} scope={capo?.capoScope ?? ""} />
    case "endCapo":
      return (
        <EndCapoDialog
          key={`end-capo-${dialog.key}`}
          {...state}
          target={target}
          linked={option.linked}
          scope={capo?.capoScope ?? ""}
        />
      )
    case "teamFields":
      return <EditTeamFieldsDialog key={`fields-${dialog.key}`} {...state} target={choice.target} />
    case "endTeam":
      return <EndTeamMembershipDialog key={`end-team-${dialog.key}`} {...state} target={choice.target} />
  }
}

/* ----------------------------------------------------------------------------------------- Profile, notes */

function ProfileCard({ record }: { record: PersonDetail }) {
  const canWrite = useCan("people:write")
  const edit = useDialogState()
  const seats = representativeSeats(record)
  const items: KeyValueItem[] = [
    {
      key: "Course",
      value: record.course?.name ?? null,
      hint: record.course
        ? `${courseDetail(record.course)}${record.course.active ? "" : " · No longer offered"}`
        : undefined,
    },
    { key: "Campus", value: record.campus ? CAMPUS_LABEL[record.campus] : null },
    {
      key: "Associations",
      value: record.otherAssociations.length ? (
        <span className="flex flex-wrap gap-1.5">
          {record.otherAssociations.map((name) => (
            <Chip key={name} className="max-w-full">
              <span className="truncate">{name}</span>
            </Chip>
          ))}
        </span>
      ) : null,
    },
    {
      key: "Representative",
      value: seats.length ? (
        <span className="flex flex-col">
          {seats.map((seat) => (
            <span key={seat} className="[overflow-wrap:anywhere]">
              {seat}
            </span>
          ))}
        </span>
      ) : (
        <span className="text-(--pn-fg-muted)">No</span>
      ),
    },
    { key: "Record ID", value: <CopyValue value={record.id} what="Record ID" />, mono: true },
  ]
  return (
    <SectionCard
      title="Profile"
      action={
        canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            className={buttonMotion}
            aria-label="Edit contacts and profile"
            onClick={edit.show}
          >
            <Pencil data-icon="inline-start" />
            Edit
          </Button>
        ) : undefined
      }
    >
      <KeyValueList items={items} />
      {canWrite ? (
        <PersonDialog key={`edit-${edit.key}`} open={edit.open} onOpenChange={edit.onOpenChange} person={record} />
      ) : null}
    </SectionCard>
  )
}

function NotesCard({ record }: { record: PersonDetail }) {
  const canWrite = useCan("people:write")
  const notes = useDialogState()
  return (
    <SectionCard
      title="HR notes"
      action={
        canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            className={buttonMotion}
            aria-label={record.notes ? "Edit HR notes" : undefined}
            onClick={notes.show}
          >
            <NotebookPen data-icon="inline-start" />
            {record.notes ? "Edit" : "Add note"}
          </Button>
        ) : undefined
      }
    >
      {record.notes ? (
        <p className="max-w-[72ch] text-[14px] leading-[22px] [overflow-wrap:anywhere] whitespace-pre-line">
          <Sensitive>{record.notes}</Sensitive>
        </p>
      ) : (
        <p className="text-[13px] text-(--pn-fg-muted)">No notes yet.</p>
      )}
      {canWrite ? (
        <NotesDialog
          key={`notes-${notes.key}`}
          open={notes.open}
          onOpenChange={notes.onOpenChange}
          personId={record.id}
          notes={record.notes}
        />
      ) : null}
    </SectionCard>
  )
}

/* ------------------------------------------------------------------------------------------ Manage record */

/** Rare and serious, so closed until asked for. */
function ManageRecordCard({ record, people }: { record: PersonDetail; people: readonly PersonRow[] | null }) {
  const canWrite = useCan("people:write")
  const canLink = useCan("people:link")
  const canDelete = useCan("people:delete")
  const merge = useDialogState()
  const remove = useDialogState()
  const name = personName(record)
  if (!canWrite && !canDelete) return null
  return (
    <SectionCard padding="flush">
      <Disclosure
        label="Manage record"
        note={canWrite && canDelete ? "Merge or delete" : canWrite ? "Merge" : "Delete"}
      >
        <div className="flex flex-col divide-y divide-(--pn-line) px-4">
          {canWrite ? (
            <div className="flex flex-wrap items-start justify-between gap-3 py-4">
              <p className="max-w-prose min-w-48 flex-1 text-[13px] text-(--pn-fg-muted)">
                Two records for <Sensitive>{record.firstName}</Sensitive>, for example one HR made and one People
                created for a role given in PoliNetwork Auth? Merge them into one: roles, notes, history and the link
                move.
              </p>
              <Button size="sm" variant="outline" className={buttonMotion} disabled={!people} onClick={merge.show}>
                <Combine data-icon="inline-start" />
                Merge with another record…
              </Button>
            </div>
          ) : null}
          {canDelete ? (
            <div className="flex flex-wrap items-start justify-between gap-3 py-4">
              {record.deletion.allowed ? (
                <>
                  <p className="max-w-prose min-w-48 flex-1 text-[13px] text-(--pn-fg-muted)">
                    Never linked to an account, and PoliNetwork Auth never held its roles: a test or mistaken record can
                    go, with its roles, notes, history and open invites.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className={`${buttonMotion} text-(--pn-danger-fg)`}
                    onClick={remove.show}
                  >
                    <Trash2 data-icon="inline-start" />
                    Delete record
                  </Button>
                </>
              ) : (
                <div className="flex max-w-prose flex-col gap-1 text-[13px]">
                  <span className="font-medium">This record can't be deleted</span>
                  <span className="text-(--pn-fg-muted)">
                    {record.deletion.message
                      ? hidingIn(record.deletion.message, [name])
                      : "Only a record never linked to an account, none of whose roles PoliNetwork Auth ever held, can be deleted. End their roles instead, or merge the record into the right one."}
                  </span>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </Disclosure>
      {canWrite && people ? (
        <MergeRecordsDialog
          key={`merge-${merge.key}`}
          open={merge.open}
          onOpenChange={merge.onOpenChange}
          person={record}
          people={people}
          canLink={canLink}
        />
      ) : null}
      {canDelete && record.deletion.allowed ? (
        <DeletePersonDialog
          key={`delete-${remove.key}`}
          open={remove.open}
          onOpenChange={remove.onOpenChange}
          person={{ id: record.id, name, capo: currentCapo(record) !== null }}
          leave
        />
      ) : null}
    </SectionCard>
  )
}
