import { Link } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ShieldCheck } from "lucide-react"
import { useCallback, useState } from "react"

import { EmptyState, FormDialog, InlineAlert, Sensitive, SensitiveDetails, Spinner } from "@/components/primitives"
import { Button } from "@/components/ui/button"

import { adoptRoles, approveRoles, checkPendingRoles } from "./people-approvals.functions"
import { actorName, assignmentLabel, formatDay } from "./people-format"
import { useLoaded, useRefreshAfter } from "./people-hooks"
import { Row, RowIcon, Rows } from "./people-ui"
import { BULK_MAX } from "./people.validation"
import { type AssignmentIssue, type BulkRow, type PersonRow } from "./types"

export function RoleReviewRows({ issues, people }: { issues: AssignmentIssue[]; people: PersonRow[] }) {
  return (
    <Rows>
      {issues.map(({ person, assignment, problem }) => (
        <Row
          key={assignment.id}
          lead={<RowIcon icon={ShieldCheck} />}
          title={
            <Link to="/dashboard/people/$personId" params={{ personId: person.id }}>
              <Sensitive>{person.name}</Sensitive>
            </Link>
          }
          meta={
            <>
              {assignmentLabel(assignment)} · since {formatDay(assignment.since)} · assigned by{" "}
              <Sensitive>{actorName(assignment.assignedBy, people)}</Sensitive>
            </>
          }
          detail={<SensitiveDetails>{problem}</SensitiveDetails>}
        />
      ))}
    </Rows>
  )
}

export function RoleReviewDialog({
  open,
  onOpenChange,
  approvals,
  people,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  approvals: AssignmentIssue[] | null
  people: PersonRow[]
}) {
  const check = useServerFn(checkPendingRoles)
  const approve = useServerFn(approveRoles)
  const adopt = useServerFn(adoptRoles)
  const refresh = useRefreshAfter()
  const load = useCallback(() => check(), [check])
  const pending = useLoaded(open && approvals === null ? load : null)
  const issues = approvals ?? pending.data
  const [offset, setOffset] = useState(0)
  const batch = issues?.slice(offset, offset + BULK_MAX) ?? []
  const action = approvals === null ? "Assign as me" : "Approve as me"
  const [preview, setPreview] = useState<{ batch: AssignmentIssue[]; rows: BulkRow[] } | null>(null)
  const [result, setResult] = useState<BulkRow[] | null>(null)
  const eligible = preview?.rows.filter((row) => row.status === "done") ?? []
  const rows = result ?? preview?.rows

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={approvals === null ? "Check pending roles" : "Approve roles"}
      description={
        approvals === null
          ? "Review roles their assigner could no longer give today."
          : "Review the roles you can give using your own permissions."
      }
      noun="role review"
      dirty={false}
      size="lg"
      submitLabel={result ? undefined : preview ? action : batch.length ? "Preview changes" : undefined}
      canSubmit={!preview || eligible.length > 0}
      onSubmit={async () => {
        const run = approvals === null ? adopt : approve
        if (!preview) {
          const rows = await run({
            data: { assignmentIds: batch.map(({ assignment }) => assignment.id), dryRun: true },
          })
          setPreview({ batch, rows })
          return
        }
        const updated = await run({ data: { assignmentIds: eligible.map((row) => row.assignmentId) } })
        const byId = new Map(updated.map((row) => [row.assignmentId, row]))
        const reviewed = preview.rows.map((row): BulkRow => {
          if (row.status !== "done") return row
          const applied = byId.get(row.assignmentId)
          return applied
            ? { ...applied, index: row.index }
            : { ...row, status: "failed", message: "No result was returned for this role." }
        })
        setResult(reviewed)
        const done = reviewed.filter((row) => row.status === "done").length
        const complete = done === reviewed.length
        await refresh(`${done} of ${reviewed.length} roles updated.`, complete ? "success" : "warning")
        if (complete) onOpenChange(false)
      }}
    >
      {pending.failed ? (
        <InlineAlert>Could not check pending roles. Close this dialog and try again.</InlineAlert>
      ) : rows ? (
        <>
          <p className="text-sm">
            {result ? (
              "Result"
            ) : (
              <SensitiveDetails>{`${eligible.length} of ${rows.length} roles can be updated.`}</SensitiveDetails>
            )}
          </p>
          <ul className="divide-y divide-border">
            {rows.map((row) => {
              const issue = preview?.batch.find(({ assignment }) => assignment.id === row.assignmentId)
              return (
                <li key={row.assignmentId} className="py-2 text-sm">
                  {issue ? (
                    <>
                      <Sensitive>{issue.person.name}</Sensitive> · {assignmentLabel(issue.assignment)}
                    </>
                  ) : (
                    <Sensitive>{row.assignmentId}</Sensitive>
                  )}
                  <span className="block text-muted-foreground">
                    <SensitiveDetails>{row.message}</SensitiveDetails>
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      ) : issues === null ? (
        <div role="status" className="flex items-center gap-2 text-sm">
          <Spinner /> Checking roles…
        </div>
      ) : batch.length ? (
        <>
          {issues.length > BULK_MAX ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <Button type="button" variant="outline" disabled={!offset} onClick={() => setOffset(offset - BULK_MAX)}>
                Previous
              </Button>
              <span>
                {offset + 1}–{offset + batch.length} of <Sensitive>{issues.length}</Sensitive>
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={offset + BULK_MAX >= issues.length}
                onClick={() => setOffset(offset + BULK_MAX)}
              >
                Next
              </Button>
            </div>
          ) : null}
          <RoleReviewRows issues={batch} people={people} />
        </>
      ) : (
        <EmptyState
          icon={ShieldCheck}
          title="No issues with pending roles"
          text="The current assigners can still give these roles."
        />
      )}
    </FormDialog>
  )
}
