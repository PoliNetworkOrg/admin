import { useServerFn } from "@tanstack/react-start"
import { useDeferredValue, useMemo, useState } from "react"

import {
  fieldControl,
  fieldHintId,
  FormDialog,
  InlineAlert,
  FormField,
  RadioCard,
  RadioCardGroup,
  Sensitive,
  sensitive,
  SensitiveDetails,
  Spinner,
  StatusBadge,
  useUnlessPrivate,
} from "@/components/primitives"
import { SearchField } from "@/components/shell"
import { Textarea } from "@/components/ui/textarea"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"

import { errorMessage, useLoaded, useRefreshAfter, useReloadAfterFailure } from "./people-hooks"
import { linkPersonAccount, searchPeopleAccounts, unlinkPersonAccount } from "./people-link.functions"
import { PersonAvatar } from "./people-ui"
import { UNLINK_REASON } from "./people.validation"

const LINK_ERROR = "Couldn't link account."

/**
 * Links a sign-in account from the IdP directory to a record, with the reason saved in its activity. Nothing is
 * matched automatically: whoever links checks the account is theirs. The record's pending roles then go to Auth.
 */
export function LinkAccountDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `roles`: how many roles the record holds, which go to Auth once linked. */
  person: { id: string; name: string; firstName: string; roles?: number }
}) {
  const search = useServerFn(searchPeopleAccounts)
  const link = useServerFn(linkPersonAccount)
  const refresh = useRefreshAfter()
  const reload = useReloadAfterFailure()
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim())
  const [selected, setSelected] = useState<string | null>(null)
  const [reason, setReason] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const unlessPrivate = useUnlessPrivate()

  const { data: accounts, failed } = useLoaded(
    useMemo(() => (open ? () => search({ data: { query: deferredQuery } }) : null), [open, deferredQuery, search]),
    true
  )
  const loadError = failed ? "Couldn't load accounts. Try again." : null

  const reasonError = submitted && !reason.trim() ? "Enter a reason." : undefined
  const chosen = accounts?.find((account) => account.id === selected) ?? null

  async function submit() {
    setSubmitted(true)
    if (!selected) throw new Error("Choose an account to link.")
    if (accounts?.find((account) => account.id === selected)?.linkedTo)
      throw new Error("That account is linked to another record.")
    if (!reason.trim()) return
    try {
      await link({ data: { personId: person.id, accountId: selected, reason: reason.trim() } })
    } catch (caught) {
      console.error(caught)
      reload()
      throw new Error(`${LINK_ERROR} ${errorMessage(caught, "")}`.trim(), { cause: caught })
    }
    await refresh("Account linked. PoliNetwork Auth applies the record's roles shortly.")
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Link account"
      description={sensitive`Connect a sign-in account to ${person.name} (${person.id}). Their pending roles go to PoliNetwork Auth, acting as you, and they can see their record in My area.`}
      noun="link"
      dirty={selected !== null || reason.trim() !== ""}
      submitLabel="Link account"
      onSubmit={submit}
      submitOnEnter={false}
    >
      <div className="flex flex-col gap-4">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Search accounts"
          placeholder="Search accounts by name or email…"
          className="w-full max-w-none"
        />
        <div className="flex flex-col gap-2">
          {loadError ? <p className="text-[13px] text-(--pn-danger-fg)">{loadError}</p> : null}
          {accounts === null && !loadError ? <Spinner className="size-4" /> : null}
          {accounts?.length === 0 ? (
            <p className="text-[13px] text-(--pn-fg-muted)">
              No accounts match. Check the spelling, or send an invite: they can accept it with any account.
            </p>
          ) : null}
          {accounts?.length ? (
            <RadioCardGroup label="Accounts" value={selected} onValueChange={setSelected}>
              {accounts.map((account) => (
                <RadioCard
                  key={account.id}
                  value={account.id}
                  lead={<PersonAvatar name={account.name} />}
                  label={<Sensitive>{account.name}</Sensitive>}
                  description={
                    <span className="flex flex-col gap-0.5">
                      <span className="font-mono [overflow-wrap:anywhere]">
                        <Sensitive>{account.email || account.id}</Sensitive>
                      </span>
                      {account.linkedTo ? (
                        <span>
                          Linked to <Sensitive>{account.linkedTo.name}</Sensitive> (
                          <Sensitive>{account.linkedTo.id}</Sensitive>)
                        </span>
                      ) : null}
                    </span>
                  }
                  end={account.linkedTo ? <StatusBadge tone="neutral">Linked</StatusBadge> : undefined}
                />
              ))}
            </RadioCardGroup>
          ) : null}
        </div>
        {chosen ? (
          <InlineAlert tone={chosen.linkedTo ? "danger" : "info"}>
            {chosen.linkedTo ? (
              sensitive`${chosen.name} is linked to ${chosen.linkedTo.name} (${chosen.linkedTo.id}). Unlink it there first.`
            ) : (
              <>
                {sensitive`Link ${chosen.email || chosen.name} to ${person.name}? `}
                {person.roles ? (
                  <SensitiveDetails>{`${pluralize(person.roles, "role")} go${person.roles === 1 ? "es" : ""} to PoliNetwork Auth, acting as you; Auth refuses any you can't give.`}</SensitiveDetails>
                ) : (
                  "The record has no roles yet."
                )}
              </>
            )}
          </InlineAlert>
        ) : null}
        <FormField label="Reason" htmlFor="link-reason" hint="Saved in the record's activity." error={reasonError}>
          <Textarea
            id="link-reason"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder={unlessPrivate(
              `How you know this account belongs to ${person.firstName}`,
              "How you know this account belongs to them"
            )}
            aria-invalid={reasonError ? true : undefined}
            aria-describedby={fieldHintId("link-reason")}
            className={cn(fieldControl, "min-h-20")}
          />
        </FormField>
      </div>
    </FormDialog>
  )
}

/**
 * Unlinks a record's account. Auth takes the record's roles back first; once it confirms, the account is detached and
 * the roles wait as pending for the next link. If Auth refuses, the account stays linked with its roles.
 */
export function UnlinkAccountDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  person: { id: string; name: string; roles: number }
}) {
  const unlink = useServerFn(unlinkPersonAccount)
  const refresh = useRefreshAfter()
  const reload = useReloadAfterFailure()
  const [reason, setReason] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const max = 500 - UNLINK_REASON.length
  const reasonError = submitted && !reason.trim() ? "Enter a reason." : undefined

  async function submit() {
    setSubmitted(true)
    if (!reason.trim()) return
    try {
      await unlink({ data: { personId: person.id, reason: reason.trim() } })
    } catch (caught) {
      console.error(caught)
      // Auth's refusal, or a lost answer, is recorded on the record before the error arrives.
      reload()
      throw new Error(errorMessage(caught, "Couldn't unlink the account."), { cause: caught })
    }
    await refresh(
      person.roles
        ? "Unlinking: PoliNetwork Auth takes the roles back, then the account is detached."
        : "Account unlinked."
    )
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Unlink account?"
      description={
        person.roles
          ? sensitive`PoliNetwork Auth revokes ${person.name}'s roles from this account, then the account is detached. The roles stay on the record as pending, and are given again when an account is linked. If Auth refuses, nothing changes.`
          : sensitive`The account is detached from ${person.name}'s record. The record and its history stay.`
      }
      noun="unlink"
      dirty={reason.trim() !== ""}
      submitLabel="Unlink account"
      tone="danger"
      onSubmit={submit}
    >
      <FormField
        label="Reason"
        htmlFor="unlink-reason"
        hint="Saved in the record's activity and sent to PoliNetwork Auth."
        error={reasonError}
        counter={{ length: reason.length, max }}
      >
        <Textarea
          id="unlink-reason"
          value={reason}
          maxLength={max}
          onChange={(event) => setReason(event.target.value)}
          placeholder="e.g. Linked to the wrong account"
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={fieldHintId("unlink-reason")}
          className={cn(fieldControl, "min-h-20")}
        />
      </FormField>
    </FormDialog>
  )
}
