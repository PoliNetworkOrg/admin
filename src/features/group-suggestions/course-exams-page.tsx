import { useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ChevronDown, EyeOff, GraduationCap, Plus, SearchX, X } from "lucide-react"
import { useDeferredValue, useState } from "react"

import {
  buttonMotion,
  Chip,
  ConfirmDialog,
  EmptyState,
  FilterMenu,
  Hint,
  PlatformGlyph,
  SectionCard,
  ToggleFilter,
} from "@/components/primitives"
import { Reveal } from "@/components/primitives/reveal"
import { appToast, Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { useDialog } from "@/features/people/people-hooks"
import { errorMessage } from "@/lib/errors"
import { isHttpUrl } from "@/lib/format"
import { cn } from "@/lib/utils"

import { CourseFilter } from "./course-filter"
import {
  academicYearText,
  chosenTrack,
  type ExamRow,
  type ExamSection,
  examSections,
  examTotals,
  filterSections,
  hasGroup,
  isForCourse,
  placementText,
} from "./exam-format"
import { unlinkExam } from "./exam-links.functions"
import { LinkGroupsDialog } from "./link-groups-dialog"
import { type CatalogueCourse, type CourseExam, type CourseExams, groupKey, type LinkedGroup } from "./types"

export type CourseExamsSearch = { course?: number; track?: string }

type CourseExamsPageProps = {
  courses: CatalogueCourse[]
  /** The chosen course's exams; null when none is chosen or the catalogue has none for it. */
  exams: CourseExams | null
  search: CourseExamsSearch
}

/** Web › Course exams: a course's exams track by track, each with its groups, and those still without one. */
export function CourseExamsPage({ courses, exams, search }: CourseExamsPageProps) {
  const navigate = useNavigate({ from: "/dashboard/web/exams" })
  const course = courses.find(({ code }) => code === search.course)
  const picker = (
    <CourseFilter
      courses={courses}
      value={search.course ?? null}
      onChange={(code) => void navigate({ search: code === null ? {} : { course: code } })}
      placeholder="Choose a course"
    />
  )
  const track = exams && chosenTrack(exams, search.track)

  if (course && exams && track)
    return (
      <CourseExamsView
        // Another course or track starts without the previous one's search.
        key={`${course.code}-${track.trackCode}`}
        course={course}
        exams={exams}
        trackCode={track.trackCode}
        picker={picker}
        onTrack={(next) => void navigate({ search: { course: course.code, track: next } })}
      />
    )
  return (
    <>
      <PageBar description="Every exam of a course, with the groups about it" left={<Toolbar lead={picker} />} />
      <PageContent>
        <EmptyState
          icon={GraduationCap}
          title={search.course === undefined ? "No course chosen" : "No exams for this course"}
          text={
            search.course === undefined
              ? "Choose a course to see its exams and the groups linked to them."
              : "The exam catalogue has no study plan for it. Choose another course."
          }
        />
      </PageContent>
    </>
  )
}

type LinkTarget = { exam: CourseExam }
type UnlinkTarget = { exam: CourseExam; group: LinkedGroup }

type CourseExamsViewProps = {
  course: CatalogueCourse
  exams: CourseExams
  trackCode: string
  picker: React.ReactNode
  onTrack: (trackCode: string) => void
}

function CourseExamsView({ course, exams, trackCode, picker, onTrack }: CourseExamsViewProps) {
  const router = useRouter()
  const unlink = useServerFn(unlinkExam)
  const canWrite = useCan("groups:labels:write")
  const [query, setQuery] = useState("")
  const deferredQuery = useDeferredValue(query)
  const [withoutGroup, setWithoutGroup] = useState(false)
  const linking = useDialog<LinkTarget>()
  const unlinking = useDialog<UnlinkTarget>()

  const track = chosenTrack(exams, trackCode)
  const sections = track ? examSections(exams, track) : []
  const { total, without } = examTotals(sections, course.code)
  const visible = filterSections(sections, { query: deferredQuery, withoutGroup, courseCode: course.code })
  const filtered = withoutGroup || deferredQuery.trim() !== ""

  async function confirmUnlink({ exam, group }: UnlinkTarget) {
    try {
      await unlink({ data: { platform: group.platform, groupId: group.groupId, examCode: exam.examCode } })
    } catch (error) {
      console.error(error)
      throw new Error(errorMessage(error, "Couldn't unlink the group. Try again."), { cause: error })
    }
    try {
      await router.invalidate({ sync: true })
      appToast.success(`${group.title} unlinked from ${exam.nameIt}.`)
    } catch (error) {
      console.error(error)
      appToast.warning(`${group.title} unlinked from ${exam.nameIt}, but the page couldn't refresh.`)
    }
  }

  return (
    <>
      <PageBar
        description={`${course.name} (${course.code}), ${academicYearText(exams.academicYear)}: ${total - without} of ${total} exams have a group`}
        left={
          <Toolbar
            lead={
              <>
                {picker}
                {exams.tracks.length > 1 && (
                  <FilterMenu
                    label="Track"
                    value={trackCode}
                    onChange={onTrack}
                    options={exams.tracks.map((option) => ({ value: option.trackCode, label: option.name }))}
                  />
                )}
              </>
            }
            search={{ value: query, onChange: setQuery }}
            filters={
              <ToggleFilter
                label="Without a group"
                count={without}
                pressed={withoutGroup}
                onPressedChange={setWithoutGroup}
              />
            }
            count={
              filtered ? <Count value={examTotals(visible, course.code).total} total={total} noun="exam" /> : undefined
            }
          />
        }
      />
      <PageContent>
        {visible.length > 0 ? (
          <div className="flex flex-col gap-4">
            {visible.map((section) => (
              <ExamSectionCard key={section.key} section={section} courseCode={course.code} open={filtered}>
                {section.rows.map((row) => (
                  <ExamItem
                    key={row.exam.examCode}
                    row={row}
                    courseCode={course.code}
                    onLink={canWrite ? () => linking.show({ exam: row.exam }) : undefined}
                    onUnlink={canWrite ? (group) => unlinking.show({ exam: row.exam, group }) : undefined}
                  />
                ))}
              </ExamSectionCard>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title="No exams match"
            text={
              withoutGroup && without === 0
                ? "Every exam of this track has a group."
                : "Try another search, or show the exams that have a group too."
            }
          />
        )}
      </PageContent>
      {linking.target && (
        <LinkGroupsDialog
          key={`link-${linking.key}`}
          open={linking.open}
          onOpenChange={linking.onOpenChange}
          exam={exams.exams.find(({ examCode }) => examCode === linking.target?.exam.examCode) ?? linking.target.exam}
          course={course}
        />
      )}
      {unlinking.target && (
        <ConfirmDialog
          key={`unlink-${unlinking.key}`}
          open={unlinking.open}
          onOpenChange={unlinking.onOpenChange}
          title={`Unlink ${unlinking.target.group.title}?`}
          description={`${unlinking.target.exam.nameIt} loses this group in every course, and it won't be suggested again.`}
          confirmLabel="Unlink group"
          onConfirm={() => (unlinking.target ? confirmUnlink(unlinking.target) : Promise.resolve())}
        />
      )}
    </>
  )
}

type ExamSectionCardProps = {
  section: ExamSection
  courseCode: number
  /** Opens a collapsed section, so a search shows what it found. */
  open: boolean
  children: React.ReactNode
}

function ExamSectionCard({ section, courseCode, open, children }: ExamSectionCardProps) {
  const [expanded, setExpanded] = useState(false)
  const shown = !section.collapsed || open || expanded
  const without = section.rows.filter(({ exam }) => !hasGroup(exam, courseCode)).length
  return (
    <SectionCard
      title={section.title}
      count={section.rows.length}
      description={[section.description, without ? `${without} without a group` : null].filter(Boolean).join(" · ")}
      padding="flush"
      action={
        section.collapsed && !open ? (
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={expanded}
            aria-label={`${expanded ? "Hide" : "Show"} ${section.title}`}
            onClick={() => setExpanded((current) => !current)}
            className={buttonMotion}
          >
            {expanded ? "Hide exams" : "Show exams"}
            <ChevronDown
              aria-hidden
              data-icon="inline-end"
              className={cn("transition-transform duration-200", expanded && "rotate-180")}
            />
          </Button>
        ) : undefined
      }
    >
      <Reveal open={shown} lazy>
        <ul aria-label={section.title} className="divide-y divide-(--pn-line)">
          {children}
        </ul>
      </Reveal>
    </SectionCard>
  )
}

type ExamItemProps = {
  row: ExamRow
  courseCode: number
  /** Only for those who may change links. */
  onLink?: () => void
  onUnlink?: (group: LinkedGroup) => void
}

function ExamItem({ row: { exam, placements, optional }, courseCode, onLink, onUnlink }: ExamItemProps) {
  return (
    <li className="grid gap-x-4 gap-y-2 px-4 py-3 shell:grid-cols-[minmax(0,5fr)_minmax(0,6fr)_auto] shell:items-start">
      <div className="flex min-w-0 flex-col gap-0.5 shell:py-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] leading-5 font-medium text-(--pn-fg)">
          <span className="min-w-0 [overflow-wrap:anywhere]">{exam.nameIt}</span>
          <span className="font-mono text-xs font-normal text-(--pn-fg-muted)">{exam.examCode}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-(--pn-fg-muted)">
          {placementText({ placements })}
          {optional && <Chip size="tiny">Optional</Chip>}
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-1.5 shell:min-h-9">
        {exam.groups.length > 0 ? (
          exam.groups.map((group) => (
            <LinkedGroupChip
              key={groupKey(group)}
              group={group}
              courseCode={courseCode}
              onUnlink={onUnlink && (() => onUnlink(group))}
              examName={exam.nameIt}
            />
          ))
        ) : (
          <span className="text-[13px] text-(--pn-fg-muted)">No group yet</span>
        )}
      </div>
      {onLink && (
        <Button
          size="sm"
          variant="outline"
          aria-label={`Link groups to ${exam.nameIt}`}
          onClick={onLink}
          className={cn(buttonMotion, "max-shell:justify-self-start")}
        >
          <Plus aria-hidden data-icon="inline-start" />
          Link group
        </Button>
      )}
    </li>
  )
}

type LinkedGroupChipProps = {
  group: LinkedGroup
  courseCode: number
  examName: string
  onUnlink?: () => void
}

/** A linked group: its invite, whether it is hidden or for one course's edition, and removing it. */
function LinkedGroupChip({ group, courseCode, examName, onUnlink }: LinkedGroupChipProps) {
  const mine = isForCourse(group, courseCode)
  const edition = group.courseCode === null ? null : mine ? "This course only" : "Another course only"
  const title = <span className="truncate">{group.title}</span>
  return (
    <span
      className={cn(
        "inline-flex h-7 max-w-full min-w-0 items-center gap-1.5 rounded-(--pn-r-2) border border-(--pn-line) bg-(--pn-muted) pl-2 text-xs text-(--pn-fg)",
        onUnlink ? "pr-0.5" : "pr-2",
        !mine && "border-dashed bg-transparent text-(--pn-fg-muted)"
      )}
    >
      <PlatformGlyph platform={group.platform} className="size-3.5" />
      <Hint overflowOnly label={group.title}>
        {group.link && isHttpUrl(group.link) ? (
          <a href={group.link} target="_blank" rel="noreferrer" className="flex min-w-0 hover:text-(--pn-accent)">
            {title}
          </a>
        ) : (
          <span className="flex min-w-0">{title}</span>
        )}
      </Hint>
      {edition && <span className="shrink-0 text-(--pn-fg-muted)">{edition}</span>}
      {group.hide && (
        <Hint label="Hidden from the website">
          <span role="img" aria-label="Hidden from the website" className="shrink-0 text-(--pn-fg-muted)">
            <EyeOff aria-hidden className="size-3.5" />
          </span>
        </Hint>
      )}
      {onUnlink && (
        <Hint label="Unlink group">
          <button
            type="button"
            aria-label={`Unlink ${group.title} from ${examName}`}
            onClick={onUnlink}
            className="tap-target grid size-6 shrink-0 place-items-center rounded-(--pn-r-1) text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:bg-(--pn-hover) hover:text-(--pn-accent)"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        </Hint>
      )}
    </span>
  )
}
