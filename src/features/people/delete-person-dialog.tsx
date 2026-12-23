import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Trash2 } from "lucide-react"
import { useMemo } from "react"

import { FormDialog, InlineAlert, Sensitive, SensitiveDetails, sensitive, Spinner } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { pluralize } from "@/lib/format"

import { deletePerson } from "./people-delete.functions"
import { errorMessage, useLoaded, useRefreshAfter } from "./people-hooks"
import { peopleReasonOf } from "./people-reasons"
import { hidingIn } from "./people-ui"
import type { DeletedPerson, PeopleReason } from "./people.contract"

/** What the backend's dry run answered: what goes with the record, or why it can't go. */
type Check = { ok: true; deleted: DeletedPerson } | { ok: false; reason: PeopleReason | null; message: string }

const CHECK_ERROR = "Couldn't check whether the record can be deleted. Close this and try again."

/** "3 role assignments, the HR note, 5 history entries and 1 open invite", from the dry run's counts. */
export function deletedParts(deleted: DeletedPerson) {
  return [
    deleted.assignments ? pluralize(deleted.assignments, "role assignment") : null,
    deleted.note ? "the HR note" : null,
    deleted.activity ? pluralize(deleted.activity, "history entry") : null,
    deleted.invitesRevoked ? pluralize(deleted.invitesRevoked, "open invite") : null,
  ].filter((part) => part !== null)
}

function joinParts(parts: readonly string[]) {
  if (parts.length <= 1) return parts.join("")
  return `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`
}

/**
 * Delete record (`people:delete`): only a record that never became real, never linked to an account and none of whose
 * roles was ever sent to PoliNetwork Auth. Opening it runs the backend's dry run, which says what goes with the record
 * (assignments, HR note, history, open invites), or why it can't go and what to do instead. `leave` is set on the
 * record's own page, which no longer exists once it is deleted: the dialog then returns to People.
 */
export function DeletePersonDialog({
  open,
  onOpenChange,
  person,
  leave = false,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** `capo`: the record holds a Capo Admin role, so admins may have it as Capo Admin of reference. */
  person: { id: string; name: string; capo?: boolean }
  leave?: boolean
}) {
  const remove = useServerFn(deletePerson)
  const refresh = useRefreshAfter()
  const router = useRouter()
  const navigate = useNavigate()

  const check = useLoaded(
    useMemo(
      () =>
        open
          ? async (): Promise<Check> => {
              try {
                return { ok: true, deleted: await remove({ data: { personId: person.id, dryRun: true } }) }
              } catch (caught) {
                console.error(caught)
                return { ok: false, reason: peopleReasonOf(caught), message: errorMessage(caught, CHECK_ERROR) }
              }
            }
          : null,
      [open, person.id, remove]
    ),
    // Closing keeps the answer on screen through the exit animation; the dialog is keyed per opening.
    true
  )
  const result = check.data

  async function submit() {
    if (!result?.ok) return
    try {
      await remove({ data: { personId: person.id } })
    } catch (caught) {
      console.error(caught)
      throw new Error(errorMessage(caught, "Couldn't delete the record."), { cause: caught })
    }
    const message = `${person.name}'s record deleted.`
    if (leave) {
      onOpenChange(false)
      try {
        await navigate({ to: "/dashboard/people" })
        await router.invalidate({ sync: true })
        appToast.success(hidingIn(message, [person.name]))
      } catch (caught) {
        console.error(caught)
        appToast.warning(hidingIn(`${message.replace(/\.$/, "")}, but the page couldn't refresh.`, [person.name]))
      }
      return
    }
    await refresh(message, "success", [person.name])
    onOpenChange(false)
  }

  function body() {
    if (check.failed) return <InlineAlert>{CHECK_ERROR}</InlineAlert>
    if (!result)
      return (
        <p className="flex items-center gap-2 text-[14px] text-(--pn-fg-muted)">
          <Spinner className="size-4" />
          Checking what goes with the record…
        </p>
      )
    if (!result.ok)
      return (
        <div className="flex flex-col gap-3">
          <InlineAlert tone={result.reason === "mail_sending" ? "info" : "danger"}>
            <SensitiveDetails>{result.message}</SensitiveDetails>
          </InlineAlert>
          {result.reason === "record_was_linked" || result.reason === "role_was_sent" ? (
            <p className="text-[13px] text-(--pn-fg-muted)">
              A record that was ever linked, or whose roles PoliNetwork Auth ever held, stays for history. If{" "}
              <Sensitive>{person.name}</Sensitive> no longer has a role, end each one on the record. If it's a
              duplicate, open the record to keep and use Merge with another record there.
            </p>
          ) : null}
        </div>
      )
    const parts = deletedParts(result.deleted)
    return (
      <div className="flex flex-col gap-3 text-[14px]">
        <p>
          {parts.length ? (
            <SensitiveDetails>{`It goes with ${joinParts(parts)}.`}</SensitiveDetails>
          ) : (
            "It has no roles, note, history or invites: only the record goes."
          )}
          {result.deleted.invitesRevoked ? " The invite link stops working." : ""}
        </p>
        {person.capo ? (
          <p>
            Admins who have <Sensitive>{person.name}</Sensitive> as Capo Admin of reference are left without one.
          </p>
        ) : null}
        <p className="text-[13px] text-(--pn-fg-muted)">
          It was never linked to an account and PoliNetwork Auth never held its roles, so nobody loses access. Only the
          audit log keeps a summary of it.
        </p>
      </div>
    )
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={result && !result.ok ? "Can't delete record" : "Delete record?"}
      description={
        result && !result.ok
          ? sensitive`${person.name} (${person.id}) stays.`
          : sensitive`${person.name} (${person.id}) will be deleted for good. This can't be undone.`
      }
      noun="record"
      dirty={false}
      tone={result && !result.ok ? undefined : "danger"}
      icon={Trash2}
      submitLabel={result?.ok ? "Delete record" : undefined}
      onSubmit={submit}
    >
      {body()}
    </FormDialog>
  )
}
