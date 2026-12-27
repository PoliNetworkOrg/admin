import { useState } from "react"

import { inlineLink } from "@/components/primitives"

import { courseName, examFactsText, examPlaceText } from "./suggestion-format"
import type { SuggestedExam } from "./types"

/** Courses shown before the rest wait behind "n more". One over is shown: "1 more" takes as much room as the course. */
const SHOWN = 4

/** Where a suggested exam is taught, which is how exams with the same name differ. */
export function ExamProgrammes({ exam, tabIndex }: { exam: SuggestedExam; tabIndex: number }) {
  const [expanded, setExpanded] = useState(false)
  const { courses, sharedTables } = exam
  const shown = expanded || courses.length <= SHOWN + 1 ? courses : courses.slice(0, SHOWN)
  const hidden = courses.length - shown.length
  const facts = examFactsText(exam)
  const shared = sharedTables.length > 0 && `Open to many courses: ${sharedTables.join(", ")}`

  if (courses.length === 0)
    return <p className="text-[13px] leading-5 text-(--pn-fg-muted)">{shared || "Not in any loaded study plan"}</p>
  return (
    <p className="text-[13px] leading-5 text-pretty text-(--pn-fg-muted) [overflow-wrap:anywhere]">
      {shown.map((course, index) => (
        <span key={course.courseCode}>
          {index > 0 && ", "}
          <span className="text-(--pn-fg)">{courseName(course)}</span> ({examPlaceText(course)})
        </span>
      ))}
      {hidden > 0 && (
        <>
          {" and "}
          <button type="button" tabIndex={tabIndex} onClick={() => setExpanded(true)} className={inlineLink}>
            {hidden} more
          </button>
        </>
      )}
      {facts && ` · ${facts}`}
      {shared && ` · ${shared}`}
    </p>
  )
}
