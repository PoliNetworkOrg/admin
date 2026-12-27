import { useId } from "react"

import { CoursePicker } from "@/features/people/people-ui"

import type { CatalogueCourse } from "./types"

type CourseFilterProps = {
  courses: readonly CatalogueCourse[]
  /** The course's code. */
  value: number | null
  onChange: (code: number | null) => void
  placeholder?: string
}

/** The toolbar's course: a search over a hundred courses, where a menu would be too long. */
export function CourseFilter({ courses, value, onChange, placeholder = "Any course" }: CourseFilterProps) {
  const id = useId()
  return (
    <div className="w-72 max-shell:w-full [&_[data-slot=input-group]]:h-10 [&_[data-slot=input-group]]:rounded-[9px]">
      <label htmlFor={id} className="sr-only">
        Course
      </label>
      <CoursePicker
        id={id}
        courses={courses}
        value={courses.find(({ code }) => code === value) ?? null}
        onChange={(course) => onChange(course?.code ?? null)}
        placeholder={placeholder}
      />
    </div>
  )
}
