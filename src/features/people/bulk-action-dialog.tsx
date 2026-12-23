import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { type LucideIcon, Mail, RefreshCw, ShieldPlus, UsersRound, X } from "lucide-react"
import { useMemo, useState } from "react"

import {
  DateField,
  dialogFooter,
  dialogFooterButton,
  FormDialog,
  FormField,
  fieldHintId,
  InlineAlert,
  RadioCard,
  RadioCardGroup,
  SelectField,
  SensitiveDetails,
  Spinner,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { pluralize } from "@/lib/format"

import { capoOptions, useCapos } from "./admin-dialogs"
import { InviteSendingNote, type ResultRow, ResultRows, useBatchAnswers, withAnswer } from "./bulk-results"
import { type BulkAction, countRows } from "./people-bulk"
import { personName, teamName, todayIso } from "./people-format"
import { errorMessage, useLoaded } from "./people-hooks"
import { revokePersonInvites, sendPersonInvites } from "./people-invites.functions"
import { addTeamMembers, getTeams } from "./people-teams.functions"
import { assignAdmins } from "./people-write.functions"
import { BULK_MAX } from "./people.validation"
import {
  type CapoSummary,
  type PersonBulkRow,
  type PersonRow,
  TEAM_IDS,
  type TeamId,
  type TeamRole,
  type TeamSummary,
} from "./types"

const NONE = "none"

/** What a bulk call answered: its rows, and for invites how long the outbox takes, for role changes Auth's batch. */
type Outcome = { rows: PersonBulkRow[]; queued: number; estimatedSeconds: number; batchId: string | null }

/** The options a dry run checked, which the real call then uses: editing them means checking again. */
type Options = { since: string; capoId: string | null; team: TeamId | null; role: TeamRole }

type Step =
  | { step: "options" }
  | { step: "preview"; outcome: Outcome; options: Options }
  | { step: "results"; outcome: Outcome; preview: PersonBulkRow[] }

type ActionCopy = {
  title: string
  icon: LucideIcon
  /** What the confirmed rows will do. */
  will: (n: number) => string
  submit: (n: number) => string
  failed: string
}

const COPY = {
  invite: {
    title: "Send invites",
    icon: Mail,
    will: (n: number) =>
      `${pluralize(n, "invite")} will be sent. Each person gets an email with a link that works once and expires in 14 days.`,
    submit: (n: number) => `Send ${pluralize(n, "invite")}`,
    failed: "Couldn't send the invites.",
  },
  resend: {
    title: "Resend invites",
    icon: RefreshCw,
    will: (n: number) =>
      `${pluralize(n, "invite")} will be sent again, each with a new link; the old links stop working.`,
    submit: (n: number) => `Resend ${pluralize(n, "invite")}`,
    failed: "Couldn't resend the invites.",
  },
  revoke: {
    title: "Revoke invites",
    icon: X,
    will: (n: number) => `${pluralize(n, "invite link")} will stop working. The records stay, as Not linked.`,
    submit: (n: number) => `Revoke ${pluralize(n, "invite")}`,
    failed: "Couldn't revoke the invites.",
  },
  admin: {
    title: "Make admin",
    icon: ShieldPlus,
    will: (n: number) =>
      `${pluralize(n, "person")} will be made admin. For linked records PoliNetwork Auth gives the role; the others wait until they're linked.`,
    submit: (n: number) => `Make ${pluralize(n, "admin")}`,
    failed: "Couldn't make them admins.",
  },
  team: {
    title: "Add to team",
    icon: UsersRound,
    will: (n: number) =>
      `${pluralize(n, "person")} will join the team. For linked records PoliNetwork Auth gives the role; the others wait until they're linked.`,
    submit: (n: number) => `Add ${pluralize(n, "person")}`,
    failed: "Couldn't add them to the team.",
  },
} satisfies Record<BulkAction, ActionCopy>

/** The rows' summary: "112 done. 1 skipped.", with the changes PoliNetwork Auth hasn't answered yet. */
function summary(rows: readonly Pick<ResultRow, "status">[], mode: "preview" | "result") {
  const waiting = rows.filter((row) => row.status === "waiting").length
  const { done, skipped, failed } = countRows(rows.filter((row) => row.status !== "waiting"))
  return [
    mode === "result" && done ? `${done} done.` : null,
    waiting ? `${waiting} waiting for PoliNetwork Auth.` : null,
    skipped ? `${skipped} skipped.` : null,
    failed ? `${failed} ${mode === "preview" ? "refused" : "failed"}.` : null,
  ]
    .filter(Boolean)
    .join(" ")
}

/**
 * A selection action on People's tables: options where it has some (Make admin, Add to team), then the backend's dry
 * run ("112 invites will be sent. 1 skipped: …"), then the real call for the rows the dry run passed, and its results
 * row by row. Invites say how long the outbox takes; role changes follow PoliNetwork Auth's answers while open.
 */
export function BulkActionDialog({
  open,
  onOpenChange,
  action,
  people,
  capos,
  teams,
  canAppoint,
  onDone,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  action: BulkAction
  /** The selected records this action applies to. */
  people: readonly PersonRow[]
  /** The page's Capo Admins, when it has them; otherwise loaded for Make admin. */
  capos?: readonly CapoSummary[]
  /** The page's teams, when it has them; otherwise loaded for Add to team. */
  teams?: readonly TeamSummary[]
  canAppoint: boolean
  /** After the real call: the page clears its selection. */
  onDone: () => void
}) {
  const copy = COPY[action]
  const router = useRouter()
  const send = useServerFn(sendPersonInvites)
  const revoke = useServerFn(revokePersonInvites)
  const assign = useServerFn(assignAdmins)
  const addMembers = useServerFn(addTeamMembers)
  const loadTeams = useServerFn(getTeams)
  const hasOptions = action === "admin" || action === "team"
  const [step, setStep] = useState<Step>({ step: "options" })
  const [since, setSince] = useState(todayIso())
  const [capo, setCapo] = useState(NONE)
  const [team, setTeam] = useState<TeamId | null>(null)
  const [role, setRole] = useState<TeamRole>("member")
  const [submitted, setSubmitted] = useState(false)
  const byId = new Map(people.map((person) => [person.id, person]))
  const ids = people.map((person) => person.id)
  const tooMany = ids.length > BULK_MAX

  const { capos: loadedCapos, failed: caposFailed } = useCapos(open && action === "admin", capos)
  const { data: loadedTeams, failed: teamsFailed } = useLoaded(
    useMemo(() => (open && action === "team" && !teams ? () => loadTeams() : null), [open, action, teams, loadTeams])
  )
  const teamList = teams ?? loadedTeams
  const teamEntry = teamList?.find((entry) => entry.id === team)
  /** A Team Lead can be appointed: one person, by someone who appoints, to a team whose Lead role is bound and free. */
  const leadPossible = (entry: TeamSummary | undefined) =>
    canAppoint && people.length === 1 && !!entry?.assignable.lead && !entry.lead
  const leadOpen = leadPossible(teamEntry)
  // A team without a bound member role takes only its Lead.
  const roleChoice: TeamRole = leadOpen ? (teamEntry?.assignable.member ? role : "lead") : "member"
  const options: Options = { since, capoId: capo === NONE ? null : capo, team, role: roleChoice }

  /** Runs the action on `personIds` with `options`; a dry run only checks. */
  async function run(personIds: string[], dryRun: boolean, { since, capoId, team, role }: Options): Promise<Outcome> {
    const none = { queued: 0, estimatedSeconds: 0, batchId: null }
    switch (action) {
      case "invite":
      case "resend": {
        const result = await send({ data: { personIds, dryRun } })
        return {
          rows: result.rows,
          queued: result.queuedEmails,
          estimatedSeconds: result.estimatedSeconds,
          batchId: null,
        }
      }
      case "revoke":
        return { rows: await revoke({ data: { personIds, dryRun } }), ...none }
      case "admin": {
        const result = await assign({ data: { personIds, since, capoId, dryRun } })
        return { ...none, ...result }
      }
      case "team": {
        if (!team) throw new Error("Choose a team.")
        const members = personIds.map((personId) => ({ personId, role, fields: {} }))
        const result = await addMembers({ data: { teamId: team, since, members, dryRun } })
        return { ...none, ...result }
      }
    }
  }

  // Actions without options check as soon as the dialog opens.
  const autoCheck = useLoaded(
    useMemo(
      () => (open && !hasOptions && !tooMany && ids.length ? () => run(ids, true, options) : null),
      // `run` reads only state the options step sets; without options it is stable for the dialog's life.
      // oxlint-disable-next-line react-hooks/exhaustive-deps
      [open, hasOptions, tooMany, ids.join(",")]
    )
  )
  const current: Step =
    step.step === "options" && autoCheck.data ? { step: "preview", outcome: autoCheck.data, options } : step
  const preview = current.step === "preview" ? current.outcome.rows : null
  const ready = preview?.filter((row) => row.status === "done") ?? []

  async function submit() {
    if (current.step === "options") {
      setSubmitted(true)
      if (!since || (action === "team" && !team)) return
      try {
        // The options as checked: edits made while the check runs need another check.
        const checked = options
        setStep({ step: "preview", outcome: await run(ids, true, checked), options: checked })
      } catch (caught) {
        console.error(caught)
        throw new Error(errorMessage(caught, "Couldn't check the selection. Try again."), { cause: caught })
      }
      return
    }
    if (current.step !== "preview") return
    let outcome: Outcome
    try {
      outcome = await run(
        ready.flatMap((row) => (row.personId ? [row.personId] : [])),
        false,
        current.options
      )
    } catch (caught) {
      console.error(caught)
      router.invalidate().catch((error) => console.error(error))
      throw new Error(errorMessage(caught, copy.failed), { cause: caught })
    }
    try {
      await router.invalidate({ sync: true })
    } catch (caught) {
      console.error(caught)
      appToast.warning("Done, but the page couldn't refresh.")
    }
    setStep({ step: "results", outcome, preview: current.outcome.rows })
    onDone()
  }

  // Only while the results are open: a closed dialog stays mounted until the next action.
  const answers = useBatchAnswers(
    open && current.step === "results" && current.outcome.batchId ? [current.outcome.batchId] : []
  )

  const resultRows = (rows: readonly PersonBulkRow[]): ResultRow[] =>
    rows.map((row) => {
      const person = row.personId ? byId.get(row.personId) : undefined
      const base: ResultRow = {
        key: `${row.personId ?? "row"}-${row.index}`,
        name: person ? personName(person) : (row.personId ?? `Row ${row.index + 1}`),
        personId: row.personId,
        status: row.status,
        message: row.message,
      }
      return row.personId ? withAnswer(base, answers.get(row.personId)) : base
    })

  const sinceError = submitted && !since ? "Choose the start date." : undefined
  const teamError = submitted && !team ? "Choose a team." : undefined

  function body() {
    if (tooMany)
      return (
        <InlineAlert tone="warning">
          <SensitiveDetails>{`${pluralize(ids.length, "person")} selected: act on at most ${BULK_MAX} at a time. Narrow the selection with a filter.`}</SensitiveDetails>
        </InlineAlert>
      )
    if (current.step === "results") {
      // The rows the dry run passed, as the real call answered them, with the ones it skipped or refused before.
      const answered = new Map(current.outcome.rows.map((row) => [row.personId, row]))
      const rows = current.preview.map((row) =>
        row.status === "done" && row.personId ? { ...(answered.get(row.personId) ?? row), index: row.index } : row
      )
      // With PoliNetwork Auth's answers so far, which the summary counts too.
      const shown = resultRows(rows)
      return (
        <>
          <p className="text-[14px]">
            <SensitiveDetails>{summary(shown, "result")}</SensitiveDetails>
          </p>
          {action === "invite" || action === "resend" ? (
            <InviteSendingNote queued={current.outcome.queued} estimatedSeconds={current.outcome.estimatedSeconds} />
          ) : null}
          <ResultRows rows={shown} mode="result" />
        </>
      )
    }
    if (current.step === "preview") {
      const rows = current.outcome.rows
      return (
        <>
          <p className="text-[14px]">
            <SensitiveDetails>
              {`${ready.length ? copy.will(ready.length) : "Nothing to do for this selection."} ${summary(rows, "preview")}`}
            </SensitiveDetails>
          </p>
          <ResultRows rows={resultRows(rows)} mode="preview" />
        </>
      )
    }
    if (!hasOptions)
      return autoCheck.failed ? (
        <InlineAlert>Couldn't check the selection. Close this dialog and try again.</InlineAlert>
      ) : (
        <div role="status" className="flex items-center gap-2 text-sm">
          <Spinner /> Checking <SensitiveDetails>{pluralize(ids.length, "person")}</SensitiveDetails>…
        </div>
      )
    return (
      <>
        <p className="text-[14px]">
          <SensitiveDetails>{`${pluralize(ids.length, "person")} selected.`}</SensitiveDetails>
        </p>
        {action === "team" ? (
          <FormField
            label="Team"
            htmlFor="bulk-team"
            error={teamsFailed ? "Couldn't load the teams. Close and try again." : teamError}
          >
            {teamList === null && !teamsFailed ? (
              <Spinner className="size-4" />
            ) : (
              <SelectField<TeamId>
                id="bulk-team"
                value={team}
                options={TEAM_IDS.filter((id) => {
                  const entry = teamList?.find((candidate) => candidate.id === id)
                  return entry ? entry.assignable.member || leadPossible(entry) : true
                }).map((value) => ({ value, label: teamName(value) }))}
                onChange={setTeam}
                placeholder="Choose a team"
                invalid={!!teamError}
              />
            )}
          </FormField>
        ) : null}
        {action === "team" && leadOpen && !teamEntry?.assignable.member ? (
          <p className="text-[14px] text-(--pn-fg-muted)">
            As Team Lead: PoliNetwork Auth has no member role for this team.
          </p>
        ) : null}
        {action === "team" && leadOpen && teamEntry?.assignable.member ? (
          <RadioCardGroup
            label="Role"
            value={roleChoice}
            onValueChange={setRole}
            className="grid grid-cols-1 gap-2 shell:grid-cols-2"
          >
            <RadioCard value="member" label="Member" />
            <RadioCard value="lead" label="Team Lead" description="Manages the team's members from Teams." />
          </RadioCardGroup>
        ) : null}
        <FormField label="Since" htmlFor="bulk-since" error={sinceError}>
          <DateField
            id="bulk-since"
            value={since}
            onChange={setSince}
            invalid={!!sinceError}
            describedBy={sinceError ? fieldHintId("bulk-since") : undefined}
          />
        </FormField>
        {action === "admin" ? (
          <FormField
            label="Capo Admin of reference"
            htmlFor="bulk-capo"
            optional
            hint="The same for everyone selected; change it per admin later."
            error={caposFailed ? "Couldn't load the Capo Admins. Close and try again." : undefined}
          >
            {loadedCapos === null && !caposFailed ? (
              <Spinner className="size-4" />
            ) : (
              <SelectField
                id="bulk-capo"
                value={capo}
                options={[{ value: NONE, label: "No Capo Admin" }, ...capoOptions(loadedCapos ?? [])]}
                onChange={setCapo}
              />
            )}
          </FormField>
        ) : null}
      </>
    )
  }

  const submitLabel =
    tooMany || current.step === "results"
      ? undefined
      : current.step === "options"
        ? hasOptions
          ? "Check selection"
          : undefined
        : ready.length
          ? copy.submit(ready.length)
          : undefined

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={copy.title}
      description={
        current.step === "results" ? "What happened, person by person." : "Nothing changes until you confirm."
      }
      noun="selection"
      dirty={false}
      tone={action === "revoke" && current.step !== "results" ? "danger" : undefined}
      icon={copy.icon}
      submitLabel={submitLabel}
      onSubmit={submit}
      footerStart={
        hasOptions && current.step === "preview" ? (
          <Button type="button" variant="ghost" onClick={() => setStep({ step: "options" })}>
            Back
          </Button>
        ) : undefined
      }
      footer={
        current.step === "results" ? (
          <div className={dialogFooter}>
            <Button type="button" onClick={() => onOpenChange(false)} className={dialogFooterButton}>
              Done
            </Button>
          </div>
        ) : undefined
      }
    >
      {body()}
    </FormDialog>
  )
}
