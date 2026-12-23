import { Link } from "@tanstack/react-router"
import { ChevronRight, Crown, ShieldUser, UserRound, Users, UsersRound } from "lucide-react"
import type { ReactNode } from "react"

import {
  Chip,
  DataTable,
  type DataTableColumn,
  EmptyState,
  IconButton,
  InlineAlert,
  type KeyValueItem,
  KeyValueList,
  SectionCard,
  SectionHeading,
  Sensitive,
  useUnlessPrivate,
} from "@/components/primitives"
import { PageBar, PageContent } from "@/components/shell"
import { type LoadedProjectHome, MyProjectsCard } from "@/features/project-portal/project-home-ui"
import { MySocioCards } from "@/features/soci/my-socio-card"
import { formatMemberNumber } from "@/features/soci/soci-format"
import type { Me } from "@/features/soci/soci.contract"
import { type IdpLinks, linkMethodUrl } from "@/lib/idp-links"

import {
  assignmentLabel,
  formatDay,
  isTeamAssignment,
  LINK_METHOD,
  openAssignments,
  personName,
  teamName,
} from "./people-format"
import { AssignmentBadge, PersonAvatar, PersonCell, RefusalText, Row, RowIcon, Rows } from "./people-ui"
import type { MyArea } from "./people.contract"
import { MY_AREA_PATH, SetupChecklist } from "./setup-checklist"
import { OpenInTelegramButton, TelegramAccount, TelegramNotLinked } from "./telegram-ui"

type Linked = Extract<MyArea, { state: "linked" }>

/** The signed-in account's socio record; `null` when it isn't a socio's, `"error"` when it couldn't be read. */
export type MySocio = Me | null | "error"

type MyAreaPageProps = {
  area: MyArea
  socio: MySocio
  /** Progetti's Home, for «I tuoi progetti»: shown only to accounts it has something for. */
  projects: LoadedProjectHome
  /** From `me.access`, for the checklist's Telegram item. */
  telegramId: string | null
  links: IdpLinks
  /** «Le tue associazioni» (`MyAssociationsCard`), which renders nothing for an account without associations. */
  associations: ReactNode
}

/**
 * Account › My area: the setup checklist, what the signed-in person's People record says, their Socio card when their
 * Microsoft 365 account is a socio's, «Le tue associazioni» when they represent, apply for or approve associations, and
 * «I tuoi progetti» when they own, request or review projects. A socio without a People record sees only the checklist,
 * the Socio card, their associations and their projects.
 */
export function MyAreaPage({ area, socio, telegramId, links, associations, projects }: MyAreaPageProps) {
  const checklist = (
    <SetupChecklist
      linkedRecord={area.state === "linked"}
      identity={area.identity}
      checklist={area.checklist}
      telegramId={telegramId}
      links={links}
    />
  )
  if (area.state === "none")
    return socio === null ? (
      <NoRecordView checklist={checklist} associations={associations} projects={projects} />
    ) : (
      <SocioOnlyView socio={socio} checklist={checklist} associations={associations} projects={projects} />
    )
  return (
    <LinkedView
      area={area}
      socio={socio}
      checklist={checklist}
      links={links}
      associations={associations}
      projects={projects}
    />
  )
}

function SocioSection({ socio }: { socio: Exclude<MySocio, null> }) {
  if (socio === "error")
    return (
      <InlineAlert tone="danger">
        Your socio record couldn't be loaded, so your fee and details aren't shown. Reload the page to try again.
      </InlineAlert>
    )
  return <MySocioCards me={socio} />
}

function SocioOnlyView({
  socio,
  checklist,
  associations,
  projects,
}: {
  socio: Exclude<MySocio, null>
  checklist: ReactNode
  associations: ReactNode
  projects: LoadedProjectHome
}) {
  return (
    <>
      <PageBar
        description={
          socio === "error" ? undefined : (
            <>
              <Sensitive>
                {socio.details.firstName} {socio.details.lastName}
              </Sensitive>{" "}
              ·{" "}
              <span className="font-mono">
                <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>
              </span>
            </>
          )
        }
      />
      <PageContent>
        <div className="flex flex-col gap-6">
          {checklist}
          <SocioSection socio={socio} />
          {associations}
          <MyProjectsCard home={projects} />
        </div>
      </PageContent>
    </>
  )
}

function NoRecordView({
  checklist,
  associations,
  projects,
}: {
  checklist: ReactNode
  associations: ReactNode
  projects: LoadedProjectHome
}) {
  return (
    <>
      <PageBar width="settings" />
      <PageContent width="settings">
        <div className="flex flex-col gap-6">
          {checklist}
          {associations}
          <MyProjectsCard home={projects} />
          <EmptyState
            icon={UserRound}
            title="You're not on the volunteer lists"
            text="If you administer groups or belong to a team, ask HR to add you. They link your account to your record with an email invite, which you can accept with any account, or by hand."
          />
        </div>
      </PageContent>
    </>
  )
}

function LinkedView({
  area,
  socio,
  checklist,
  projects,
  links,
  associations,
}: {
  area: Linked
  socio: MySocio
  checklist: ReactNode
  projects: LoadedProjectHome
  links: IdpLinks
  associations: ReactNode
}) {
  const { person, contacts, roster } = area
  const roles = openAssignments(person)
  const name = personName(person)
  const unlessPrivate = useUnlessPrivate()

  const profileItems: KeyValueItem[] = [
    {
      key: "Contact email",
      value: person.contactEmail ? (
        <span className="[overflow-wrap:anywhere]">
          <Sensitive>{person.contactEmail}</Sensitive>
        </span>
      ) : null,
    },
    { key: "Phone", value: person.phone ? <Sensitive>{person.phone}</Sensitive> : null },
    {
      key: "Telegram",
      value: (
        <TelegramAccount
          telegram={person.telegram}
          link
          notLinked={
            <TelegramNotLinked>
              Not linked.{" "}
              <a href={linkMethodUrl(links, "telegram", MY_AREA_PATH)} className="text-(--pn-accent) hover:underline">
                Link Telegram
              </a>{" "}
              so your roles work with the bot.
            </TelegramNotLinked>
          }
        />
      ),
    },
    ...(person.account.status === "linked"
      ? [
          {
            key: "Linked account",
            value: (
              <span className="font-mono [overflow-wrap:anywhere]">
                <Sensitive>{person.account.sub}</Sensitive>
              </span>
            ),
          },
          {
            key: "Linked",
            value: `${LINK_METHOD[person.account.method]}${person.account.linkedOn ? ` · ${formatDay(person.account.linkedOn)}` : ""}`,
          },
        ]
      : []),
  ]

  const rosterColumns: DataTableColumn<NonNullable<Linked["roster"]>["members"][number]>[] = [
    {
      id: "name",
      label: "Name",
      fill: true,
      minWidth: 200,
      mobile: "main",
      cell: (row) => <PersonCell name={row.name} suffix={row.id === person.id ? "(you)" : undefined} />,
    },
    {
      id: "role",
      label: "Role",
      width: 104,
      mobile: "meta",
      cell: (row) => <Chip>{row.role === "lead" ? "Lead" : "Member"}</Chip>,
    },
    {
      id: "telegram",
      label: "Telegram",
      width: 200,
      mobile: "meta",
      cell: (row) => <TelegramAccount telegram={row.telegram} link size="cell" />,
    },
  ]

  return (
    <>
      <PageBar
        description={
          <>
            <Sensitive>{name}</Sensitive> · <Sensitive>{person.id}</Sensitive>
          </>
        }
      />
      <PageContent>
        <div className="flex flex-col gap-6">
          {checklist}
          {socio === null ? null : <SocioSection socio={socio} />}
          {associations}
          <MyProjectsCard home={projects} />

          <div className="grid items-start gap-4 min-[1100px]:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-4">
              <SectionCard title="My roles" padding="flush">
                {roles.length ? (
                  <Rows>
                    {roles.map((assignment) => (
                      <Row
                        key={assignment.id}
                        lead={
                          <RowIcon
                            icon={assignment.kind === "admin" ? ShieldUser : assignment.kind === "capo" ? Crown : Users}
                          />
                        }
                        title={
                          isTeamAssignment(assignment) ? (
                            <>
                              {teamName(assignment.team)}
                              <Chip>{assignment.teamRole === "lead" ? "Lead" : "Member"}</Chip>
                            </>
                          ) : (
                            assignmentLabel(assignment)
                          )
                        }
                        meta={`Since ${formatDay(assignment.since)}`}
                        detail={
                          assignment.status === "refused" || assignment.status === "needs_approval" ? (
                            <RefusalText refusal={assignment.refusal} />
                          ) : undefined
                        }
                        end={
                          <>
                            <AssignmentBadge assignment={assignment} />
                            {assignment.status === "applied" && assignment.kind === "capo" ? (
                              <IconButton
                                label="Open Capo Admin"
                                icon={ChevronRight}
                                nativeButton={false}
                                render={<Link to="/dashboard/telegram/capo" />}
                              />
                            ) : null}
                            {assignment.status === "applied" &&
                            isTeamAssignment(assignment) &&
                            assignment.teamRole === "lead" ? (
                              <IconButton
                                label="Open your team"
                                icon={ChevronRight}
                                nativeButton={false}
                                render={<Link to="/dashboard/people/teams" />}
                              />
                            ) : null}
                          </>
                        }
                      />
                    ))}
                  </Rows>
                ) : (
                  <p className="px-4 py-3 text-[13px] text-(--pn-fg-muted)">No current roles.</p>
                )}
              </SectionCard>

              <SectionCard title="People to contact" padding="flush">
                {contacts.length ? (
                  <Rows>
                    {contacts.map((contact, index) => (
                      <Row
                        key={`${contact.role}-${contact.name}-${contact.team ?? ""}-${index}`}
                        lead={
                          contact.role === "hr" ? <RowIcon icon={UsersRound} /> : <PersonAvatar name={contact.name} />
                        }
                        title={<Sensitive>{contact.name}</Sensitive>}
                        meta={
                          contact.role === "capo"
                            ? "Your Capo Admin"
                            : contact.role === "lead"
                              ? `Your Team Lead · ${contact.team ? teamName(contact.team) : ""}`
                              : "HR, for anything about your record"
                        }
                        end={
                          contact.telegram ? (
                            <OpenInTelegramButton name={contact.name} telegram={contact.telegram} />
                          ) : (
                            <span className="text-[13px] whitespace-nowrap">
                              <TelegramNotLinked>Telegram not linked</TelegramNotLinked>
                            </span>
                          )
                        }
                      />
                    ))}
                  </Rows>
                ) : (
                  <p className="px-4 py-3 text-[13px] text-(--pn-fg-muted)">Nobody to list yet.</p>
                )}
              </SectionCard>
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <SectionCard title="My record">
                <KeyValueList items={profileItems} />
              </SectionCard>
            </div>
          </div>

          {roster ? (
            <section className="flex flex-col gap-3" aria-labelledby="my-team">
              <SectionHeading id="my-team" title={`${teamName(roster.team)} team`} count={roster.members.length} />
              <DataTable
                label={`${teamName(roster.team)} team`}
                columns={rosterColumns}
                rows={roster.members}
                getRowId={(row) => row.id}
                rowLabel={(row) => unlessPrivate(row.name, "team member")}
                empty={<EmptyState icon={Users} title="No team members yet" text="Your Team Lead adds people here." />}
              />
            </section>
          ) : null}
        </div>
      </PageContent>
    </>
  )
}
