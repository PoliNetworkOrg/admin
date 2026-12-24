import { Link } from "@tanstack/react-router"
import { BadgeCheck, FileSearch, FileText, Hash, Pencil, Receipt } from "lucide-react"
import { useState } from "react"

import {
  buttonMotion,
  Chip,
  IconButton,
  InlineAlert,
  KeyValueList,
  type KeyValueItem,
  RecordHeader,
  SectionCard,
  SectionEmpty,
  Sensitive,
  SensitiveDetails,
  Unset,
} from "@/components/primitives"
import { PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { actorName, formatDay, sortedRoleLabels, todayIso } from "@/features/people/people-format"
import { useDialog, useDialogState } from "@/features/people/people-hooks"
import { PersonAvatar, Row, RowIcon, Rows, StateBadge } from "@/features/people/people-ui"
import type { PersonRow } from "@/features/people/types"
import { formatDateTime } from "@/lib/format"

import { MarkPaidDialog, payableYears, ReceiptDialog, ReviewFeeDialog } from "./fee-dialogs"
import { FeeBadge, feeSummary } from "./fee-ui"
import { MembershipStatusDialog } from "./lifecycle-dialogs"
import {
  ACCOUNT_STATE,
  END_REASON,
  formatMemberNumber,
  MISMATCH,
  missingDetails,
  socioName,
  socioStatus,
} from "./soci-format"
import { ChangeNumberDialog, EditSocioDialog } from "./socio-dialogs"
import type { Fee, SocioDetail, SocioRow } from "./types"

const BACK = { label: "the register", link: { to: "/dashboard/people/soci" } } as const

const value = (text: string | null, mono = false) =>
  text ? (
    <span className={mono ? "font-mono" : undefined}>
      <Sensitive>{text}</Sensitive>
    </span>
  ) : (
    <Unset />
  )

/**
 * The People record linked to the socio's account, for viewers with `people:read` (the backend sends `person` only to
 * them): its name opens the person page, followed by its current roles.
 */
function volunteerItem(socio: SocioDetail): KeyValueItem[] {
  if (socio.person === undefined) return []
  const { person } = socio
  if (!person)
    return [
      {
        key: "Volunteer roles",
        value: <Unset />,
        hint: "No People record found for this PoliNetwork APS account. A volunteer whose account holds no role in PoliNetwork Auth yet, or who signed in with another account, isn't found.",
      },
    ]
  const roles = sortedRoleLabels(person.roles)
  return [
    {
      key: "Volunteer roles",
      value: (
        <span className="flex flex-col items-start gap-1.5">
          <Link
            to="/dashboard/people/$personId"
            params={{ personId: person.id }}
            className="text-(--pn-accent) hover:underline"
          >
            <Sensitive>{person.name}</Sensitive>
          </Link>
          {roles.length ? (
            <span className="flex flex-wrap gap-1.5">
              {roles.map((role) => (
                <Chip key={role} className="max-w-full">
                  <span className="truncate">{role}</span>
                </Chip>
              ))}
            </span>
          ) : (
            <span className="text-(--pn-fg-muted)">No current roles</span>
          )}
        </span>
      ),
      // The backend sends no statuses here: whether Auth has confirmed each role is on the person page.
      hint: roles.length
        ? "Including roles PoliNetwork Auth hasn't confirmed yet: their status is on the person page."
        : undefined,
    },
  ]
}

/**
 * One socio: the bookkeeping data, the Microsoft 365 account and the People record linked to it, the fees with their
 * receipts and the record's history.
 */
export function SocioPage({
  socio,
  register,
  people,
}: {
  socio: SocioDetail
  register: SocioRow[]
  /** People records, to name who did what; empty without `people:read`. */
  people: PersonRow[]
}) {
  const canWrite = useCan("soci:write")
  const edit = useDialogState()
  const membership = useDialogState()
  const membershipVersion = `${socio.entraObjectId}:${socio.updatedAt}:${socio.endedOn}`
  const [changedMembershipVersion, setChangedMembershipVersion] = useState<string | null>(null)
  const awaitingMembershipRefresh = changedMembershipVersion === membershipVersion
  const changeNumber = useDialogState()
  const review = useDialog<Fee>()
  const receipt = useDialog<Fee>()
  /** `null`: Mark as paid from the card's header, for any payable year. */
  const markPaid = useDialog<Fee | null>()
  const payable = payableYears(socio, socio.fees, todayIso())
  const name = socioName(socio)
  const missing = missingDetails(socio)
  const deleted = socio.accountState === "deleted"
  const numberDiffers = socio.accountNumber !== null && socio.accountNumber !== String(socio.number)

  const details: KeyValueItem[] = [
    { key: "Legal name", value: <Sensitive>{name}</Sensitive> },
    { key: "Alias", value: value(socio.alias) },
    { key: "Codice fiscale", value: value(socio.codiceFiscale, true) },
    { key: "Birth date", value: socio.birthDate ? <Sensitive>{formatDay(socio.birthDate)}</Sensitive> : <Unset /> },
    { key: "Birth place", value: value(socio.birthPlace) },
    { key: "Residence", value: value(socio.residence) },
    { key: "Phone", value: value(socio.phone) },
  ]
  const admission: KeyValueItem[] = [
    {
      key: "Member number",
      value: (
        <span className="font-mono">
          <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>
        </span>
      ),
    },
    { key: "Admitted on", value: formatDay(socio.admittedOn) },
    ...(socio.endedOn
      ? [
          { key: "Ended on", value: formatDay(socio.endedOn) },
          { key: "Reason", value: socio.endReason ? END_REASON[socio.endReason] : <Unset /> },
          { key: "Note", value: value(socio.endNote) },
        ]
      : []),
  ]
  const account: KeyValueItem[] = [
    {
      key: "Mailbox",
      value: (
        <span className="font-mono break-all">
          <Sensitive>{socio.mailbox}</Sensitive>
        </span>
      ),
    },
    { key: "Display name", value: <Sensitive>{socio.displayName}</Sensitive> },
    { key: "Account", value: <StateBadge state={ACCOUNT_STATE[socio.accountState]} /> },
    ...(deleted
      ? [{ key: "Deleted on", value: socio.accountDeletedOn ? formatDay(socio.accountDeletedOn) : <Unset /> }]
      : [
          {
            key: "Soci group",
            value: socio.inSoci === null ? <Unset /> : socio.inSoci ? "Member" : "Not a member",
          },
          { key: "Number in Microsoft 365", value: value(socio.accountNumber, true) },
        ]),
    ...volunteerItem(socio),
    {
      key: "Object ID",
      value: (
        <span className="font-mono text-xs break-all">
          <Sensitive>{socio.entraObjectId}</Sensitive>
        </span>
      ),
    },
  ]

  return (
    <>
      <PageBar width="record" back={BACK} crumb="Soci" context={<Sensitive>{name}</Sensitive>} />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={<Sensitive>{name}</Sensitive>}
            avatar={<PersonAvatar name={name} size={64} muted={!!socio.endedOn} />}
            badge={<StateBadge state={socioStatus(socio)} />}
            meta={
              <>
                <span className="font-mono">
                  <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>
                </span>
                {socio.alias ? (
                  <>
                    {" "}
                    · goes by <Sensitive>{socio.alias}</Sensitive>
                  </>
                ) : null}
              </>
            }
            actions={
              canWrite ? (
                <>
                  <Button size="sm" variant="outline" className={buttonMotion} onClick={edit.show}>
                    <Pencil data-icon="inline-start" />
                    Edit
                  </Button>
                  {!deleted ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={buttonMotion}
                      onClick={membership.show}
                      disabled={awaitingMembershipRefresh}
                    >
                      {socio.endedOn ? "Restore" : "End status"}
                    </Button>
                  ) : null}
                  {deleted ? null : (
                    <Button size="sm" variant="outline" className={buttonMotion} onClick={changeNumber.show}>
                      <Hash data-icon="inline-start" />
                      Change number
                    </Button>
                  )}
                </>
              ) : undefined
            }
          />

          {awaitingMembershipRefresh ? (
            <InlineAlert tone="warning">
              Membership changed successfully. Reload the page to see its current status.
            </InlineAlert>
          ) : null}
          {socio.mismatch || numberDiffers || (missing.length && !socio.endedOn) ? (
            <div className="flex flex-col gap-2">
              {socio.mismatch ? (
                <InlineAlert tone="warning">
                  {MISMATCH[socio.mismatch]}.{" "}
                  {socio.mismatch === "still_in_soci"
                    ? "The account still has the Socio role."
                    : "The account doesn't have the Socio role."}
                </InlineAlert>
              ) : null}
              {numberDiffers ? (
                <InlineAlert tone="warning">
                  Microsoft 365 has number <Sensitive>{socio.accountNumber}</Sensitive> on the account, not{" "}
                  <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>. Correct it in Microsoft 365, or use Change
                  number to give both a new number.
                </InlineAlert>
              ) : null}
              {missing.length && !socio.endedOn ? (
                <InlineAlert tone="neutral">Missing: {missing.join(", ")}.</InlineAlert>
              ) : null}
            </div>
          ) : null}

          <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <SectionCard title="Bookkeeping data">
                <KeyValueList items={details} />
              </SectionCard>
              <SectionCard title="Admission">
                <KeyValueList items={admission} />
              </SectionCard>
            </div>
            <SectionCard title="Microsoft 365 account">
              <KeyValueList items={account} />
            </SectionCard>
          </div>

          <SectionCard
            title="Fees"
            count={socio.fees.length}
            padding="flush"
            action={
              canWrite && payable.length ? (
                <Button size="sm" variant="outline" className={buttonMotion} onClick={() => markPaid.show(null)}>
                  <BadgeCheck data-icon="inline-start" />
                  Mark as paid
                </Button>
              ) : undefined
            }
          >
            {socio.fees.length === 0 ? (
              <SectionEmpty title="No fees yet" />
            ) : (
              <Rows>
                {socio.fees.map((fee) => (
                  <Row
                    key={fee.year}
                    lead={<RowIcon icon={Receipt} />}
                    title={
                      <>
                        <span className="font-mono">{fee.label}</span>
                        <FeeBadge status={fee.status} />
                      </>
                    }
                    meta={feeSummary(fee)}
                    end={
                      <>
                        {fee.status === "uploaded" && canWrite ? (
                          <IconButton
                            label="Review"
                            ariaLabel={`Review the ${fee.label} receipt`}
                            icon={FileSearch}
                            onClick={() => review.show(fee)}
                          />
                        ) : fee.upload ? (
                          <IconButton
                            label="View receipt"
                            ariaLabel={`View the ${fee.label} receipt`}
                            icon={FileText}
                            onClick={() => receipt.show(fee)}
                          />
                        ) : null}
                        {canWrite && payable.includes(fee.year) ? (
                          <IconButton
                            label="Mark as paid"
                            ariaLabel={`Mark the ${fee.label} fee as paid`}
                            icon={BadgeCheck}
                            onClick={() => markPaid.show(fee)}
                          />
                        ) : null}
                      </>
                    }
                  />
                ))}
              </Rows>
            )}
          </SectionCard>

          <SectionCard title="Activity" count={socio.activity.length} padding="flush">
            {socio.activity.length === 0 ? (
              <SectionEmpty title="No activity yet" />
            ) : (
              <Rows>
                {socio.activity.map((entry) => {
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
                          <SensitiveDetails numbers>{entry.text}</SensitiveDetails>
                        </span>
                      }
                      meta={formatDateTime(new Date(entry.at))}
                    />
                  )
                })}
              </Rows>
            )}
          </SectionCard>
        </div>
      </PageContent>
      {canWrite ? (
        <EditSocioDialog
          key={`edit-${edit.key}`}
          open={edit.open}
          onOpenChange={edit.onOpenChange}
          socio={socio}
          register={register}
        />
      ) : null}
      {canWrite && review.target ? (
        <ReviewFeeDialog
          key={`review-${review.key}`}
          open={review.open}
          onOpenChange={review.onOpenChange}
          socio={socio}
          fee={review.target}
        />
      ) : null}
      {receipt.target ? (
        <ReceiptDialog
          key={`receipt-${receipt.key}`}
          open={receipt.open}
          onOpenChange={receipt.onOpenChange}
          socio={socio}
          fee={receipt.target}
        />
      ) : null}
      {canWrite ? (
        <MarkPaidDialog
          key={`paid-${markPaid.key}`}
          open={markPaid.open}
          onOpenChange={markPaid.onOpenChange}
          socio={socio}
          years={markPaid.target ? [markPaid.target.year] : payable}
          fee={markPaid.target}
          fees={socio.fees}
        />
      ) : null}
      {canWrite && !deleted ? (
        <MembershipStatusDialog
          key={`membership-${membership.key}`}
          onChanged={() => setChangedMembershipVersion(membershipVersion)}
          open={membership.open}
          onOpenChange={membership.onOpenChange}
          socio={socio}
        />
      ) : null}
      {canWrite && !deleted ? (
        <ChangeNumberDialog
          key={`number-${changeNumber.key}`}
          open={changeNumber.open}
          onOpenChange={changeNumber.onOpenChange}
          socio={socio}
        />
      ) : null}
    </>
  )
}
