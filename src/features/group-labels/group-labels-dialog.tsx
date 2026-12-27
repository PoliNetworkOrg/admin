import { useServerFn } from "@tanstack/react-start"
import { useMemo, useState } from "react"

import { FormDialog, InlineAlert, LabelTreeSelector } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { tagGroup, untagGroup } from "@/features/group-labels/group-labels.functions"
import type { GroupLabel } from "@/features/group-labels/types"
import { getGroupExams, linkExam, unlinkExam } from "@/features/group-suggestions/exam-links.functions"
import { type AddedExam, GroupExamsField } from "@/features/group-suggestions/group-exams-field"
import { useLoaded } from "@/features/people/people-hooks"
import type { GroupWithLabels } from "@/lib/api/types"

import { formatLabelBreadcrumb } from "./label-tree"

type GroupLabelsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Telegram and WhatsApp ids are independent sequences, so the platform is part of the identity. */
  group: { type: GroupWithLabels["type"]; id: number; title: string }
  allLabels: GroupLabel[]
  /** The group's saved label paths. */
  currentLabels: string[]
  /** Reloads the route data; runs after a save, including a partial one. */
  onSaved: () => Promise<void>
}

/** "Edit labels": picks the group's labels and the exams it is about; Save is enabled only once one of them changes. */
export function GroupLabelsDialog({
  open,
  onOpenChange,
  group,
  allLabels,
  currentLabels,
  onSaved,
}: GroupLabelsDialogProps) {
  const tagGroupFn = useServerFn(tagGroup)
  const untagGroupFn = useServerFn(untagGroup)
  const linkExamFn = useServerFn(linkExam)
  const unlinkExamFn = useServerFn(unlinkExam)
  const loadExams = useServerFn(getGroupExams)
  const [selected, setSelected] = useState(currentLabels)
  const [addedExams, setAddedExams] = useState<AddedExam[]>([])
  const [removedExams, setRemovedExams] = useState<ReadonlySet<string>>(new Set())
  // Bumped after a partial save, to read again which links went through.
  const [examsRead, setExamsRead] = useState(0)
  const [partialError, setPartialError] = useState<string | null>(null)
  const [openedFor, setOpenedFor] = useState<string | null>(null)

  // Start from the group's saved labels every time the dialog opens, not on every refresh while it is open.
  const session = open ? `${group.type}:${group.id}` : null
  if (session !== openedFor) {
    setOpenedFor(session)
    if (session !== null) {
      setSelected(currentLabels)
      setAddedExams([])
      setRemovedExams(new Set())
      setPartialError(null)
    }
  }

  const { type, id } = group
  const exams = useLoaded(
    useMemo(
      () => (open ? () => loadExams({ data: { platform: type, groupId: id } }) : null),
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- `examsRead` asks for a new read.
      [open, loadExams, type, id, examsRead]
    )
  )

  const added = selected.filter((label) => !currentLabels.includes(label))
  const removed = currentLabels.filter((label) => !selected.includes(label))
  const dirty = added.length > 0 || removed.length > 0 || addedExams.length > 0 || removedExams.size > 0

  function toggleMany(labels: GroupLabel[], select: boolean) {
    const paths = labels.map((label) => label.label)
    setSelected((previous) =>
      select
        ? [...previous, ...paths.filter((path) => !previous.includes(path))]
        : previous.filter((path) => !paths.includes(path))
    )
  }

  async function save() {
    setPartialError(null)
    const ref = { groupId: group.id, type: group.type }
    const link = { platform: type, groupId: id }
    const nameOf = (examCode: string) => exams.data?.find((exam) => exam.examCode === examCode)?.nameIt ?? examCode
    const changes = [
      ...added.map((label) => ({
        name: `adding ${formatLabelBreadcrumb(label)}`,
        examCode: null,
        run: () => tagGroupFn({ data: { ...ref, label } }),
      })),
      ...removed.map((label) => ({
        name: `removing ${formatLabelBreadcrumb(label)}`,
        examCode: null,
        run: () => untagGroupFn({ data: { ...ref, label } }),
      })),
      ...addedExams.map(({ examCode, nameIt }) => ({
        name: `linking ${nameIt}`,
        examCode,
        run: () => linkExamFn({ data: { ...link, examCode, courseCode: null } }),
      })),
      ...[...removedExams].map((examCode) => ({
        name: `unlinking ${nameOf(examCode)}`,
        examCode,
        run: () => unlinkExamFn({ data: { ...link, examCode } }),
      })),
    ]
    const results = await Promise.allSettled(changes.map((change) => change.run()))
    const failed = changes.filter((_, index) => results[index]?.status === "rejected")
    if (failed.length > 0) {
      console.error(results)
      // Some changes may have applied: reload so the table, and this dialog, show what is saved.
      await onSaved()
      const left = new Set(failed.map(({ examCode }) => examCode))
      setAddedExams(addedExams.filter(({ examCode }) => left.has(examCode)))
      setRemovedExams(new Set([...removedExams].filter((examCode) => left.has(examCode))))
      setExamsRead((current) => current + 1)
      setPartialError(
        `Couldn't save ${failed.length} of ${results.length} changes: ${failed.map(({ name }) => name).join(", ")}. Check the group and try again.`
      )
      return
    }
    await onSaved()
    appToast.success(`Labels updated for ${group.title}.`)
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Edit labels"
      description={`Choose the labels and exams of ${group.title}.`}
      noun="group"
      dirty={dirty}
      canSubmit={dirty}
      submitLabel="Save changes"
      submitOnEnter={false}
      onSubmit={save}
      notice={partialError && <InlineAlert tone="warning">{partialError}</InlineAlert>}
    >
      <LabelTreeSelector allLabels={allLabels} selected={selected} onToggleMany={toggleMany} />
      <GroupExamsField
        saved={exams.data}
        failed={exams.failed}
        removed={removedExams}
        added={addedExams}
        onRemovedChange={setRemovedExams}
        onAddedChange={setAddedExams}
      />
    </FormDialog>
  )
}
