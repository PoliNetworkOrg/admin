import { BadgeCheck, FileSearch, FileText, Hash, Pencil, Receipt } from "lucide-react"
import type { ReactNode } from "react"

import {
  buttonMotion,
  IconButton,
  InlineAlert,
  KeyValueList,
  type KeyValueItem,
  SectionCard,
  SectionEmpty,
  Sensitive,
} from "@/components/primitives"
import { useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { formatDay, todayIso } from "@/features/people/people-format"
import { useDialog, useDialogState } from "@/features/people/people-hooks"
import { Row, RowIcon, Rows } from "@/features/people/people-ui"
import { MarkPaidDialog, payableYears, ReceiptDialog, ReviewFeeDialog } from "@/features/soci/fee-dialogs"
import { FeeBadge, feeSummary } from "@/features/soci/fee-ui"
import { END_REASON, formatMemberNumber } from "@/features/soci/soci-format"
import { ChangeNumberDialog, EditSocioDialog } from "@/features/soci/socio-dialogs"
import type { Fee, SocioDetail, SocioRow } from "@/features/soci/types"

import { CopyValue, Disclosure, PanelColumns, RetryAlert } from "./person-ui"
import { type Directory, socioWarnings, splitFees } from "./person-view"

/** Their membership: the fees, which change every year, beside the register's entry, which hardly does. */
export function SocioPanel({
  socio,
  register,
  directory,
}: {
  socio: SocioDetail
  /** `null` when it isn't read: the viewer can't edit, or it failed. */
  register: SocioRow[] | null
  directory: Directory
}) {
  const canWrite = useCan("soci:write")
  return (
    <div className="flex flex-col gap-4">
      {canWrite && !register ? (
        <RetryAlert>
          The register can't be read right now, so Edit is off: it checks that nobody else has the same codice fiscale.
        </RetryAlert>
      ) : null}
      <SocioAlerts socio={socio} />
      <PanelColumns
        main={<FeesCard socio={socio} />}
        aside={<RegisterCard socio={socio} register={register} directory={directory} />}
      />
    </div>
  )
}

function SocioAlerts({ socio }: { socio: SocioDetail }) {
  const { mismatch, numberDiffers } = socioWarnings(socio)
  if (!mismatch && !numberDiffers) return null
  return (
    <div className="flex flex-col gap-2">
      {mismatch ? (
        <InlineAlert tone="warning">
          {mismatch}.{" "}
          {socio.mismatch === "still_in_soci"
            ? "The account still has the Socio role."
            : "The account doesn't have the Socio role."}
        </InlineAlert>
      ) : null}
      {numberDiffers ? (
        <InlineAlert tone="warning">
          Microsoft 365 has number <Sensitive>{socio.accountNumber}</Sensitive> on the account, not{" "}
          <Sensitive>{formatMemberNumber(socio.number)}</Sensitive>. Correct it in Microsoft 365, or use Change number
          to give both a new number.
        </InlineAlert>
      ) : null}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------- Fees */

function FeesCard({ socio }: { socio: SocioDetail }) {
  const canWrite = useCan("soci:write")
  const review = useDialog<Fee>()
  const receipt = useDialog<Fee>()
  /** `null`: from the card's header, for a payable year without a row yet. */
  const markPaid = useDialog<Fee | null>()
  const payable = payableYears(socio, socio.fees, todayIso())
  const { shown, settled } = splitFees(socio)
  const unopened = payable.filter((year) => !socio.fees.some((fee) => fee.year === year))

  const row = (fee: Fee) => (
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
        <FeeActions
          fee={fee}
          canReview={canWrite && fee.status === "uploaded"}
          canPay={canWrite && payable.includes(fee.year)}
          onReview={() => review.show(fee)}
          onReceipt={() => receipt.show(fee)}
          onPay={() => markPaid.show(fee)}
        />
      }
    />
  )

  return (
    <SectionCard
      title="Fees"
      padding="flush"
      action={
        canWrite && unopened.length ? (
          <Button size="sm" variant="outline" className={buttonMotion} onClick={() => markPaid.show(null)}>
            <BadgeCheck data-icon="inline-start" />
            Mark as paid
          </Button>
        ) : undefined
      }
    >
      {socio.fees.length === 0 ? <SectionEmpty title="No fees yet" /> : null}
      {shown.length ? <Rows>{shown.map(row)}</Rows> : null}
      {settled.length ? (
        <Disclosure
          label={`${settled.length} ${shown.length ? "earlier " : ""}${settled.length === 1 ? "year" : "years"}`}
          note={settled.every((fee) => fee.status === "paid") ? "All paid" : "Nothing due"}
        >
          <Rows>{settled.map(row)}</Rows>
        </Disclosure>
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
          years={markPaid.target ? [markPaid.target.year] : unopened}
          fee={markPaid.target}
          fees={socio.fees}
        />
      ) : null}
    </SectionCard>
  )
}

/** A receipt to review comes first and says so; the rest are icons, as in Soci › Fees. */
function FeeActions({
  fee,
  canReview,
  canPay,
  onReview,
  onReceipt,
  onPay,
}: {
  fee: Fee
  canReview: boolean
  canPay: boolean
  onReview: () => void
  onReceipt: () => void
  onPay: () => void
}) {
  return (
    <>
      {canReview ? (
        <Button size="sm" className={buttonMotion} aria-label={`Review the ${fee.label} receipt`} onClick={onReview}>
          <FileSearch data-icon="inline-start" />
          Review
        </Button>
      ) : fee.upload ? (
        <IconButton
          label="View receipt"
          ariaLabel={`View the ${fee.label} receipt`}
          icon={FileText}
          onClick={onReceipt}
        />
      ) : null}
      {canPay && !canReview ? (
        <Button
          size="sm"
          variant="outline"
          className={buttonMotion}
          aria-label={`Mark the ${fee.label} fee as paid`}
          onClick={onPay}
        >
          <BadgeCheck data-icon="inline-start" />
          Mark as paid
        </Button>
      ) : canPay ? (
        <IconButton
          label="Mark as paid"
          ariaLabel={`Mark the ${fee.label} fee as paid`}
          icon={BadgeCheck}
          onClick={onPay}
        />
      ) : null}
    </>
  )
}

/* ----------------------------------------------------------------------------------------- Register entry */

/**
 * What the Libro Soci keeps, without what the identity card already says: the name, the phone and whether the socio is
 * active.
 */
function RegisterCard({
  socio,
  register,
  directory,
}: {
  socio: SocioDetail
  register: SocioRow[] | null
  directory: Directory
}) {
  const canWrite = useCan("soci:write")
  const canRenumber = canWrite && socio.accountState !== "deleted"
  const edit = useDialogState()
  const changeNumber = useDialogState()
  /** The register needs it for an active socio, so there it is missing, not just unset. */
  const required = (value: ReactNode) => value ?? (socio.endedOn ? null : <Missing />)
  const number = formatMemberNumber(socio.number)
  const items: KeyValueItem[] = [
    { key: "Member number", value: <CopyValue value={number} what="Member number" />, mono: true },
    { key: "Admitted on", value: formatDay(socio.admittedOn) },
    ...(socio.endedOn
      ? [
          { key: "Ended on", value: formatDay(socio.endedOn) },
          { key: "Reason", value: socio.endReason ? END_REASON[socio.endReason] : null },
          { key: "Note", value: socio.endNote ? <Sensitive>{socio.endNote}</Sensitive> : null },
        ]
      : []),
    {
      key: "Codice fiscale",
      value: required(socio.codiceFiscale ? <CopyValue value={socio.codiceFiscale} what="Codice fiscale" /> : null),
      mono: socio.codiceFiscale !== null,
    },
    {
      key: "Birth date",
      value: required(socio.birthDate ? <Sensitive>{formatDay(socio.birthDate)}</Sensitive> : null),
    },
    { key: "Birth place", value: required(socio.birthPlace ? <Sensitive>{socio.birthPlace}</Sensitive> : null) },
    { key: "Residence", value: required(socio.residence ? <Sensitive>{socio.residence}</Sensitive> : null) },
    ...(socio.alias ? [{ key: "Alias", value: <Sensitive>{socio.alias}</Sensitive> }] : []),
  ]
  return (
    <SectionCard
      title="Register entry"
      action={
        canWrite ? (
          <>
            {canRenumber ? (
              <Button
                size="sm"
                variant="ghost"
                className={buttonMotion}
                disabled={directory.status === "loading"}
                onClick={changeNumber.show}
              >
                <Hash data-icon="inline-start" />
                Change number
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className={buttonMotion}
              aria-label="Edit the register entry"
              disabled={!register}
              onClick={edit.show}
            >
              <Pencil data-icon="inline-start" />
              Edit
            </Button>
          </>
        ) : undefined
      }
    >
      <KeyValueList items={items} />
      {canWrite && register ? (
        <EditSocioDialog
          key={`edit-${edit.key}`}
          open={edit.open}
          onOpenChange={edit.onOpenChange}
          socio={socio}
          register={register}
        />
      ) : null}
      {canRenumber ? (
        <ChangeNumberDialog
          key={`number-${changeNumber.key}`}
          open={changeNumber.open}
          onOpenChange={changeNumber.onOpenChange}
          socio={socio}
          address={directory.status === "found" ? directory.member.mail : null}
        />
      ) : null}
    </SectionCard>
  )
}

function Missing() {
  return <span className="font-medium text-(--pn-warning-fg)">Missing</span>
}
