import { useMatch, useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowRight, Combine } from "lucide-react"
import { type ReactNode, useDeferredValue, useState } from "react"

import {
  Chip,
  FormDialog,
  InlineAlert,
  RadioCard,
  RadioCardGroup,
  Sensitive,
  sensitive,
  SensitiveDetails,
} from "@/components/primitives"
import { appToast, SearchField } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { pluralize } from "@/lib/format"

import {
  ACCOUNT_STATUS,
  assignmentLabel,
  CAMPUS_LABEL,
  DUPLICATE_HINT,
  type DuplicateHint,
  duplicateHints,
  foldName,
  formatDay,
  personName,
} from "./people-format"
import { errorMessage, useRefreshAfter, useReloadAfterFailure } from "./people-hooks"
import { peopleReasonOf } from "./people-reasons"
import { AssignmentBadge, hidingIn, PersonAvatar, RefusalText, Row, Rows, StateBadge } from "./people-ui"
import { mergePersons } from "./people-write.functions"
import type { MergedAssignment, MergeFilledField, MergeResult, PersonRow } from "./types"

/** The preview keeps the two rows it was made for: a reload after the merge drops the removed one from `people`. */
type Step = { step: "pick" } | { step: "preview"; result: MergeResult; keep: PersonRow; remove: PersonRow }

/** At most this many records listed while searching, and records Auth created suggested on their own. */
const SEARCH_LIMIT = 8

const FIELD_LABEL = {
  contactEmail: "Contact email",
  phone: "Phone",
  courseCode: "Course",
  campus: "Campus",
  otherAssociations: "Other associations",
  representativeRoles: "Representative seats",
} satisfies Record<MergeFilledField, string>

const OUTCOME = {
  kept: { label: "Stays", tone: "neutral" },
  moved: { label: "Moves", tone: "brand" },
  dropped: { label: "Duplicate, dropped", tone: "warning" },
} as const

const BOTH_LINKED = (a: PersonRow, b: PersonRow) =>
  `${personName(a)} (${a.id}) and ${personName(b)} (${b.id}) are linked to different accounts. Merge the two accounts in PoliNetwork Auth first: the records then follow, or can be merged here.`

/** Which record stays by default: the one HR made over one People created for a role given in Auth, else this one. */
function defaultKeep(person: PersonRow, other: PersonRow) {
  const automatic = (row: PersonRow) => row.account.status === "linked" && row.account.method === "auth"
  return automatic(person) && !automatic(other) ? other.id : person.id
}

function matches(person: PersonRow, query: string) {
  const text = foldName(`${personName(person)} ${person.contactEmail ?? ""} ${person.id}`)
  return foldName(query)
    .split(" ")
    .every((word) => text.includes(word))
}

/** One record of the pair, as the preview compares them. */
function RecordSide({
  label,
  person,
  filled,
}: {
  label: string
  person: PersonRow
  /** On the removed side, the fields that fill the kept record's gaps. */
  filled?: readonly MergeFilledField[]
}) {
  const fills = (field: MergeFilledField) =>
    filled?.includes(field) ? <Chip className="text-(--pn-accent)">Fills the gap</Chip> : null
  const line = (key: string, value: ReactNode, field?: MergeFilledField) => (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-(--pn-fg-muted)">{key}</dt>
      <dd className="flex flex-wrap items-center gap-2 text-[13px] [overflow-wrap:anywhere]">
        {value ?? <span className="text-(--pn-fg-muted)">Not set</span>}
        {field ? fills(field) : null}
      </dd>
    </div>
  )
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-(--pn-r-4) border border-(--pn-line) p-3">
      <span className="text-xs font-medium text-(--pn-fg-muted)">{label}</span>
      <span className="flex items-center gap-2.5">
        <PersonAvatar name={personName(person)} size={32} />
        <span className="flex min-w-0 flex-col">
          <span className="text-[14px] font-medium [overflow-wrap:anywhere]">
            <Sensitive>{personName(person)}</Sensitive>
          </span>
          <span className="font-mono text-xs text-(--pn-fg-muted)">
            <Sensitive>{person.id}</Sensitive>
          </span>
        </span>
      </span>
      <dl className="flex flex-col gap-2">
        {line("Account", <StateBadge state={ACCOUNT_STATUS[person.account.status]} />)}
        {line(
          "Contact email",
          person.contactEmail ? <Sensitive>{person.contactEmail}</Sensitive> : null,
          "contactEmail"
        )}
        {line("Phone", person.phone ? <Sensitive>{person.phone}</Sensitive> : null, "phone")}
        {line("Course", person.course?.name ?? null, "courseCode")}
        {line("Campus", person.campus ? CAMPUS_LABEL[person.campus] : null, "campus")}
      </dl>
    </section>
  )
}

/** A start Auth refused never took effect: its end date records the refusal, not a time the role was held. */
function refusedStart(assignment: MergedAssignment) {
  return assignment.status === "refused" && assignment.change === "start"
}

function assignmentMeta(assignment: MergedAssignment) {
  const dates = refusedStart(assignment)
    ? `Assigned ${formatDay(assignment.since)}`
    : assignment.endedOn
      ? `${formatDay(assignment.since)} – ${formatDay(assignment.endedOn)}`
      : `Since ${formatDay(assignment.since)}`
  return `${dates} · from ${assignment.from}`
}

/**
 * Merge with another record… (`people:write`, plus `people:link` when a link moves): for two records of the same
 * person, typically one HR made and one People created for a role given by hand in PoliNetwork Auth. Pick the other
 * record (likely duplicates suggested) and which one stays, then the backend's dry run previews the merge side by side:
 * every assignment and whether it stays, moves or is dropped as a duplicate, the fields that fill gaps, the HR note, the
 * link and the invites. Confirming merges; the removed record is gone. Two records linked to different accounts are
 * refused: those accounts are merged in PoliNetwork Auth first.
 */
export function MergeRecordsDialog({
  open,
  onOpenChange,
  person,
  people,
  canLink,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The record whose page opened the dialog. */
  person: PersonRow
  /** Every record, to pick the other one from. */
  people: readonly PersonRow[]
  canLink: boolean
}) {
  const merge = useServerFn(mergePersons)
  const refresh = useRefreshAfter()
  const reload = useReloadAfterFailure()
  const router = useRouter()
  const navigate = useNavigate()
  /** The address holds the record only when the person was opened from People. */
  const opened = useMatch({ from: "/dashboard/people/$personId", shouldThrow: false })
  const [step, setStep] = useState<Step>({ step: "pick" })
  /** The merge went out: Back would show another pair while this one completes or the page refreshes. */
  const [merging, setMerging] = useState(false)
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query.trim())
  const [otherId, setOtherId] = useState<string | null>(null)
  const [keepId, setKeepId] = useState<string | null>(null)

  const others = people.filter((candidate) => candidate.id !== person.id)
  const hintedRows = others
    .map((candidate) => ({ candidate, hints: duplicateHints(person, candidate) }))
    // A linked record can only take an unlinked one: two linked records are always refused.
    .filter(
      ({ candidate, hints }) =>
        hints.length > 0 && !(person.account.status === "linked" && candidate.account.status === "linked")
    )
  // Same name or email first, all of them; then records Auth created, a few: a search finds the others.
  const hinted = [
    ...hintedRows.filter(({ hints }) => hints.some((hint) => hint !== "auth")),
    ...hintedRows.filter(({ hints }) => hints.every((hint) => hint === "auth")).slice(0, SEARCH_LIMIT),
  ]
  const listed = deferredQuery
    ? others
        .filter((candidate) => matches(candidate, deferredQuery))
        .slice(0, SEARCH_LIMIT)
        .map((candidate) => ({ candidate, hints: duplicateHints(person, candidate) }))
    : hinted
  const other = others.find((candidate) => candidate.id === otherId) ?? null
  const keep = other ? ((keepId ?? defaultKeep(person, other)) === other.id ? other : person) : null
  const remove = other && keep ? (keep === person ? other : person) : null

  const refusal =
    keep && remove
      ? keep.account.status === "linked" && remove.account.status === "linked"
        ? BOTH_LINKED(keep, remove)
        : remove.account.status === "linked" && !canLink
          ? `${personName(remove)}'s account would move to the record that stays, which needs the people:link permission too. Ask someone who has it, or keep ${personName(remove)}'s record instead.`
          : null
      : null

  function choose(id: string) {
    setOtherId(id)
    setKeepId(null)
  }

  async function submit() {
    if (step.step === "pick") {
      if (!keep || !remove) throw new Error("Choose the other record.")
      if (refusal) throw new Error(refusal)
      try {
        const result = await merge({ data: { keepId: keep.id, removeId: remove.id, dryRun: true } })
        setStep({ step: "preview", result, keep, remove })
      } catch (caught) {
        console.error(caught)
        const reason = peopleReasonOf(caught)
        throw new Error(
          reason === "records_both_linked" && keep && remove
            ? BOTH_LINKED(keep, remove)
            : errorMessage(caught, "Couldn't preview the merge. Try again."),
          { cause: caught }
        )
      }
      return
    }
    const { result } = step
    const kept = step.keep.id
    const removed = step.remove.id
    setMerging(true)
    try {
      await merge({ data: { keepId: kept, removeId: removed } })
    } catch (caught) {
      console.error(caught)
      setMerging(false)
      reload()
      throw new Error(errorMessage(caught, "Couldn't merge the records."), { cause: caught })
    }
    const message = `${result.remove.name} (${removed}) merged into ${result.keep.name} (${kept}).`
    const hide = [result.remove.name, removed, result.keep.name, kept]
    // This page's address may be the record that's gone: open the one that stays. From Soci or Microsoft 365 the address
    // still holds, since the link moved with the merge.
    if (removed === opened?.params.personId) {
      onOpenChange(false)
      try {
        await navigate({ to: "/dashboard/people/$personId", params: { personId: kept } })
        await router.invalidate({ sync: true })
        appToast.success(hidingIn(message, hide))
      } catch (caught) {
        console.error(caught)
        appToast.warning(hidingIn(`${message.replace(/\.$/, "")}, but the page couldn't refresh.`, hide))
      }
      return
    }
    await refresh(message, "success", hide)
    onOpenChange(false)
  }

  function pick() {
    return (
      <div className="flex flex-col gap-4">
        <SearchField
          value={query}
          onChange={setQuery}
          label="Search records"
          placeholder="Search records by name, email or ID…"
          className="w-full max-w-none"
        />
        <div className="flex flex-col gap-2">
          {!deferredQuery ? (
            <p className="text-xs text-(--pn-fg-muted)">
              {hinted.length
                ? "Likely duplicates: the same name or contact email, and records PoliNetwork Auth created."
                : "No likely duplicates: search for the other record."}
            </p>
          ) : null}
          {deferredQuery && listed.length === 0 ? (
            <p className="text-[13px] text-(--pn-fg-muted)">No records match.</p>
          ) : null}
          {listed.length ? (
            <RadioCardGroup label="Other record" hideLabel value={otherId} onValueChange={choose}>
              {listed.map(({ candidate, hints }) => (
                <RadioCard
                  key={candidate.id}
                  value={candidate.id}
                  lead={<PersonAvatar name={personName(candidate)} />}
                  label={<Sensitive>{personName(candidate)}</Sensitive>}
                  description={
                    <span className="flex flex-col gap-1">
                      <span className="font-mono [overflow-wrap:anywhere]">
                        <Sensitive>{candidate.id}</Sensitive>
                        {candidate.contactEmail ? (
                          <>
                            {" "}
                            · <Sensitive>{candidate.contactEmail}</Sensitive>
                          </>
                        ) : (
                          ""
                        )}
                      </span>
                      {hints.length ? (
                        <span className="flex flex-wrap gap-1">
                          {hints.map((hint: DuplicateHint) => (
                            <Chip key={hint}>{DUPLICATE_HINT[hint]}</Chip>
                          ))}
                        </span>
                      ) : null}
                    </span>
                  }
                  end={<StateBadge state={ACCOUNT_STATUS[candidate.account.status]} />}
                />
              ))}
            </RadioCardGroup>
          ) : null}
        </div>
        {other && keep ? (
          <RadioCardGroup label="Record that stays" value={keep.id} onValueChange={setKeepId}>
            {[person, other].map((candidate) => (
              <RadioCard
                key={candidate.id}
                value={candidate.id}
                label={sensitive`Keep ${personName(candidate)} (${candidate.id})`}
                description={
                  candidate.account.status === "linked" && candidate.account.method === "auth"
                    ? "Created by People for a role given in PoliNetwork Auth."
                    : candidate.account.status === "linked"
                      ? "Linked to an account."
                      : "Not linked to an account."
                }
              />
            ))}
          </RadioCardGroup>
        ) : null}
        {refusal && keep && remove ? (
          <InlineAlert>{hidingIn(refusal, [personName(keep), keep.id, personName(remove), remove.id])}</InlineAlert>
        ) : null}
      </div>
    )
  }

  function preview(result: MergeResult, kept: PersonRow, removed: PersonRow) {
    const moved = result.assignments.filter((a) => a.outcome === "moved").length
    // Other associations are combined, not gap-filled.
    const gaps = result.filled.filter((field) => field !== "otherAssociations")
    // Roles that go to Auth once the record is linked: not held there yet, on the record that now holds the link.
    const givesRoles = result.assignments.some(
      (a) =>
        a.outcome !== "dropped" &&
        a.endedOn === null &&
        a.status !== "applied" &&
        (result.link === "moved" ? a.from === kept.id : a.from === removed.id)
    )
    return (
      <div className="flex flex-col gap-4">
        <div className="grid items-stretch gap-3 min-[560px]:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <RecordSide label="Removed" person={removed} filled={result.filled} />
          <ArrowRight
            aria-hidden
            className="size-4 self-center justify-self-center text-(--pn-fg-muted) max-[559px]:rotate-90"
          />
          <RecordSide label="Stays" person={kept} />
        </div>

        <section className="flex flex-col gap-1.5">
          <h3 className="text-[14px] font-medium">
            Roles on <Sensitive>{result.keep.name}</Sensitive> after the merge
            <span className="ml-1.5 text-(--pn-fg-muted)">
              · {pluralize(moved, "assignment")} {moved === 1 ? "moves" : "move"}
            </span>
          </h3>
          {result.assignments.length ? (
            <div className="rounded-(--pn-r-4) border border-(--pn-line)">
              <Rows>
                {result.assignments.map((assignment) => (
                  <Row
                    key={assignment.id}
                    lead={null}
                    title={
                      <span className={assignment.endedOn ? "text-(--pn-fg-muted)" : undefined}>
                        {assignmentLabel(assignment)}
                        {assignment.endedOn ? (refusedStart(assignment) ? " (refused)" : " (ended)") : ""}
                      </span>
                    }
                    meta={<SensitiveDetails>{assignmentMeta(assignment)}</SensitiveDetails>}
                    detail={
                      assignment.outcome === "dropped" ||
                      ((assignment.status === "refused" || assignment.status === "needs_approval") &&
                        assignment.refusal) ? (
                        <span className="flex flex-col gap-1">
                          {assignment.outcome === "dropped" ? (
                            <span>Both records hold it: one stays, from the earlier start date.</span>
                          ) : null}
                          {assignment.status === "refused" || assignment.status === "needs_approval" ? (
                            <RefusalText refusal={assignment.refusal} />
                          ) : null}
                        </span>
                      ) : undefined
                    }
                    end={
                      <>
                        {/* Where Auth will stand, when it says something: "Waiting for Auth" would only describe the dry run. */}
                        {assignment.outcome !== "dropped" &&
                        !assignment.endedOn &&
                        (assignment.status === "needs_approval" || assignment.status === "refused") ? (
                          <AssignmentBadge assignment={assignment} />
                        ) : null}
                        <StateBadge state={OUTCOME[assignment.outcome]} />
                      </>
                    }
                  />
                ))}
              </Rows>
            </div>
          ) : (
            <p className="text-[13px] text-(--pn-fg-muted)">Neither record has roles.</p>
          )}
        </section>

        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[13px]">
          <li>
            <SensitiveDetails>
              {gaps.length
                ? `${gaps.map((field) => FIELD_LABEL[field]).join(", ")} from ${removed.id} fill${gaps.length === 1 ? "s" : ""} empty fields of ${kept.id}; fields set on both keep ${kept.id}'s value.`
                : `No field of ${removed.id} fills an empty one of ${kept.id}: ${kept.id}'s values stay.`}
            </SensitiveDetails>
          </li>
          {result.filled.includes("otherAssociations") ? (
            <li>
              <SensitiveDetails>{`${removed.id}'s other associations are added to ${kept.id}'s. Past 10, the next edit of ${kept.id} has to remove some.`}</SensitiveDetails>
            </li>
          ) : null}
          <li>
            <SensitiveDetails>
              {result.noteAppended
                ? `${removed.id}'s HR note is added after ${kept.id}'s, under a line naming ${removed.id}. Past 2,000 characters together, the next edit of the note has to shorten it.`
                : `${removed.id} has no HR note.`}
            </SensitiveDetails>
          </li>
          <li>
            <SensitiveDetails>
              {result.link === "moved"
                ? `The account linked to ${removed.id} moves to ${kept.id}.${
                    givesRoles
                      ? ` ${kept.id}'s roles not given yet go to PoliNetwork Auth, acting as you; a role you can't give waits for approval.`
                      : ""
                  }`
                : result.link === "kept"
                  ? `${kept.id} stays linked to its account.${
                      givesRoles
                        ? ` The current roles moving from ${removed.id} go to PoliNetwork Auth, acting as you; a role you can't give waits for approval.`
                        : ""
                    }`
                  : "Neither record is linked to an account: the roles stay pending."}
            </SensitiveDetails>
          </li>
          {result.invitesClosed ? (
            <li>
              {`${pluralize(result.invitesClosed, "open invite")} close${result.invitesClosed === 1 ? "s" : ""}: the link${result.invitesClosed === 1 ? "" : "s"} stop${result.invitesClosed === 1 ? "s" : ""} working.`}
            </li>
          ) : null}
          <li>
            <SensitiveDetails>{`${removed.id}'s history moves to ${kept.id}, with an entry saying what the merge did. Then ${removed.id} is gone: links to it stop working.`}</SensitiveDetails>
          </li>
        </ul>
      </div>
    )
  }

  const previewing = step.step === "preview" ? step : null

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={previewing ? "Merge records?" : "Merge with another record"}
      description={
        previewing
          ? "Check what moves. The removed record is gone once merged: this can't be undone."
          : sensitive`Pick the other record of ${personName(person)} and which one stays. Nothing changes until you confirm.`
      }
      noun="merge"
      dirty={otherId !== null}
      tone={previewing ? "danger" : undefined}
      icon={Combine}
      submitLabel={previewing ? "Merge records" : "Preview merge"}
      canSubmit={!!previewing || (!!other && !refusal)}
      onSubmit={submit}
      submitOnEnter={false}
      footerStart={
        previewing ? (
          <Button type="button" variant="ghost" disabled={merging} onClick={() => setStep({ step: "pick" })}>
            Back
          </Button>
        ) : undefined
      }
    >
      {previewing ? preview(previewing.result, previewing.keep, previewing.remove) : pick()}
    </FormDialog>
  )
}
