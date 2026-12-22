import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useRef, useState } from "react"

import {
  checkboxControl,
  dialogFooter,
  dialogFooterButton,
  FilePickerButton,
  FormDialog,
  FormField,
  fieldControl,
  fieldHintId,
  InlineAlert,
  SelectField,
  Sensitive,
  SensitiveDetails,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Textarea } from "@/components/ui/textarea"
import { pluralize } from "@/lib/format"

import { InviteSendingNote, type ResultRow, ResultRows } from "./bulk-results"
import {
  type ColumnMapping,
  countRows,
  guessColumns,
  IMPORT_FIELD_LABEL,
  IMPORT_FIELDS,
  IMPORT_MAX,
  type ImportField,
  type ImportRow,
  importRows,
  mappingProblem,
  parseTable,
} from "./people-bulk"
import { todayIso } from "./people-format"
import { errorMessage } from "./people-hooks"
import { sendPersonInvites } from "./people-invites.functions"
import { assignAdmins, createPeople } from "./people-write.functions"
import type { PersonBulkRow, SentInvites } from "./people.contract"
import { getCourses } from "./people.functions"

const SKIP = "skip"

/**
 * A CSV's text: UTF-8, or Windows-1252 for the plain "CSV" Excel saves on Windows, which would otherwise turn
 * "Niccolò" into "Niccol�".
 */
async function readText(file: File) {
  const bytes = await file.arrayBuffer()
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch (error) {
    console.error(error)
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

/**
 * The backend names an earlier duplicate by its place among the rows sent ("the same person as row 2"): say the line
 * it was pasted on instead, which is what HR sees.
 */
function withLines(answers: PersonBulkRow[], sent: readonly { line: number }[]) {
  return answers.map((answer) => ({
    ...answer,
    message: answer.message.replace(/\bas row (\d+)\b/, (text, row: string) => {
      const line = sent[Number(row) - 1]?.line
      return line === undefined ? text : `as line ${line}`
    }),
  }))
}
type ColumnChoice = ImportField | typeof SKIP

/** A pasted row the backend's dry run checked: its place among the rows sent, and the answer. */
type Checked = { row: Extract<ImportRow, { ok: true }>; answer: PersonBulkRow }

type Results = {
  /** Every pasted row, as it ended. */
  rows: ResultRow[]
  created: number
  invites: SentInvites | null
  /** A step after creating that failed as a whole: the records exist, so it isn't offered again. */
  problems: string[]
}

type Step =
  | { step: "rows" }
  | { step: "columns" }
  | { step: "preview"; invalid: Extract<ImportRow, { ok: false }>[]; checked: Checked[] }
  | { step: "results"; results: Results }

/**
 * Add people (People › Overview): paste rows from a spreadsheet or upload a CSV, say what each column holds, then
 * the backend's `createMany` dry run shows what will be added, with likely duplicates highlighted (Add anyway) and
 * each row's problem. Optionally the new records are made admins and invited in the same step.
 */
export function AddPeopleDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter()
  const create = useServerFn(createPeople)
  const assign = useServerFn(assignAdmins)
  const invite = useServerFn(sendPersonInvites)
  const loadCourses = useServerFn(getCourses)
  const [step, setStep] = useState<Step>({ step: "rows" })
  const [text, setText] = useState("")
  const unlessPrivate = useUnlessPrivate()
  const [table, setTable] = useState<string[][]>([])
  const [header, setHeader] = useState(false)
  const [mapping, setMapping] = useState<ColumnMapping>([])
  const [rowsError, setRowsError] = useState<string | null>(null)
  const [columnsSubmitted, setColumnsSubmitted] = useState(false)
  const [allowed, setAllowed] = useState<ReadonlySet<number>>(new Set())
  const [makeAdmins, setMakeAdmins] = useState(false)
  const [sendInvites, setSendInvites] = useState(false)

  /** Bumped by every edit of the columns, so a check that was running meanwhile is thrown away. */
  const revision = useRef(0)
  function editColumns(change: () => void) {
    revision.current++
    change()
  }

  const problem = mappingProblem(mapping)
  const dataRows = table.slice(header ? 1 : 0)

  function readRows(source: string) {
    const parsed = parseTable(source)
    const guess = guessColumns(parsed)
    const count = parsed.length - (guess.header ? 1 : 0)
    if (count < 1) return setRowsError("Paste at least one person, one per line.")
    // The first row may still turn out to name the columns: the limit is checked again once that is settled.
    if (parsed.length - 1 > IMPORT_MAX)
      return setRowsError(`Add at most ${IMPORT_MAX} people at a time: split the rows.`)
    revision.current++
    setRowsError(null)
    setTable(parsed)
    setHeader(guess.header)
    setMapping(guess.mapping)
    setColumnsSubmitted(false)
    setStep({ step: "columns" })
  }

  /** Checks every row: the dashboard's own checks first, then the backend's dry run on the rows that pass them. */
  async function check() {
    setColumnsSubmitted(true)
    if (problem) return
    if (dataRows.length > IMPORT_MAX) throw new Error(`Add at most ${IMPORT_MAX} people at a time: split the rows.`)
    const started = revision.current
    const courses = mapping.includes("course") ? await loadCourses() : []
    const rows = importRows(table, header, mapping, courses)
    const valid = rows.filter((row) => row.ok)
    const invalid = rows.filter((row) => !row.ok)
    const answers = valid.length
      ? withLines(await create({ data: { people: valid.map((row) => row.person), dryRun: true } }), valid)
      : []
    if (revision.current !== started) throw new Error("The columns changed while checking: check the rows again.")
    setAllowed(new Set())
    setStep({
      step: "preview",
      invalid,
      checked: valid.flatMap((row, index) => {
        const answer = answers.find((candidate) => candidate.index === index)
        return answer ? [{ row, answer }] : []
      }),
    })
  }

  /** The rows that will be created: those the dry run passed, and the likely duplicates marked Add anyway. */
  function toCreate(checked: readonly Checked[]) {
    return checked.filter(
      ({ row, answer }) => answer.status === "done" || (answer.reason === "possible_duplicate" && allowed.has(row.line))
    )
  }

  async function add(preview: Extract<Step, { step: "preview" }>) {
    const sending = toCreate(preview.checked)
    const input = {
      people: sending.map(({ row }) => row.person),
      allowDuplicates: sending.flatMap(({ answer }, index) => (answer.status === "skipped" ? [index] : [])),
    }
    // Add anyway can make a later row look like the one now added: check again before adding, and show what changed.
    if (input.allowDuplicates.length) {
      let recheck: PersonBulkRow[]
      try {
        recheck = withLines(
          await create({ data: { ...input, dryRun: true } }),
          sending.map(({ row }) => row)
        )
      } catch (caught) {
        console.error(caught)
        throw new Error(errorMessage(caught, "Couldn't check the rows again. Try again."), { cause: caught })
      }
      const changed = new Map(
        recheck.flatMap((answer) => {
          const entry = sending[answer.index]
          return entry && answer.status !== "done" ? [[entry.row.line, answer]] : []
        })
      )
      if (changed.size) {
        setStep({
          ...preview,
          checked: preview.checked.map((entry) => {
            const answer = changed.get(entry.row.line)
            return answer ? { ...entry, answer: { ...answer, index: entry.answer.index } } : entry
          }),
        })
        throw new Error(
          `${pluralize(changed.size, "row")} changed when checked again, as each one now says: check the list again.`
        )
      }
    }
    let answers: PersonBulkRow[]
    try {
      answers = withLines(
        await create({ data: input }),
        sending.map(({ row }) => row)
      )
    } catch (caught) {
      console.error(caught)
      router.invalidate().catch((error) => console.error(error))
      // The call may have added some rows before failing: check the list again, so a second try can't add them twice
      // (they now show as already in People, and Add anyway starts over).
      let rechecked = true
      try {
        await check()
      } catch (error) {
        console.error(error)
        rechecked = false
        setStep({ step: "columns" })
      }
      const message = errorMessage(caught, "Couldn't add the people.")
      throw new Error(
        rechecked
          ? `${message} Some may have been added: the list was checked again.`
          : `${message} Some may have been added: check the rows again before trying again.`,
        { cause: caught }
      )
    }
    const createdIds = answers.flatMap((answer) =>
      answer.status === "done" && answer.personId ? [answer.personId] : []
    )
    const problems: string[] = []
    const after = new Map<string, string[]>()
    const note = (personId: string | null, line: string) => {
      if (personId) after.set(personId, [...(after.get(personId) ?? []), line])
    }
    if (makeAdmins && createdIds.length) {
      try {
        const result = await assign({ data: { personIds: createdIds, since: todayIso(), capoId: null } })
        for (const row of result.rows) note(row.personId, `Admin: ${row.message}`)
      } catch (caught) {
        console.error(caught)
        problems.push(
          `The records were added, but making them admins failed: ${errorMessage(caught, "try again from Admins.")}`
        )
      }
    }
    let invites: SentInvites | null = null
    const withEmail = createdIds.filter((id) => {
      const index = answers.find((answer) => answer.personId === id)?.index
      return index !== undefined && !!sending[index]?.row.person.contactEmail
    })
    if (sendInvites && withEmail.length) {
      try {
        invites = await invite({ data: { personIds: withEmail } })
        for (const row of invites.rows) note(row.personId, `Invite: ${row.message}`)
      } catch (caught) {
        console.error(caught)
        problems.push(
          `The records were added, but sending their invites failed: ${errorMessage(caught, "send them from Overview.")}`
        )
      }
    }
    try {
      await router.invalidate({ sync: true })
    } catch (caught) {
      console.error(caught)
      appToast.warning("People added, but the page couldn't refresh.")
    }

    const sentLines = new Set(sending.map(({ row }) => row.line))
    const rows: ResultRow[] = [
      ...preview.invalid.map((row) => invalidRow(row)),
      ...preview.checked
        .filter(({ row }) => !sentLines.has(row.line))
        .map(({ row, answer }) => checkedRow(row, answer)),
      ...sending.map(({ row }, index): ResultRow => {
        const answer = answers.find((candidate) => candidate.index === index)
        if (!answer)
          return {
            key: `line-${row.line}`,
            name: row.name,
            personId: null,
            status: "failed",
            message: "No answer for this row.",
          }
        const lines = answer.personId ? (after.get(answer.personId) ?? []) : []
        return {
          ...checkedRow(row, answer),
          detail: lines.length ? (
            <span className="flex flex-col text-[13px] text-(--pn-fg-muted)">
              {lines.map((line) => (
                <span key={line}>{line}</span>
              ))}
            </span>
          ) : undefined,
        }
      }),
    ]
    setStep({ step: "results", results: { rows, created: createdIds.length, invites, problems } })
  }

  function invalidRow(row: Extract<ImportRow, { ok: false }>): ResultRow {
    return {
      key: `line-${row.line}`,
      name: row.name,
      personId: null,
      status: "failed",
      message: `Line ${row.line}: ${row.problem}`,
    }
  }

  function checkedRow(row: Extract<ImportRow, { ok: true }>, answer: PersonBulkRow): ResultRow {
    return {
      key: `line-${row.line}`,
      name: row.name,
      personId: answer.personId,
      status: answer.status,
      message: answer.message,
    }
  }

  function previewRows(preview: Extract<Step, { step: "preview" }>): ResultRow[] {
    return [
      ...preview.invalid.map(invalidRow),
      ...preview.checked.map(({ row, answer }): ResultRow => {
        const duplicate = answer.reason === "possible_duplicate"
        const base = checkedRow(row, answer)
        if (!duplicate) return base
        const anyway = allowed.has(row.line)
        return {
          ...base,
          status: anyway ? "done" : "skipped",
          highlight: true,
          end: (
            <label className="flex min-h-9 cursor-pointer items-center gap-2 text-[13px] font-medium">
              <Checkbox
                aria-label={unlessPrivate(`Add ${row.name} anyway`, "Add this person anyway")}
                checked={anyway}
                onCheckedChange={(checked) =>
                  setAllowed((current) => {
                    const next = new Set(current)
                    if (checked === true) next.add(row.line)
                    else next.delete(row.line)
                    return next
                  })
                }
                className={checkboxControl}
              />
              Add anyway
            </label>
          ),
        }
      }),
    ]
  }

  function body() {
    switch (step.step) {
      case "rows":
        return (
          <>
            <FormField
              label="People"
              htmlFor="add-people-rows"
              hint="One person per line, copied from a spreadsheet, or a CSV file. First and last name are needed; contact email, phone, course and campus are optional."
              error={rowsError ?? undefined}
            >
              <Textarea
                id="add-people-rows"
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={8}
                spellCheck={false}
                placeholder={"Nome\tCognome\tEmail\nGiulia\tRossi\tgiulia.rossi@example.org"}
                aria-invalid={rowsError ? true : undefined}
                aria-describedby={fieldHintId("add-people-rows")}
                className={`${fieldControl} font-mono text-[13px]`}
              />
            </FormField>
            <div>
              <FilePickerButton
                label="Upload CSV"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
                onFiles={([file]) => {
                  if (!file) return
                  readText(file).then(
                    (content) => {
                      setText(content)
                      readRows(content)
                    },
                    (error) => {
                      console.error(error)
                      setRowsError("Couldn't read that file. Save it as CSV and try again.")
                    }
                  )
                }}
              />
            </div>
          </>
        )
      case "columns":
        return (
          <>
            <p className="text-[14px]">
              <SensitiveDetails>{`${pluralize(dataRows.length, "row")}. Say what each column holds; columns you don't need stay out.`}</SensitiveDetails>
            </p>
            <label className="flex items-start gap-2.5 text-[14px]">
              <Checkbox
                checked={header}
                onCheckedChange={(checked) => editColumns(() => setHeader(checked === true))}
                className={checkboxControl}
              />
              <span className="font-medium">The first row names the columns</span>
            </label>
            <ul className="flex flex-col gap-3">
              {mapping.map((field, column) => {
                const samples = dataRows
                  .slice(0, 3)
                  .map((row) => row[column] ?? "")
                  .filter(Boolean)
                const id = `add-people-column-${column}`
                return (
                  // oxlint-disable-next-line react/no-array-index-key -- columns are positions
                  <li key={column} className="grid grid-cols-1 gap-1.5 shell:grid-cols-[1fr_220px] shell:items-center">
                    <label htmlFor={id} className="flex min-w-0 flex-col">
                      <span className="text-[14px] font-medium">
                        {header && table[0]?.[column] ? table[0][column] : `Column ${column + 1}`}
                      </span>
                      <span className="truncate text-xs text-(--pn-fg-muted)">
                        {samples.length ? (
                          <>
                            e.g. <Sensitive>{samples.join(", ")}</Sensitive>
                          </>
                        ) : (
                          "Empty"
                        )}
                      </span>
                    </label>
                    <SelectField<ColumnChoice>
                      id={id}
                      value={field ?? SKIP}
                      options={[
                        { value: SKIP, label: "Don't import" },
                        ...IMPORT_FIELDS.map((value) => ({ value, label: IMPORT_FIELD_LABEL[value] })),
                      ]}
                      onChange={(choice) =>
                        editColumns(() =>
                          setMapping((current) =>
                            current.map((other, index) =>
                              index === column ? (choice === SKIP ? null : choice) : other
                            )
                          )
                        )
                      }
                    />
                  </li>
                )
              })}
            </ul>
            {columnsSubmitted && problem ? <InlineAlert>{problem}</InlineAlert> : null}
          </>
        )
      case "preview": {
        const rows = previewRows(step)
        const ready = toCreate(step.checked)
        const duplicates = step.checked.filter(({ answer }) => answer.reason === "possible_duplicate").length
        const refused = step.invalid.length + step.checked.filter(({ answer }) => answer.status === "failed").length
        const withEmail = ready.filter(({ row }) => row.person.contactEmail).length
        return (
          <>
            <p className="text-[14px]">
              <SensitiveDetails>
                {[
                  ready.length ? `${pluralize(ready.length, "person")} will be added.` : "Nobody will be added.",
                  duplicates
                    ? `${pluralize(duplicates, "row")} look${duplicates === 1 ? "s" : ""} like someone already in People or another row: tick Add anyway only for someone else.`
                    : null,
                  refused ? `${pluralize(refused, "row")} can't be added, as each one says.` : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </SensitiveDetails>
            </p>
            {ready.length ? (
              <fieldset className="flex flex-col gap-3">
                <legend className="mb-2 text-[14px] font-medium">
                  Then <span className="font-normal text-(--pn-fg-muted)">(optional)</span>
                </legend>
                <label className="flex items-start gap-2.5 text-[14px]">
                  <Checkbox
                    checked={makeAdmins}
                    onCheckedChange={(checked) => setMakeAdmins(checked === true)}
                    className={checkboxControl}
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">Make them admins</span>
                    <span className="text-xs text-(--pn-fg-muted)">
                      From today, without a Capo Admin of reference. Pending until each record is linked.
                    </span>
                  </span>
                </label>
                <label className="flex items-start gap-2.5 text-[14px]">
                  <Checkbox
                    checked={sendInvites}
                    disabled={!withEmail}
                    onCheckedChange={(checked) => setSendInvites(checked === true)}
                    className={checkboxControl}
                  />
                  <span className="flex flex-col gap-0.5">
                    <span className="font-medium">Send their invites</span>
                    <span className="text-xs text-(--pn-fg-muted)">
                      {withEmail ? (
                        <SensitiveDetails>{`An email to each of the ${pluralize(withEmail, "person")} with a contact email, with a link to link their account. The outbox sends about 20 a minute; the results say how long it takes.`}</SensitiveDetails>
                      ) : (
                        "Nobody here has a contact email."
                      )}
                    </span>
                  </span>
                </label>
              </fieldset>
            ) : null}
            <ResultRows rows={rows} mode="preview" />
          </>
        )
      }
      case "results": {
        const { results } = step
        const counts = countRows(
          results.rows.map((row) => ({ status: row.status === "waiting" ? "done" : row.status }))
        )
        return (
          <>
            <p className="text-[14px]">
              <SensitiveDetails>
                {[
                  `${pluralize(results.created, "person")} added.`,
                  counts.skipped ? `${counts.skipped} skipped.` : null,
                  counts.failed ? `${counts.failed} not added.` : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </SensitiveDetails>
            </p>
            {results.problems.map((text) => (
              <InlineAlert key={text} tone="warning">
                <SensitiveDetails>{text}</SensitiveDetails>
              </InlineAlert>
            ))}
            {results.invites ? (
              <InviteSendingNote
                queued={results.invites.queuedEmails}
                estimatedSeconds={results.invites.estimatedSeconds}
              />
            ) : null}
            <ResultRows rows={results.rows} mode="result" />
          </>
        )
      }
    }
  }

  const ready = step.step === "preview" ? toCreate(step.checked).length : 0
  const submitLabel = {
    rows: "Next",
    columns: "Check rows",
    preview: ready ? `Add ${pluralize(ready, "person")}` : undefined,
    results: undefined,
  }[step.step]

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Add people"
      description={
        step.step === "results"
          ? "What happened, row by row."
          : "Paste rows or upload a CSV; nothing is added until you confirm."
      }
      noun="list of people"
      dirty={step.step === "rows" ? text.trim() !== "" : step.step !== "results"}
      submitLabel={submitLabel}
      submitOnEnter={step.step !== "rows"}
      onSubmit={async () => {
        if (step.step === "rows") return readRows(text)
        if (step.step === "columns") {
          try {
            await check()
          } catch (caught) {
            console.error(caught)
            throw new Error(errorMessage(caught, "Couldn't check the rows. Try again."), { cause: caught })
          }
          return
        }
        if (step.step === "preview") await add(step)
      }}
      footerStart={
        step.step === "columns" || step.step === "preview" ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => setStep(step.step === "columns" ? { step: "rows" } : { step: "columns" })}
          >
            Back
          </Button>
        ) : undefined
      }
      footer={
        step.step === "results" ? (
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
