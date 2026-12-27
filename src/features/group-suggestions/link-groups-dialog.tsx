import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useId, useMemo, useState } from "react"

import { checkboxControl, FormDialog, InlineAlert } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Checkbox } from "@/components/ui/checkbox"
import { GroupPicker, type PickedGroup, pickedKey } from "@/features/groups/group-picker"
import { useLoaded } from "@/features/people/people-hooks"

import { getLinkableGroups, linkExam } from "./exam-links.functions"
import { getSuggestions } from "./group-suggestions.functions"
import { type CatalogueCourse, type CourseExam, groupKey } from "./types"

type LinkGroupsDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  exam: CourseExam
  course: CatalogueCourse
}

/** "Link groups": the groups that talk about an exam, for every course that has it or only for this one. */
export function LinkGroupsDialog({ open, onOpenChange, exam, course }: LinkGroupsDialogProps) {
  const router = useRouter()
  const link = useServerFn(linkExam)
  const loadGroups = useServerFn(getLinkableGroups)
  const loadSuggestions = useServerFn(getSuggestions)
  const ids = { search: useId(), only: useId() }
  const [selected, setSelected] = useState<PickedGroup[]>([])
  const [onlyCourse, setOnlyCourse] = useState(false)

  const groups = useLoaded(useMemo(() => (open ? () => loadGroups() : null), [open, loadGroups]))
  const suggested = useLoaded(
    useMemo(
      () =>
        open
          ? async () => {
              const suggestions = await loadSuggestions({ data: { kinds: ["exam"], courseCode: course.code } })
              return suggestions.filter((suggestion) => suggestion.exam?.examCode === exam.examCode)
            }
          : null,
      [open, loadSuggestions, course.code, exam.examCode]
    )
  )
  const linked = new Set(exam.groups.map(groupKey))
  const pickable = groups.data?.filter(({ type, id }) => !linked.has(groupKey({ platform: type, groupId: id }))) ?? null

  function toggle(group: PickedGroup) {
    const key = pickedKey(group)
    setSelected((current) =>
      current.some((picked) => pickedKey(picked) === key)
        ? current.filter((picked) => pickedKey(picked) !== key)
        : [...current, group]
    )
  }

  async function submit() {
    const { examCode } = exam
    const courseCode = onlyCourse ? course.code : null
    const results = await Promise.allSettled(
      selected.map(({ type, id }) => link({ data: { platform: type, groupId: id, examCode, courseCode } }))
    )
    const failed = selected.filter((_, index) => results[index]?.status === "rejected")
    await router.invalidate({ sync: true })
    if (failed.length > 0) {
      console.error(results)
      setSelected(failed)
      throw new Error(`Couldn't link ${failed.map(({ title }) => title).join(", ")}. Try again.`)
    }
    const [only] = selected
    appToast.success(
      selected.length === 1 && only
        ? `${only.title} linked to ${exam.nameIt}.`
        : `${selected.length} groups linked to ${exam.nameIt}.`
    )
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title="Link groups"
      description={`Choose the groups about ${exam.nameIt} (${exam.examCode}).`}
      noun="selection"
      dirty={selected.length > 0}
      canSubmit={selected.length > 0}
      submitLabel={selected.length > 1 ? `Link ${selected.length} groups` : "Link group"}
      submitOnEnter={false}
      onSubmit={submit}
    >
      {groups.failed ? (
        <InlineAlert>Couldn't load the groups. Close this dialog and try again.</InlineAlert>
      ) : (
        <GroupPicker
          searchId={ids.search}
          groups={pickable}
          selected={selected}
          onToggle={toggle}
          suggested={{ suggestions: suggested.data, failed: suggested.failed }}
        />
      )}
      <label htmlFor={ids.only} className="flex cursor-pointer items-start gap-3">
        <Checkbox id={ids.only} checked={onlyCourse} onCheckedChange={setOnlyCourse} className={checkboxControl} />
        <span className="flex flex-col gap-0.5">
          <span className="text-[13px] leading-5 font-medium text-(--pn-fg)">Only for {course.name}</span>
          <span className="text-xs text-(--pn-fg-muted)">
            For a group about this course's edition of an exam other courses have too.
          </span>
        </span>
      </label>
    </FormDialog>
  )
}
