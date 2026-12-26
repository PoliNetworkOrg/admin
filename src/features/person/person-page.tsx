import { Link } from "@tanstack/react-router"
import { type ReactNode, useMemo } from "react"

import { buttonMotion, inlineLink, RecordHeader, Sensitive } from "@/components/primitives"
import { PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { hasNoRoles } from "@/features/people/people-format"
import { PersonAvatar } from "@/features/people/people-ui"

import { AccountsPanel } from "./accounts-panel"
import { HistoryPanel } from "./history-panel"
import { IdentityCard } from "./identity-card"
import type { PersonPageData } from "./person-loader"
import { MissingRecord, RetryAlert } from "./person-ui"
import {
  allowedView,
  contactsOf,
  displayName,
  historyOf,
  holdsRole,
  legalName,
  openTab,
  type PersonOrigin,
  type PersonTab,
  type PersonView,
  recordOf,
  socioOf,
  unreadHistories,
  visibleTabs,
  withDirectory,
} from "./person-view"
import { SocioPanel } from "./socio-panel"
import { useDirectoryAccount } from "./use-directory-account"
import { VolunteerPanel } from "./volunteer-panel"

/**
 * One person, the same page from every list they appear in (People, the Libro Soci, Microsoft 365), read as the
 * viewer's permissions allow. The identity card never changes: who they are, how to reach them and where each record
 * stands. Under it, one record at a time.
 */
export function PersonPage({
  data,
  origin,
  tab,
}: {
  data: PersonPageData
  origin: PersonOrigin
  tab: PersonTab | undefined
}) {
  const { teams, register } = data
  const canPeople = useCan("people:read")
  const canLink = useCan("people:link")
  const canSoci = useCan("soci:read")
  const canMembers = useCan("azure:members:read")
  const read = useMemo(
    () => allowedView(data.view, { people: canPeople, linking: canLink, soci: canSoci, members: canMembers }),
    [data.view, canPeople, canLink, canSoci, canMembers]
  )
  const people = canPeople ? data.people : []
  const directory = useDirectoryAccount(read)
  const view = withDirectory(read, directory)
  const name = displayName(view)
  const legal = legalName(view)
  const record = recordOf(view)
  const socio = socioOf(view)
  const alias = socio?.alias
  const history = historyOf(view)
  const current = openTab(view, origin, tab)
  /** Nothing current in any record the viewer reads. */
  const past = (record || socio) !== null && (!record || hasNoRoles(record)) && (!socio || socio.endedOn !== null)

  return (
    <>
      <PersonBar origin={origin} context={<Sensitive>{name}</Sensitive>} />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={<Sensitive>{name}</Sensitive>}
            avatar={<PersonAvatar name={name} size={64} muted={past} />}
            meta={
              legal ? (
                <>
                  <Sensitive>{legal}</Sensitive> in the Libro Soci
                </>
              ) : alias ? (
                <>
                  Goes by <Sensitive>{alias}</Sensitive>
                </>
              ) : undefined
            }
          />
          <div className="flex flex-col gap-4">
            <IdentityCard
              view={view}
              contacts={contactsOf(view)}
              history={history}
              tabs={visibleTabs(view)}
              current={current}
              origin={origin}
            />
            {current === "volunteer" ? (
              record ? (
                <VolunteerPanel record={record} origin={origin} people={people} teams={teams} />
              ) : (
                <NoVolunteer view={view} name={name} />
              )
            ) : null}
            {current === "socio" ? (
              socio ? (
                <SocioPanel socio={socio} register={register} directory={directory} />
              ) : (
                <NoSocio view={view} />
              )
            ) : null}
            {current === "accounts" ? <AccountsPanel view={view} directory={directory} people={people ?? []} /> : null}
            {current === "history" ? (
              <HistoryPanel entries={history} unread={unreadHistories(view)} people={people} />
            ) : null}
          </div>
        </div>
      </PageContent>
    </>
  )
}

/** Back leads to the list the page was opened from; the breadcrumb names it. */
export function PersonBar({ origin, context }: { origin: Pick<PersonOrigin, "kind">; context?: ReactNode }) {
  switch (origin.kind) {
    case "record":
      return (
        <PageBar
          width="record"
          back={{ label: "people", link: { to: "/dashboard/people" } }}
          crumb="People"
          context={context}
        />
      )
    case "socio":
      return (
        <PageBar
          width="record"
          back={{ label: "the register", link: { to: "/dashboard/people/soci" } }}
          crumb="Soci"
          context={context}
        />
      )
    case "member":
      return (
        <PageBar
          width="record"
          back={{ label: "members", link: { to: "/dashboard/azure/members" } }}
          crumb="Members"
          context={context}
        />
      )
  }
}

/** The People record isn't known: never that there is none, since the join only finds linked accounts. */
function NoVolunteer({ view, name }: { view: PersonView; name: string }) {
  if (view.record?.status === "failed")
    return (
      <RetryAlert>
        The People record can't be read right now, so <Sensitive>{name}</Sensitive>'s roles aren't known.
      </RetryAlert>
    )
  const { suggested } = view
  if (suggested === "failed")
    return (
      <RetryAlert>
        PoliNetwork Auth's accounts can't be searched right now, so whether a People record has this address isn't
        known.
      </RetryAlert>
    )
  if (suggested)
    return (
      <MissingRecord
        title="A People record to check"
        action={
          <Button
            size="sm"
            variant="outline"
            className={buttonMotion}
            nativeButton={false}
            render={<Link to="/dashboard/people/$personId" params={{ personId: suggested.id }} />}
          >
            Open the record
          </Button>
        }
      >
        <Sensitive>{suggested.name}</Sensitive> signs in to PoliNetwork Auth with this account's address. It is most
        likely the same person, but an address can pass from one person to another, so the record isn't shown here as
        theirs.
      </MissingRecord>
    )
  return (
    <MissingRecord title="No People record found">
      {view.record?.status === "unmatched"
        ? "From here a People record is found only through the account's Libro Soci entry. "
        : "No People record was found through this PoliNetwork APS account. "}
      <Sensitive>{name}</Sensitive> might still be a volunteer: look for them in{" "}
      <Link to="/dashboard/people" className={inlineLink}>
        People
      </Link>
      .
    </MissingRecord>
  )
}

/** The join only finds soci whose linked account has PoliNetwork APS, so "none" says why and what would show one. */
function NoSocio({ view }: { view: PersonView }) {
  const canWrite = useCan("soci:write")
  const record = recordOf(view)
  if (view.socio?.status === "failed")
    return <RetryAlert>The Libro Soci can't be read right now, so whether they are a socio isn't known.</RetryAlert>
  if (view.member || !record)
    return (
      <MissingRecord title="No Libro Soci entry">
        This account isn't in the register.
        {view.member?.isMember ? (
          <>
            {" "}
            It is in the Soci group, though
            {canWrite ? (
              <>
                : register it from{" "}
                <Link to="/dashboard/people/soci" className={inlineLink}>
                  the register
                </Link>
              </>
            ) : null}
            .
          </>
        ) : null}
      </MissingRecord>
    )
  const first = <Sensitive>{record.firstName}</Sensitive>
  return (
    <MissingRecord title="No Libro Soci entry found">
      {!record.identity ? (
        <>It shows once an account is linked, if that account has PoliNetwork APS linked and is a socio's.</>
      ) : record.identity.microsoft365Linked ? (
        <>The register has no entry for the PoliNetwork APS account linked to {first}'s account.</>
      ) : holdsRole(record) ? (
        <>
          {first} might still be a socio: their account has no PoliNetwork APS linked. Linking their association account
          to it in PoliNetwork Auth would show the entry here.
        </>
      ) : (
        // As for PoliNetwork APS in Accounts: the backend sees it only once the account holds a role in Auth.
        <>
          {first} might still be a socio: the entry shows once their account has PoliNetwork APS linked in PoliNetwork
          Auth and Auth applies one of their roles.
        </>
      )}
    </MissingRecord>
  )
}
