import { useServerFn } from "@tanstack/react-start"
import { Undo2, X } from "lucide-react"
import { useId, useMemo, useState } from "react"

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  FormField,
  IconButton,
  InlineAlert,
  Spinner,
} from "@/components/primitives"
import { courseDetail } from "@/features/people/people-format"
import { useLoaded } from "@/features/people/people-hooks"
import { CoursePicker } from "@/features/people/people-ui"
import { cn } from "@/lib/utils"

import { getCourseExams, getExamCourses } from "./exam-links.functions"
import type { CatalogueCourse, CourseExam, GroupExam } from "./types"

export type AddedExam = Pick<CourseExam, "examCode" | "nameIt">

type GroupExamsFieldProps = {
  /** The group's saved links; `null` while they load. */
  saved: readonly GroupExam[] | null
  failed: boolean
  /** Codes of the saved links that Save takes away. */
  removed: ReadonlySet<string>
  added: readonly AddedExam[]
  onRemovedChange: (removed: ReadonlySet<string>) => void
  onAddedChange: (added: AddedExam[]) => void
}

/** The exams a group is about, in "Edit labels": nothing is saved until the dialog is. */
export function GroupExamsField({
  saved,
  failed,
  removed,
  added,
  onRemovedChange,
  onAddedChange,
}: GroupExamsFieldProps) {
  const headingId = useId()

  function setRemoved(examCode: string, remove: boolean) {
    const next = new Set(removed)
    if (remove) next.add(examCode)
    else next.delete(examCode)
    onRemovedChange(next)
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-[13px] leading-5 font-medium text-(--pn-fg)">
        Exams
      </h3>
      {failed ? (
        <InlineAlert tone="warning">Couldn't load this group's exams. Its labels can still be edited.</InlineAlert>
      ) : saved === null ? (
        <p role="status" className="flex items-center gap-2 text-[13px] text-(--pn-fg-muted)">
          <Spinner /> Loading exams…
        </p>
      ) : (
        <>
          {saved.length + added.length > 0 ? (
            <ul className="divide-y divide-(--pn-line) rounded-(--pn-r-3) border border-(--pn-line)">
              {saved.map(({ examCode, nameIt, courseCode }) => {
                const gone = removed.has(examCode)
                const name = nameIt ?? `Exam ${examCode}`
                return (
                  <ExamLine
                    key={examCode}
                    name={name}
                    examCode={examCode}
                    note={gone ? "Unlinked on save" : courseCode === null ? undefined : `Only course ${courseCode}`}
                    struck={gone}
                  >
                    {gone ? (
                      <IconButton label={`Keep ${name}`} icon={Undo2} onClick={() => setRemoved(examCode, false)} />
                    ) : (
                      <IconButton label={`Unlink ${name}`} icon={X} onClick={() => setRemoved(examCode, true)} />
                    )}
                  </ExamLine>
                )
              })}
              {added.map(({ examCode, nameIt }) => (
                <ExamLine key={examCode} name={nameIt} examCode={examCode} note="Linked on save">
                  <IconButton
                    label={`Don't link ${nameIt}`}
                    icon={X}
                    onClick={() => onAddedChange(added.filter((exam) => exam.examCode !== examCode))}
                  />
                </ExamLine>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-(--pn-fg-muted)">Not linked to any exam.</p>
          )}
          <ExamPicker
            taken={new Set([...saved, ...added].map(({ examCode }) => examCode))}
            onPick={(exam) => onAddedChange([...added, exam])}
          />
        </>
      )}
    </section>
  )
}

type ExamLineProps = {
  name: string
  examCode: string
  note?: string
  struck?: boolean
  children: React.ReactNode
}

function ExamLine({ name, examCode, note, struck = false, children }: ExamLineProps) {
  return (
    <li className="flex items-center gap-3 py-1 pr-1 pl-3.5">
      <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-[14px] leading-5">
        <span className={cn("min-w-0 [overflow-wrap:anywhere]", struck && "text-(--pn-fg-muted) line-through")}>
          {name}
        </span>
        <span className="font-mono text-xs text-(--pn-fg-muted)">{examCode}</span>
        {note && <span className="text-xs text-(--pn-fg-muted)">{note}</span>}
      </span>
      {children}
    </li>
  )
}

type ExamPickerProps = { taken: ReadonlySet<string>; onPick: (exam: AddedExam) => void }

/** An exam through a course that has it, as the catalogue lists exams by course. */
function ExamPicker({ taken, onPick }: ExamPickerProps) {
  const ids = { course: useId(), exam: useId() }
  const loadCourses = useServerFn(getExamCourses)
  const loadExams = useServerFn(getCourseExams)
  const [course, setCourse] = useState<CatalogueCourse | null>(null)
  const courses = useLoaded(useMemo(() => () => loadCourses(), [loadCourses]))
  const courseCode = course?.code
  const exams = useLoaded(
    useMemo(
      () => (courseCode === undefined ? null : async () => (await loadExams({ data: { courseCode } }))?.exams ?? []),
      [courseCode, loadExams]
    )
  )
  const free = exams.data?.filter(({ examCode }) => !taken.has(examCode)) ?? []
  const examHint =
    course && exams.data?.length === 0 ? "The catalogue has no exams for this course this year." : undefined

  return (
    <div className="grid gap-3 min-[480px]:grid-cols-2">
      <FormField
        label="Course"
        htmlFor={ids.course}
        hint={course ? courseDetail(course) : undefined}
        error={courses.failed ? "Couldn't load the courses. Close and try again." : undefined}
      >
        <CoursePicker id={ids.course} courses={courses.data ?? []} value={course} onChange={setCourse} />
      </FormField>
      <FormField
        label="Exam to link"
        htmlFor={ids.exam}
        hint={examHint}
        error={exams.failed ? "Couldn't load this course's exams. Choose it again." : undefined}
      >
        <Combobox
          items={free}
          value={null}
          onValueChange={(exam: CourseExam | null) => {
            if (exam) onPick({ examCode: exam.examCode, nameIt: exam.nameIt })
          }}
          itemToStringLabel={(exam: CourseExam) => exam.nameIt}
          itemToStringValue={(exam: CourseExam) => exam.examCode}
          filter={(exam: CourseExam, query: string) =>
            `${exam.nameIt} ${exam.nameEn} ${exam.examCode}`
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase())
          }
          disabled={!exams.data?.length}
        >
          <ComboboxInput
            id={ids.exam}
            listLabel="exams"
            placeholder={
              course ? (exams.data || exams.failed ? "Search exams…" : "Loading exams…") : "Choose a course first"
            }
            disabled={!exams.data?.length}
          />
          <ComboboxContent>
            <ComboboxEmpty>No exams match</ComboboxEmpty>
            <ComboboxList>
              {(exam: CourseExam) => (
                <ComboboxItem key={exam.examCode} value={exam} className="py-1.5">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{exam.nameIt}</span>
                    <span className="font-mono text-xs text-(--pn-fg-muted)">{exam.examCode}</span>
                  </span>
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </FormField>
    </div>
  )
}
