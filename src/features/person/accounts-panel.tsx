import { Link } from "@tanstack/react-router"
import { Link2, Mail, RefreshCw, Unlink, UserRound } from "lucide-react"
import type { ReactNode } from "react"

import {
  buttonMotion,
  KeyValueList,
  type KeyValueItem,
  SectionCard,
  Sensitive,
  sensitive,
  Spinner,
  StatusBadge,
} from "@/components/primitives"
import { useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { type AccountAction, AccountActionDialog } from "@/features/people/account-action-dialog"
import { LinkAccountDialog, UnlinkAccountDialog } from "@/features/people/link-account-dialog"
import {
  ACCOUNT_STATUS,
  actorName,
  formatDay,
  isExpired,
  LINK_METHOD,
  personName,
  roleLabels,
  waitingForAuth,
} from "@/features/people/people-format"
import { useDialog, useDialogState } from "@/features/people/people-hooks"
import { InviteMailStatus, StateBadge } from "@/features/people/people-ui"
import type { PersonDetail, PersonRow } from "@/features/people/types"
import { ACCOUNT_STATE } from "@/features/soci/soci-format"
import type { SocioDetail } from "@/features/soci/types"
import type { AzureMember } from "@/lib/api/types"
import { formatLicense } from "@/lib/format"

import { CopyValue, RetryAlert } from "./person-ui"
import { type Directory, holdsRole, type PersonView, recordOf, sameAddress, socioOf } from "./person-view"

/** The accounts behind the person: how they sign in, their Microsoft 365 account and their Telegram. */
export function AccountsPanel({
  view,
  directory,
  people,
}: {
  view: PersonView
  directory: Directory
  people: readonly PersonRow[]
}) {
  const record = recordOf(view)
  if (!record)
    return (
      <>
        {view.record?.status === "failed" ? (
          <RetryAlert>
            The People record can't be read right now, so how they sign in and their Telegram aren't known.
          </RetryAlert>
        ) : null}
        <div className="grid items-start gap-4 desk:grid-cols-2">
          <MicrosoftCard view={view} directory={directory} />
        </div>
      </>
    )
  return (
    <div className="grid items-start gap-4 desk:grid-cols-2">
      <SignInCard record={record} people={people} />
      <div className="flex min-w-0 flex-col gap-4">
        <MicrosoftCard view={view} directory={directory} />
        <TelegramCard record={record} />
      </div>
    </div>
  )
}

const muted = (text: string) => <span className="text-(--pn-fg-muted)">{text}</span>
const long = (text: string) => (
  <span className="[overflow-wrap:anywhere]">
    <Sensitive>{text}</Sensitive>
  </span>
)

/* ----------------------------------------------------------------------------------------------- Sign-in */

function SignInCard({ record, people }: { record: PersonDetail; people: readonly PersonRow[] }) {
  const canWrite = useCan("people:write")
  const canLink = useCan("people:link")
  const { account } = record
  const name = personName(record)
  const roles = roleLabels(record).length
  const link = useDialogState()
  const unlink = useDialogState()
  const dialog = useDialog<AccountAction>()
  const open = (kind: AccountAction["kind"], email: string) => dialog.show({ kind, personId: record.id, name, email })

  // The footer only when it has a button: a linked record offers nothing but Unlink, which needs people:link.
  const hasActions =
    canLink || (canWrite && (account.status === "invite" || (account.status === "none" && !!record.contactEmail)))

  return (
    <SectionCard
      title="PoliNetwork sign-in"
      action={<StateBadge state={ACCOUNT_STATUS[account.status]} />}
      footer={
        hasActions ? (
          <div className="flex flex-wrap gap-2">
            {canWrite && account.status === "none" && record.contactEmail ? (
              <Button size="sm" className={buttonMotion} onClick={() => open("invite", record.contactEmail ?? "")}>
                <Mail data-icon="inline-start" />
                Send invite
              </Button>
            ) : null}
            {canWrite && account.status === "invite" ? (
              <Button
                size="sm"
                variant="outline"
                className={buttonMotion}
                onClick={() => open("resend", account.email)}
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
              <Button size="sm" variant="ghost" className={buttonMotion} onClick={() => open("revoke", account.email)}>
                Revoke invite
              </Button>
            ) : null}
            {canLink && account.status === "linked" ? (
              <Button
                size="sm"
                variant="outline"
                className={`${buttonMotion} text-(--pn-danger-fg)`}
                disabled={waitingForAuth(record)}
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
        <p className="text-[13px] text-(--pn-fg-muted)">
          <Sensitive>{record.firstName}</Sensitive>'s roles wait here until they accept an invite, signing in with any
          account, or someone links one by hand.
          {record.contactEmail ? "" : " Add a contact email to send an invite."}
        </p>
      ) : null}
      {account.status === "invite" ? (
        <KeyValueList
          items={[
            { key: "Sent to", value: long(account.email) },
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
          ]}
        />
      ) : null}
      {account.status === "linked" ? <LinkedAccount record={record} account={account} people={people} /> : null}

      {canWrite ? (
        <AccountActionDialog action={dialog.target} open={dialog.open} onOpenChange={dialog.onOpenChange} />
      ) : null}
      {canLink ? (
        <>
          <LinkAccountDialog
            key={`link-${link.key}`}
            open={link.open}
            onOpenChange={link.onOpenChange}
            person={{ id: record.id, name, firstName: record.firstName, roles }}
          />
          <UnlinkAccountDialog
            key={`unlink-${unlink.key}`}
            open={unlink.open}
            onOpenChange={unlink.onOpenChange}
            person={{ id: record.id, name, roles }}
          />
        </>
      ) : null}
    </SectionCard>
  )
}

/** Name and email are PoliNetwork Auth's, not the record's: `null` when Auth doesn't list the account or can't answer. */
function LinkedAccount({
  record,
  account,
  people,
}: {
  record: PersonDetail
  account: Extract<PersonDetail["account"], { status: "linked" }>
  people: readonly PersonRow[]
}) {
  const { identity } = record
  const known = holdsRole(record)
  const items: KeyValueItem[] = [
    {
      key: "Name",
      value: identity?.name ? long(identity.name) : null,
      hint: !identity?.name
        ? "PoliNetwork Auth doesn't list this account, or couldn't be reached."
        : identity.nameVerified === false
          ? "Typed by them, not from PoliNetwork APS."
          : undefined,
    },
    { key: "Email", value: identity?.email ? long(identity.email) : null },
    {
      key: "PoliNetwork APS",
      value: !identity ? null : identity.microsoft365Linked ? "Linked" : muted(known ? "Not linked" : "Not known"),
      hint:
        !identity || identity.microsoft365Linked
          ? undefined
          : known
            ? sensitive`The association's Microsoft 365 account. Only ${record.firstName} can link it, in PoliNetwork Auth.`
            : sensitive`If ${record.firstName} already linked it in PoliNetwork Auth, it shows once Auth applies one of their roles.`,
    },
    {
      key: "Linked",
      value: (
        <>
          {account.linkedOn ? formatDay(account.linkedOn) : "Date not known"}
          {account.linkedBy ? (
            <>
              {" "}
              by <Sensitive>{actorName(account.linkedBy, people)}</Sensitive>
            </>
          ) : null}
        </>
      ),
      hint: LINK_METHOD[account.method],
    },
    { key: "Account ID", value: <CopyValue value={account.sub} what="Account ID" />, mono: true },
  ]
  return <KeyValueList items={items} />
}

/* ----------------------------------------------------------------------------------------- Microsoft 365 */

function MicrosoftCard({ view, directory }: { view: PersonView; directory: Directory }) {
  const socio = socioOf(view)
  const record = recordOf(view)
  const member = directory.status === "found" ? directory.member : null
  const id = socio?.entraObjectId ?? member?.id
  const card = (children: ReactNode, action?: ReactNode) => (
    <SectionCard title="Microsoft 365" action={action}>
      {children}
    </SectionCard>
  )

  if (!socio && !member) {
    if (directory.status === "loading")
      return card(
        <span role="status" className="flex items-center gap-2 text-[13px] text-(--pn-fg-muted)">
          <Spinner />
          Reading the directory…
        </span>
      )
    if (directory.status === "failed")
      return card(<RetryAlert onRetry={directory.retry}>Microsoft 365 can't be read right now.</RetryAlert>)
    return card(
      <p className="text-[13px] text-(--pn-fg-muted)">
        {directory.status === "none"
          ? "The directory doesn't list the account linked in PoliNetwork Auth."
          : record?.identity?.microsoft365Linked
            ? "Linked in PoliNetwork Auth. Its details need access to Microsoft 365 › Members."
            : "No account known. It shows here once PoliNetwork APS is linked in PoliNetwork Auth."}
      </p>
    )
  }

  return card(
    <>
      <KeyValueList
        items={[...addressItem(view, member), ...microsoftItems(socio, member, directory.status === "loading", id)]}
      />
      {directory.status === "failed" ? (
        <RetryAlert onRetry={directory.retry} className="mt-4">
          Microsoft 365 can't be read right now, so the licenses aren't known.
        </RetryAlert>
      ) : null}
    </>,
    socio ? <StateBadge state={ACCOUNT_STATE[socio.accountState]} /> : undefined
  )
}

/** The address, only when it says something the contacts don't: how the account was found, or that it has changed. */
function addressItem(view: PersonView, member: AzureMember | null): KeyValueItem[] {
  const socio = socioOf(view)
  if (!member?.mail) return []
  if (!socio && !view.member)
    return [
      {
        key: "Email",
        value: long(member.mail),
        hint: "Found by the address linked in PoliNetwork Auth.",
      },
    ]
  if (socio && !sameAddress(member.mail, socio.mailbox))
    return [{ key: "Email", value: long(member.mail), hint: sensitive`The Libro Soci still has ${socio.mailbox}.` }]
  return []
}

function microsoftItems(
  socio: SocioDetail | null,
  member: AzureMember | null,
  loading: boolean,
  id: string | undefined
): KeyValueItem[] {
  const name = member?.displayName ?? socio?.displayName
  const inSoci = member?.isMember ?? socio?.inSoci ?? null
  // The socio's first: for a while after a change of number the directory still lists the old one.
  const number = socio?.accountNumber ?? member?.employeeId ?? null
  const licenses = member?.assignedLicensesIds.map(formatLicense) ?? []
  const deleted = socio?.accountState === "deleted"
  const items: KeyValueItem[] = [{ key: "Display name", value: name ? long(name) : null }]
  if (deleted)
    items.push({ key: "Deleted on", value: socio.accountDeletedOn ? formatDay(socio.accountDeletedOn) : null })
  else {
    items.push(
      { key: "Soci group", value: inSoci === null ? null : inSoci ? "Member" : muted("Not a member") },
      { key: "Member number", value: number ? <Sensitive>{number}</Sensitive> : null, mono: number !== null }
    )
    if (loading) items.push({ key: "Licenses", value: <Spinner /> })
    else if (member) items.push({ key: "Licenses", value: licenses.length ? licenses.join(", ") : muted("None") })
  }
  if (id) items.push({ key: "Object ID", value: <CopyValue value={id} what="Object ID" />, mono: true })
  return items
}

/* ---------------------------------------------------------------------------------------------- Telegram */

function TelegramCard({ record }: { record: PersonDetail }) {
  const canOpenUser = useCan("tg:users:read")
  const { telegram, firstName, account } = record
  if (!telegram)
    return (
      <SectionCard title="Telegram">
        <p className="text-[13px] text-(--pn-fg-muted)">
          {account.status !== "linked"
            ? sensitive`Not known. It shows once an account is linked and ${firstName} links Telegram to it.`
            : holdsRole(record)
              ? sensitive`Not linked. Only ${firstName} can link it, in PoliNetwork Auth.`
              : sensitive`Not known. If ${firstName} already linked it in PoliNetwork Auth, it shows once Auth applies one of their roles.`}
        </p>
      </SectionCard>
    )
  return (
    <SectionCard
      title="Telegram"
      action={
        canOpenUser ? (
          <Button
            size="sm"
            variant="ghost"
            className={buttonMotion}
            nativeButton={false}
            render={<Link to="/dashboard/telegram/users/$userId" params={{ userId: telegram.id }} />}
          >
            <UserRound data-icon="inline-start" />
            Messages and grants
          </Button>
        ) : undefined
      }
    >
      <KeyValueList
        items={[
          {
            key: "Username",
            value: telegram.username ? (
              <CopyValue value={`@${telegram.username}`} what="Telegram username" />
            ) : (
              muted("None")
            ),
            mono: telegram.username !== null,
          },
          { key: "Telegram ID", value: <CopyValue value={telegram.id} what="Telegram ID" />, mono: true },
        ]}
      />
    </SectionCard>
  )
}
