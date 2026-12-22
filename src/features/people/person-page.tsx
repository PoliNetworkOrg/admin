import { Link } from "@tanstack/react-router"
import {
  BadgeCheck,
  Combine,
  Crown,
  History,
  Link2,
  Mail,
  NotebookPen,
  Pencil,
  RefreshCw,
  Send,
  ShieldUser,
  Trash2,
  Unlink,
  UserMinus,
  UserPlus,
  UserRoundCog,
  Users,
} from "lucide-react"

import {
  buttonMotion,
  Chip,
  InlineAlert,
  KeyValueList,
  type KeyValueItem,
  RecordHeader,
  SectionCard,
  SectionEmpty,
  Sensitive,
  sensitive,
  SensitiveDetails,
  StatusBadge,
  Unset,
} from "@/components/primitives"
import { PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { FeeBadge } from "@/features/soci/fee-ui"
import { END_REASON, formatMemberNumber, socioStatus } from "@/features/soci/soci-format"
import { formatDateTime } from "@/lib/format"

import { type AccountAction, AccountActionDialog } from "./account-action-dialog"
import {
  AppointCapoDialog,
  AssignAdminDialog,
  CapoOfReferenceDialog,
  CapoScopeDialog,
  EndAdminDialog,
  EndCapoDialog,
} from "./admin-dialogs"
import { DeletePersonDialog } from "./delete-person-dialog"
import { LinkAccountDialog, UnlinkAccountDialog } from "./link-account-dialog"
import { MergeRecordsDialog } from "./merge-records-dialog"
import { NotesDialog } from "./notes-dialog"
import {
  ACCOUNT_STATUS,
  actorName,
  assignmentLabel,
  CAMPUS_LABEL,
  courseDetail,
  currentAdmin,
  currentCapo,
  currentTeams,
  endedBeforeApproval,
  formatDay,
  hasNoRoles,
  isExpired,
  isTeamAssignment,
  LINK_METHOD,
  openAssignments,
  openRefusals,
  personName,
  representativeSeats,
  roleLabels,
  teamName,
  type TeamAssignment,
  telegramUrl,
  waitingForAuth,
} from "./people-format"
import { useDialog, useDialogState } from "./people-hooks"
import {
  ActionMenu,
  AssignmentBadge,
  InviteMailStatus,
  type MenuAction,
  PersonAvatar,
  RefusalText,
  Row,
  RowIcon,
  Rows,
  StateBadge,
} from "./people-ui"
import {
  type Assignment,
  type PersonDetail,
  type PersonRecord,
  type PersonRow,
  TEAM_IDS,
  teamFields,
  type TeamSummary,
} from "./people.contract"
import { PersonDialog } from "./person-dialog"
import { AddToTeamDialog, EditTeamFieldsDialog, EndTeamMembershipDialog, type TeamMemberTarget } from "./team-dialogs"
import { TelegramAccount, telegramLinkProps } from "./telegram-ui"

type RoleDialog =
  | { kind: "assignAdmin" | "endAdmin" | "capoRef" | "appointCapo" | "capoScope" | "endCapo" }
  | { kind: "teamFields" | "endTeam"; target: TeamMemberTarget }

const BACK = { label: "people", link: { to: "/dashboard/people" } } as const

const KIND_ICON = { admin: ShieldUser, capo: Crown, team: Users }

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
      {dates} · <Sensitive>{assignment.endReason}</Sensitive>
    </>
  ) : (
    dates
  )
}

function TeamFieldValues({ assignment }: { assignment: TeamAssignment }) {
  const fields = teamFields(assignment.team)
  if (!fields.length) return null
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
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

/**
 * The socio record found through the linked account's PoliNetwork APS account (PoliNetworkOrg/backend#173), for viewers
 * with `soci:read`. The join only finds soci whose linked account has PoliNetwork APS linked, so "no socio" says why
 * and how it could still be found.
 */
function SocioCard({ person, holdsRole }: { person: PersonDetail; holdsRole: boolean }) {
  const { socio, identity } = person
  const first = person.firstName
  if (socio === undefined)
    return (
      <SectionCard title="Socio">
        <p className="text-[13px] text-(--pn-fg-muted)">
          The Libro Soci can't be read right now, so whether <Sensitive>{first}</Sensitive> is a socio isn't known.
          Reload to try again.
        </p>
      </SectionCard>
    )
  if (!socio)
    return (
      <SectionCard title="Socio">
        <p className="text-[13px] text-(--pn-fg-muted)">
          {!identity
            ? `It shows once an account is linked, if that account has PoliNetwork APS linked and is a socio's.`
            : identity.microsoft365Linked
              ? sensitive`No Libro Soci entry for the PoliNetwork APS account linked to ${first}'s account.`
              : holdsRole
                ? sensitive`No socio record found. ${first} might still be a socio: their account has no PoliNetwork APS linked, and linking their association account to it in PoliNetwork Auth would show it.`
                : // As PoliNetwork APS's row: the backend sees it only once the account holds a role in Auth.
                  sensitive`No socio record found yet. ${first} might still be a socio: it shows once their account has PoliNetwork APS linked in PoliNetwork Auth and Auth applies one of their roles.`}
        </p>
      </SectionCard>
    )
  const items: KeyValueItem[] = [
    { key: "Member number", value: <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>, mono: true },
    { key: "Status", value: <StateBadge state={socioStatus(socio)} /> },
    { key: "Admitted on", value: formatDay(socio.admittedOn) },
    ...(socio.endedOn
      ? [
          {
            key: "Ended on",
            value: formatDay(socio.endedOn),
            hint: socio.endReason ? END_REASON[socio.endReason] : undefined,
          },
        ]
      : []),
    // An ended socio pays no fee: "Not open" would suggest one is coming.
    ...(socio.endedOn && !socio.currentFee
      ? []
      : [
          {
            key: socio.currentFee ? `Fee ${socio.currentFee.label}` : "This year's fee",
            value: <FeeBadge status={socio.currentFee?.status ?? null} />,
          },
        ]),
  ]
  return (
    <SectionCard
      title="Socio"
      action={
        <Button
          size="sm"
          variant="ghost"
          className={buttonMotion}
          nativeButton={false}
          render={<Link to="/dashboard/people/soci/$number" params={{ number: String(socio.number) }} />}
        >
          <BadgeCheck data-icon="inline-start" />
          Open socio record
        </Button>
      }
    >
      <KeyValueList items={items} />
    </SectionCard>
  )
}

/**
 * People › {name}: one person, read as their permissions allow. The account linked in PoliNetwork Auth (name, email,
 * Telegram, PoliNetwork APS), the socio record found through it for `soci:read`, then the People record: each role and
 * where it stands with Auth, contacts, profile, notes and history.
 */
export function PersonPage({
  person,
  people,
  teams: teamSummaries,
}: {
  person: PersonDetail
  people: readonly PersonRow[]
  teams: readonly TeamSummary[]
}) {
  const canWrite = useCan("people:write")
  const canRead = useCan("people:read")
  const canReadSoci = useCan("soci:read")
  const canAppoint = useCan("people:appoint")
  const canLink = useCan("people:link")
  const canDelete = useCan("people:delete")
  const name = personName(person)
  const linked = person.account.status === "linked"
  const archived = hasNoRoles(person)
  const roles = roleLabels(person)
  const admin = currentAdmin(person)
  const capo = currentCapo(person)
  const teams = currentTeams(person)
  const open = openAssignments(person)
  const openIds = new Set(open.map((assignment) => assignment.id))
  const history = person.assignments.filter((assignment) => !openIds.has(assignment.id))
  const refusals = openRefusals(person)
  const waiting = waitingForAuth(person)
  const pending = person.assignments.some((a) => a.endedOn === null && a.status === "pending")
  const target = { personId: person.id, name }
  const option = { id: person.id, name, linked }
  const { account } = person

  const edit = useDialogState()
  const notes = useDialogState()
  const link = useDialogState()
  const unlink = useDialogState()
  const addTeam = useDialogState()
  const merge = useDialogState()
  const remove = useDialogState()
  const accountDialog = useDialog<AccountAction>()
  const roleDialog = useDialog<RoleDialog>()

  function teamTarget(assignment: TeamAssignment): TeamMemberTarget {
    return { personId: person.id, name, team: assignment.team, fields: assignment.fields, linked }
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

  // The footer only when it has a button: a linked record offers nothing but Unlink, which needs people:link.
  const hasAccountActions =
    canLink || (canWrite && (account.status === "invite" || (account.status === "none" && !!person.contactEmail)))

  function openAccount(kind: AccountAction["kind"], email: string) {
    accountDialog.show({ kind, personId: person.id, name, email })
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
        canWrite && teams.length < TEAM_IDS.length && { label: "Add to team", icon: UserPlus, onClick: addTeam.show },
      ]

  const contactItems: KeyValueItem[] = [
    {
      key: "Contact email",
      value: person.contactEmail ? (
        <span className="[overflow-wrap:anywhere]">
          <Sensitive>{person.contactEmail}</Sensitive>
        </span>
      ) : null,
    },
    { key: "Phone", value: person.phone ? <Sensitive>{person.phone}</Sensitive> : null },
  ]

  // Telegram comes with the account: linked, it is the one linked in PoliNetwork Auth, or "Not linked". The backend
  // reads it from Auth only for accounts that hold a role or a permission there, so until Auth applies one of the
  // record's roles an account's Telegram may be linked and still not shown.
  const holdsRole = person.assignments.some((a) => a.endedOn === null && a.status === "applied")
  const telegramItem: KeyValueItem = {
    key: "Telegram",
    // Open in Telegram is the card's action: the value itself isn't a second link.
    value: <TelegramAccount telegram={person.telegram} />,
    hint: person.telegram
      ? undefined
      : !linked
        ? sensitive`It shows once an account is linked and ${person.firstName} links Telegram to it.`
        : holdsRole
          ? sensitive`Only ${person.firstName} can link it, in PoliNetwork Auth.`
          : sensitive`If ${person.firstName} already linked it in PoliNetwork Auth, it shows once Auth applies one of their roles.`,
  }

  // Name and email are PoliNetwork Auth's, not the record's: `null` when Auth doesn't list the account or can't answer.
  const { identity } = person
  const identityItems: KeyValueItem[] = identity
    ? [
        {
          key: "Name",
          value: identity.name ? (
            <span className="[overflow-wrap:anywhere]">
              <Sensitive>{identity.name}</Sensitive>
              {identity.nameVerified === false ? <span className="text-(--pn-fg-muted)"> · self-declared</span> : null}
            </span>
          ) : null,
          hint: identity.name
            ? identity.nameVerified === false
              ? "Typed by them, not from PoliNetwork APS."
              : undefined
            : "PoliNetwork Auth doesn't list this account, or couldn't be reached.",
        },
        {
          key: "Email",
          value: identity.email ? (
            <span className="[overflow-wrap:anywhere]">
              <Sensitive>{identity.email}</Sensitive>
            </span>
          ) : null,
        },
      ]
    : []
  const apsItem: KeyValueItem = {
    key: "PoliNetwork APS",
    value: identity?.microsoft365Linked ? "Linked" : <span className="text-(--pn-fg-muted)">Not linked</span>,
    // The backend reads it from the same access snapshot as Telegram, so the same caveat holds.
    hint: identity?.microsoft365Linked
      ? undefined
      : holdsRole
        ? sensitive`The association's Microsoft 365 account. Only ${person.firstName} can link it, in PoliNetwork Auth.`
        : sensitive`If ${person.firstName} already linked it in PoliNetwork Auth, it shows once Auth applies one of their roles.`,
  }

  const seats = representativeSeats(person)
  const profileItems: KeyValueItem[] = [
    {
      key: "Course",
      value: person.course?.name ?? null,
      hint: person.course
        ? `${courseDetail(person.course)}${person.course.active ? "" : " · No longer offered"}`
        : undefined,
    },
    { key: "Campus", value: person.campus ? CAMPUS_LABEL[person.campus] : null },
    // The backend sends associations and seats only with `people:read`.
    ...(canRead
      ? [
          {
            key: "Other associations",
            value: person.otherAssociations.length ? (
              <span className="flex flex-wrap gap-1.5">
                {person.otherAssociations.map((name) => (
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
        ]
      : []),
  ]

  return (
    <>
      <PageBar width="record" back={BACK} crumb="People" context={<Sensitive>{name}</Sensitive>} />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={<Sensitive>{name}</Sensitive>}
            avatar={<PersonAvatar name={name} size={64} muted={archived} />}
            badge={<StateBadge state={ACCOUNT_STATUS[account.status]} />}
            meta={
              <span className="font-mono">
                <Sensitive>{person.id}</Sensitive>
              </span>
            }
            chips={roles.length ? roles.map((role) => <Chip key={role}>{role}</Chip>) : undefined}
          />

          {refusals.length || waiting || (pending && !linked) || archived ? (
            <div className="flex flex-col gap-2">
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
                  <Sensitive>{person.firstName}</Sensitive> wait until it answers.
                </InlineAlert>
              ) : null}
              {pending && !linked ? (
                <InlineAlert tone="neutral">
                  <Sensitive>{person.firstName}</Sensitive>'s roles wait until the record is linked to an account: send
                  an invite, or link one by hand.
                </InlineAlert>
              ) : null}
              {archived && !refusals.length ? (
                <InlineAlert tone="neutral">No current roles. The record stays for history.</InlineAlert>
              ) : null}
            </div>
          ) : null}

          <div className={canReadSoci ? "grid items-start gap-4 min-[900px]:grid-cols-2" : "flex flex-col gap-4"}>
            <SectionCard
              title="Account"
              action={
                person.telegram ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className={buttonMotion}
                    nativeButton={false}
                    render={<a href={telegramUrl(person.telegram)} {...telegramLinkProps(person.telegram)} />}
                  >
                    <Send data-icon="inline-start" />
                    Open in Telegram
                  </Button>
                ) : undefined
              }
              footer={
                hasAccountActions ? (
                  <div className="flex flex-wrap gap-2">
                    {canWrite && account.status === "none" && person.contactEmail ? (
                      <Button
                        size="sm"
                        className={buttonMotion}
                        onClick={() => openAccount("invite", person.contactEmail ?? "")}
                      >
                        <Mail data-icon="inline-start" />
                        Send invite
                      </Button>
                    ) : null}
                    {canWrite && account.status === "invite" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className={buttonMotion}
                        onClick={() => openAccount("resend", account.email)}
                      >
                        <RefreshCw data-icon="inline-start" />
                        Resend invite
                      </Button>
                    ) : null}
                    {canLink && account.status !== "linked" ? (
                      <Button size="sm" variant="outline" className={buttonMotion} onClick={link.show}>
                        <Link2 data-icon="inline-start" />
                        Link account
                      </Button>
                    ) : null}
                    {canWrite && account.status === "invite" ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className={buttonMotion}
                        onClick={() => openAccount("revoke", account.email)}
                      >
                        Revoke invite
                      </Button>
                    ) : null}
                    {canLink && account.status === "linked" ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className={`${buttonMotion} text-(--pn-danger-fg)`}
                        disabled={waiting}
                        onClick={unlink.show}
                      >
                        <Unlink data-icon="inline-start" />
                        Unlink
                      </Button>
                    ) : null}
                  </div>
                ) : undefined
              }
            >
              {account.status === "none" ? (
                <p className="mb-3 text-[13px] text-(--pn-fg-muted)">
                  No account linked. <Sensitive>{person.firstName}</Sensitive>'s roles wait here until{" "}
                  <Sensitive>{person.firstName}</Sensitive> accepts an invite, signing in with any account, or someone
                  links one by hand.
                  {person.contactEmail ? "" : " Add a contact email to send an invite."}
                </p>
              ) : null}
              {account.status === "none" ? <KeyValueList items={[telegramItem]} /> : null}
              {account.status === "invite" ? (
                <KeyValueList
                  items={[
                    {
                      key: "Invite sent to",
                      value: (
                        <span className="[overflow-wrap:anywhere]">
                          <Sensitive>{account.email}</Sensitive>
                        </span>
                      ),
                    },
                    {
                      key: "Sent on",
                      value: (
                        <>
                          {formatDay(account.sentOn)} by <Sensitive>{actorName(account.sentBy, people)}</Sensitive>
                        </>
                      ),
                    },
                    { key: "Email", value: <InviteMailStatus mail={account.mail} /> },
                    {
                      key: "Expires on",
                      value: isExpired(account.expiresOn) ? (
                        <StatusBadge tone="danger">Expired {formatDay(account.expiresOn)}</StatusBadge>
                      ) : (
                        formatDay(account.expiresOn)
                      ),
                    },
                    telegramItem,
                  ]}
                />
              ) : null}
              {account.status === "linked" ? (
                <KeyValueList
                  items={[
                    ...identityItems,
                    telegramItem,
                    apsItem,
                    { key: "How", value: LINK_METHOD[account.method] },
                    { key: "Linked on", value: account.linkedOn ? formatDay(account.linkedOn) : null },
                    {
                      key: "Linked by",
                      value: account.linkedBy ? <Sensitive>{actorName(account.linkedBy, people)}</Sensitive> : null,
                    },
                    {
                      key: "Account ID",
                      value: (
                        <span className="text-xs [overflow-wrap:anywhere]">
                          <Sensitive>{account.sub}</Sensitive>
                        </span>
                      ),
                      mono: true,
                    },
                  ]}
                />
              ) : null}
            </SectionCard>
            {canReadSoci ? <SocioCard person={person} holdsRole={holdsRole} /> : null}
          </div>

          <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <SectionCard
                title="Roles"
                count={open.length}
                padding="flush"
                action={<ActionMenu label="Add a role" actions={addActions} />}
              >
                {open.length === 0 ? <SectionEmpty title="No roles" /> : null}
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
                      meta={
                        <>
                          {assignmentMeta(assignment)}
                          {assignment.kind === "admin" ? (
                            <>
                              {" · Capo Admin: "}
                              {assignment.capoOfReference ? (
                                <Link
                                  to="/dashboard/people/$personId"
                                  params={{ personId: assignment.capoOfReference.id }}
                                  className="text-(--pn-accent) hover:underline"
                                >
                                  <Sensitive>{assignment.capoOfReference.name}</Sensitive>
                                </Link>
                              ) : (
                                "none"
                              )}
                            </>
                          ) : null}
                        </>
                      }
                      detail={
                        isTeamAssignment(assignment) || assignment.refusal ? (
                          <span className="flex flex-col gap-1">
                            {isTeamAssignment(assignment) ? <TeamFieldValues assignment={assignment} /> : null}
                            {assignment.status === "refused" || assignment.status === "needs_approval" ? (
                              <RefusalText refusal={assignment.refusal} />
                            ) : null}
                          </span>
                        ) : undefined
                      }
                      end={
                        <>
                          <AssignmentBadge assignment={assignment} showApplied />
                          <ActionMenu
                            label={`${assignmentLabel(assignment)} actions`}
                            actions={roleActions(assignment)}
                          />
                        </>
                      }
                    />
                  ))}
                </Rows>
              </SectionCard>

              {history.length ? (
                <SectionCard title="Past roles" count={history.length} padding="flush">
                  <Rows>
                    {history.map((assignment) => (
                      <Row
                        key={assignment.id}
                        lead={<RowIcon icon={History} />}
                        title={<span className="text-(--pn-fg-muted)">{assignmentLabel(assignment)}</span>}
                        meta={assignmentMeta(assignment)}
                        detail={
                          assignment.status === "refused" || assignment.status === "needs_approval" ? (
                            <RefusalText refusal={assignment.refusal} />
                          ) : undefined
                        }
                        end={
                          endedBeforeApproval(assignment) ? (
                            <StateBadge state={{ label: "Ended before approval", tone: "neutral" }} />
                          ) : assignment.status === "refused" ? (
                            <AssignmentBadge assignment={assignment} />
                          ) : undefined
                        }
                      />
                    ))}
                  </Rows>
                </SectionCard>
              ) : null}
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <SectionCard
                title="Contacts"
                action={
                  canWrite ? (
                    <Button size="sm" variant="ghost" className={buttonMotion} onClick={edit.show}>
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                  ) : undefined
                }
              >
                <KeyValueList items={contactItems} />
              </SectionCard>

              <SectionCard
                title="Profile"
                action={
                  canWrite ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className={buttonMotion}
                      aria-label="Edit profile"
                      onClick={edit.show}
                    >
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                  ) : undefined
                }
              >
                <KeyValueList items={profileItems} />
              </SectionCard>

              {canRead ? (
                <SectionCard
                  title="HR notes"
                  action={
                    canWrite ? (
                      <Button size="sm" variant="ghost" className={buttonMotion} onClick={notes.show}>
                        <NotebookPen data-icon="inline-start" />
                        {person.notes ? "Edit" : "Add note"}
                      </Button>
                    ) : undefined
                  }
                >
                  {person.notes ? (
                    <p className="text-[14px] whitespace-pre-line">
                      <Sensitive>{person.notes}</Sensitive>
                    </p>
                  ) : (
                    <p className="text-[13px] text-(--pn-fg-muted)">No notes.</p>
                  )}
                </SectionCard>
              ) : null}
            </div>
          </div>

          <SectionCard title="Activity" count={person.activity.length} padding="flush">
            {person.activity.length === 0 ? (
              <SectionEmpty title="No activity yet" />
            ) : (
              <Rows>
                {person.activity.map((entry) => {
                  const actor = actorName(entry.actor, people)
                  return (
                    <Row
                      key={`${entry.at}-${entry.text}`}
                      lead={<PersonAvatar name={actor} size={24} />}
                      title={
                        <span className="font-normal [overflow-wrap:anywhere]">
                          <span className="font-medium">
                            <Sensitive>{actor}</Sensitive>
                          </span>{" "}
                          <Sensitive>{entry.text}</Sensitive>
                        </span>
                      }
                      meta={formatDateTime(new Date(entry.at))}
                    />
                  )
                })}
              </Rows>
            )}
          </SectionCard>

          {canWrite || canDelete ? (
            <SectionCard title="Manage record" className="mt-4">
              <div className="flex flex-col divide-y divide-(--pn-line)">
                {canWrite ? (
                  <div className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
                    <p className="max-w-prose min-w-48 flex-1 text-[13px] text-(--pn-fg-muted)">
                      Two records for <Sensitive>{person.firstName}</Sensitive>, for example one HR made and one People
                      created for a role given in PoliNetwork Auth? Merge them into one: roles, notes, history and the
                      link move.
                    </p>
                    <Button size="sm" variant="outline" className={buttonMotion} onClick={merge.show}>
                      <Combine data-icon="inline-start" />
                      Merge with another record…
                    </Button>
                  </div>
                ) : null}
                {canDelete ? (
                  <div className="flex flex-wrap items-start justify-between gap-3 py-4 first:pt-0 last:pb-0">
                    {person.deletion.allowed ? (
                      <>
                        <p className="max-w-prose min-w-48 flex-1 text-[13px] text-(--pn-fg-muted)">
                          Never linked to an account, and PoliNetwork Auth never held its roles: a test or mistaken
                          record can go, with its roles, notes, history and open invites.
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
                          {person.deletion.message ? (
                            <SensitiveDetails>{person.deletion.message}</SensitiveDetails>
                          ) : (
                            "Only a record never linked to an account, none of whose roles PoliNetwork Auth ever held, can be deleted. End their roles instead, or merge the record into the right one."
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            </SectionCard>
          ) : null}
        </div>
      </PageContent>

      {canWrite ? (
        <>
          <PersonDialog key={`edit-${edit.key}`} open={edit.open} onOpenChange={edit.onOpenChange} person={person} />
          <NotesDialog
            key={`notes-${notes.key}`}
            open={notes.open}
            onOpenChange={notes.onOpenChange}
            personId={person.id}
            notes={person.notes}
          />
          <AccountActionDialog
            action={accountDialog.target}
            open={accountDialog.open}
            onOpenChange={accountDialog.onOpenChange}
          />
          <AddToTeamDialog
            key={`add-team-${addTeam.key}`}
            open={addTeam.open}
            onOpenChange={addTeam.onOpenChange}
            teams={TEAM_IDS.filter((team) => !teams.some((assignment) => assignment.team === team))}
            availability={teamSummaries}
            person={option}
            canAppoint={canAppoint}
          />
        </>
      ) : null}
      {canWrite ? (
        <MergeRecordsDialog
          key={`merge-${merge.key}`}
          open={merge.open}
          onOpenChange={merge.onOpenChange}
          person={person}
          people={people}
          canLink={canLink}
        />
      ) : null}
      {canDelete && person.deletion.allowed ? (
        <DeletePersonDialog
          key={`delete-${remove.key}`}
          open={remove.open}
          onOpenChange={remove.onOpenChange}
          person={{ id: person.id, name, capo: !!capo }}
          leave
        />
      ) : null}
      {canLink ? (
        <>
          <LinkAccountDialog
            key={`link-${link.key}`}
            open={link.open}
            onOpenChange={link.onOpenChange}
            person={{ id: person.id, name, firstName: person.firstName, roles: roles.length }}
          />
          <UnlinkAccountDialog
            key={`unlink-${unlink.key}`}
            open={unlink.open}
            onOpenChange={unlink.onOpenChange}
            person={{ id: person.id, name, roles: roles.length }}
          />
        </>
      ) : null}
      {roleDialog.target ? <RoleDialogs dialog={roleDialog} person={person} option={option} target={target} /> : null}
    </>
  )
}

/** The dialog of the role action that was chosen. */
function RoleDialogs({
  dialog,
  person,
  option,
  target,
}: {
  dialog: ReturnType<typeof useDialog<RoleDialog>>
  person: PersonRecord
  option: { id: string; name: string; linked: boolean }
  target: { personId: string; name: string }
}) {
  const state = { open: dialog.open, onOpenChange: dialog.onOpenChange }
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
