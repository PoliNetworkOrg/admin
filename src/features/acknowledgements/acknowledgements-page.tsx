import { DragDropProvider } from "@dnd-kit/react"
import { useSortable } from "@dnd-kit/react/sortable"
import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  FolderPlus,
  GripVertical,
  HeartHandshake,
  LayoutGrid,
  Link2,
  Pencil,
  Plus,
  Rows3,
  Trash2,
  UserRound,
} from "lucide-react"
import { useReducedMotion } from "motion/react"
import { useRef, useState } from "react"
import { flushSync } from "react-dom"

import {
  buttonMotion,
  ConfirmDialog,
  EmptyState,
  Hint,
  IconButton,
  LanguageTag,
  RowActions,
  Sensitive,
  sensitive,
  SensitiveDetails,
  useFocusAfterRemoval,
  useUnlessPrivate,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

import { droppedOrder, inOrder } from "../documents/documents-page"
import { DropSettle } from "../projects/projects-page"
import {
  AcknowledgementCreditDialog,
  AcknowledgementProjectDialog,
  AcknowledgementSectionDialog,
} from "./acknowledgement-dialogs"
import { AcknowledgementIcon } from "./acknowledgement-icon"
import {
  deleteAcknowledgementCredit,
  deleteAcknowledgementProject,
  deleteAcknowledgementSection,
  reorderAcknowledgementCredits,
  reorderAcknowledgementProjects,
  reorderAcknowledgementSections,
} from "./acknowledgements.functions"
import { acknowledgementsErrorMessage } from "./acknowledgements.validation"
import type { AcknowledgementsPageData, Credit, CreditList, Project, Section } from "./types"

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }
const PROJECT_SORT_GROUP = "acknowledgement-projects"
const ROW_SELECTOR = "[data-slot=acknowledgement-row]"

/** A list whose order can be saved: the projects, one project's sections, or one list of people. */
type Scope = "projects" | `sections:${number}` | `credits:${number}:${number | "direct"}`
const sectionsScope = (projectId: number): Scope => `sections:${projectId}`
const creditsScope = ({ projectId, sectionId }: CreditList): Scope => `credits:${projectId}:${sectionId ?? "direct"}`

type ProjectDialogState = { key: number; open: boolean; project: Project | null }
type SectionDialogState = { key: number; open: boolean; section: Section | null }
type CreditDialogState = { key: number; open: boolean; credit: Credit | null; list: CreditList | null }
type Deleting =
  | { kind: "project"; project: Project }
  | { kind: "section"; section: Section }
  | { kind: "credit"; credit: Credit }

const people = (count: number) => `${formatNumber(count)} ${count === 1 ? "persona" : "persone"}`
const projectPeople = (project: Project) =>
  project.credits.length + project.sections.reduce((sum, section) => sum + section.credits.length, 0)
const hasPublicSections = (project: Project) => project.sections.some((section) => section.credits.length > 0)

function noop() {}

/**
 * Ringraziamenti: the website's thanks page, by project. The projects are listed beside the chosen one, whose people
 * sit directly under it or in its sections. Projects and people are dragged to reorder, sections moved with arrows.
 */
export function AcknowledgementsPage({ data }: { data: AcknowledgementsPageData }) {
  const router = useRouter()
  const canWrite = useCan("web:content:write")
  const deleteProjectFn = useServerFn(deleteAcknowledgementProject)
  const deleteSectionFn = useServerFn(deleteAcknowledgementSection)
  const deleteCreditFn = useServerFn(deleteAcknowledgementCredit)
  const reorderProjectsFn = useServerFn(reorderAcknowledgementProjects)
  const reorderSectionsFn = useServerFn(reorderAcknowledgementSections)
  const reorderCreditsFn = useServerFn(reorderAcknowledgementCredits)

  // The order shown for each list while its reorder is saving; cleared (back to the loader data) once it settles.
  const [optimistic, setOptimistic] = useState<ReadonlyMap<Scope, number[]>>(new Map())
  // The latest request per list: a newer reorder of the same list supersedes it, one of another list doesn't.
  const reorderRequest = useRef(new Map<Scope, number>())
  const reorderCount = useRef(0)
  const reorderQueue = useRef<Promise<void>>(Promise.resolve())

  const projects = inOrder(data.projects, optimistic.get("projects"))
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const project = projects.find((item) => item.id === selectedId) ?? projects[0] ?? null
  const sections = project ? inOrder(project.sections, optimistic.get(sectionsScope(project.id))) : []
  const creditsOf = (list: CreditList, credits: Credit[]) => inOrder(credits, optimistic.get(creditsScope(list)))
  const creditFocus = useFocusAfterRemoval<HTMLDivElement>(ROW_SELECTOR)
  const newProjectButton = useRef<HTMLButtonElement>(null)
  const newSectionButton = useRef<HTMLButtonElement>(null)
  const deleteTrigger = useRef<HTMLElement>(null)

  const [projectDialog, setProjectDialog] = useState<ProjectDialogState>({ key: 0, open: false, project: null })
  const [sectionDialog, setSectionDialog] = useState<SectionDialogState>({ key: 0, open: false, section: null })
  const [creditDialog, setCreditDialog] = useState<CreditDialogState>({ key: 0, open: false, credit: null, list: null })
  const [deleting, setDeleting] = useState<Deleting | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  async function refresh(saved = true) {
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
      appToast.warning(
        saved
          ? "La modifica è stata salvata, ma non è stato possibile ricaricare i ringraziamenti."
          : "Non è stato possibile ricaricare i ringraziamenti. Ricarica la pagina."
      )
    }
  }

  const openProjectDialog = (target: Project | null) =>
    setProjectDialog((current) => ({ key: current.key + 1, open: true, project: target }))
  const openSectionDialog = (target: Section | null) =>
    setSectionDialog((current) => ({ key: current.key + 1, open: true, section: target }))
  const openCreditDialog = (list: CreditList, target: Credit | null) =>
    setCreditDialog((current) => ({ key: current.key + 1, open: true, credit: target, list }))
  const askDelete = (target: Deleting, trigger: HTMLElement) => {
    deleteTrigger.current = trigger
    if (target.kind === "credit") captureCreditFocus(trigger)
    setDeleting(target)
    setDeleteOpen(true)
  }

  function deleteFinalFocus() {
    if (deleteTrigger.current?.isConnected) return deleteTrigger.current
    if (deleting?.kind === "credit") return creditFocus.target()
    if (deleting?.kind === "section") return newSectionButton.current ?? newProjectButton.current
    return newProjectButton.current
  }

  /** Reorders run one at a time, in the order they were made; only the latest one clears or reverts the order shown. */
  function reorder(scope: Scope, ids: number[], save: () => Promise<{ error: null }>, failure: string) {
    reorderCount.current += 1
    const request = reorderCount.current
    reorderRequest.current.set(scope, request)
    flushSync(() => {
      if (scope === "projects" && project && project.id !== selectedId) setSelectedId(project.id)
      setOptimistic((current) => new Map(current).set(scope, ids))
    })
    const operation = reorderQueue.current.then(save)
    // The caller handles the failure; the queue only needs to know it settled.
    reorderQueue.current = operation.then(noop, noop)
    void settleReorder(scope, operation, request, failure)
  }

  async function settleReorder(scope: Scope, operation: Promise<{ error: null }>, request: number, failure: string) {
    try {
      await operation
    } catch (error) {
      console.error(error)
      if (reorderRequest.current.get(scope) !== request) return
      clearOptimistic(scope)
      appToast.error(acknowledgementsErrorMessage(error, failure))
      void refresh(false)
      return
    }
    if (reorderRequest.current.get(scope) !== request) return
    await refresh()
    if (reorderRequest.current.get(scope) === request) clearOptimistic(scope)
  }

  function clearOptimistic(scope: Scope) {
    setOptimistic((current) => {
      const next = new Map(current)
      next.delete(scope)
      return next
    })
  }

  const reorderProjects = (ids: number[]) =>
    reorder(
      "projects",
      ids,
      () => reorderProjectsFn({ data: { ids } }),
      "Non è stato possibile salvare l'ordine dei progetti."
    )
  const moveSection = (from: number, step: -1 | 1) => {
    if (!project) return
    const to = from + step
    if (to < 0 || to >= sections.length) return
    const ids = sections.map((section) => section.id)
    ids.splice(to, 0, ...ids.splice(from, 1))
    const projectId = project.id
    reorder(
      sectionsScope(projectId),
      ids,
      () => reorderSectionsFn({ data: { projectId, ids } }),
      "Non è stato possibile salvare l'ordine delle sezioni."
    )
  }
  const reorderCredits = (list: CreditList, ids: number[]) =>
    reorder(
      creditsScope(list),
      ids,
      () => reorderCreditsFn({ data: { ...list, ids } }),
      "Non è stato possibile salvare l'ordine delle persone."
    )

  const total = project ? projectPeople(project) : 0
  const wide = project !== null && hasPublicSections(project)
  const direct: CreditList | null = project ? { projectId: project.id, sectionId: null } : null
  const directCredits = project && direct ? creditsOf(direct, project.credits) : []

  const captureCreditFocus = (trigger: HTMLElement) => {
    creditFocus.surfaceRef.current = trigger.closest<HTMLDivElement>("[data-acknowledgement-credit-list]")
    creditFocus.capture(trigger)
  }

  const creditList = (list: CreditList, credits: Credit[], label: string, empty: React.ReactNode) => {
    if (credits.length === 0 && empty === null) return null
    return (
      <div className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)">
        {credits.length === 0 ? (
          empty
        ) : (
          <DragDropProvider
            onDragEnd={(event) => {
              const ordered = droppedOrder(event, credits)
              if (ordered)
                reorderCredits(
                  list,
                  ordered.map((item) => item.id)
                )
            }}
          >
            <DropSettle />
            <ul aria-label={label}>
              {credits.map((item, index) => (
                <CreditRow
                  key={item.id}
                  credit={item}
                  index={index}
                  group={creditsScope(list)}
                  canWrite={canWrite}
                  onEdit={(trigger) => {
                    captureCreditFocus(trigger)
                    openCreditDialog(list, item)
                  }}
                  onDelete={(trigger) => askDelete({ kind: "credit", credit: item }, trigger)}
                />
              ))}
            </ul>
          </DragDropProvider>
        )}
      </div>
    )
  }

  const addPersonButton = (list: CreditList, label: string) => (
    <Button variant="outline" size="sm" className={buttonMotion} onClick={() => openCreditDialog(list, null)}>
      <Plus aria-hidden data-icon="inline-start" />
      {label}
    </Button>
  )

  const deleteCopy = (() => {
    if (!deleting) return { title: "", description: "", confirm: "" }
    if (deleting.kind === "project") {
      const count = projectPeople(deleting.project)
      const parts = [
        deleting.project.sections.length > 0
          ? `${formatNumber(deleting.project.sections.length)} ${deleting.project.sections.length === 1 ? "sezione" : "sezioni"}`
          : null,
        count > 0 ? people(count) : null,
      ].filter(Boolean)
      return {
        title: "Eliminare il progetto?",
        description: (
          <>
            {deleting.project.name}
            {parts.length ? (
              <>
                {" "}
                e {parts.length === 2 ? "le sue" : "la sua"} <SensitiveDetails>{parts.join(" con ")}</SensitiveDetails>
              </>
            ) : null}{" "}
            {parts.length ? "vengono eliminati" : "viene eliminato"} dalla pagina Ringraziamenti. Non si può annullare.
          </>
        ),
        confirm: "Elimina progetto",
      }
    }
    if (deleting.kind === "section") {
      const count = deleting.section.credits.length
      return {
        title: "Eliminare la sezione?",
        description:
          count > 0 ? (
            <>
              {deleting.section.name} e{" "}
              {count === 1 ? (
                "la sua persona vengono eliminate"
              ) : (
                <>
                  le sue <SensitiveDetails>{people(count)}</SensitiveDetails> vengono eliminate
                </>
              )}{" "}
              dalla pagina Ringraziamenti. Non si può annullare.
            </>
          ) : (
            `${deleting.section.name} viene eliminata. Non si può annullare.`
          ),
        confirm: "Elimina sezione",
      }
    }
    return {
      title: "Eliminare la persona?",
      description: sensitive`${deleting.credit.name} viene tolta da questo progetto della pagina Ringraziamenti. Non si può annullare.`,
      confirm: "Elimina persona",
    }
  })()

  async function confirmDelete() {
    if (!deleting) return
    const what = deleting.kind === "project" ? "il progetto" : deleting.kind === "section" ? "la sezione" : "la persona"
    try {
      if (deleting.kind === "project") await deleteProjectFn({ data: { id: deleting.project.id } })
      else if (deleting.kind === "section") await deleteSectionFn({ data: { id: deleting.section.id } })
      else await deleteCreditFn({ data: { id: deleting.credit.id } })
    } catch (error) {
      console.error(error)
      throw new Error(acknowledgementsErrorMessage(error, `Non è stato possibile eliminare ${what}.`))
    }
    if (deleting.kind === "project") setSelectedId(null)
    await refresh()
    appToast.success(
      deleting.kind === "project"
        ? "Progetto eliminato."
        : deleting.kind === "section"
          ? "Sezione eliminata."
          : "Persona eliminata."
    )
  }

  return (
    <>
      <PageBar
        description={`I progetti della pagina Ringraziamenti del sito, in quest'ordine${canWrite ? ": trascina per riordinare" : ""}`}
        right={
          canWrite ? (
            <Button ref={newProjectButton} size="sm" className={buttonMotion} onClick={() => openProjectDialog(null)}>
              <FolderPlus aria-hidden data-icon="inline-start" />
              Nuovo progetto
            </Button>
          ) : undefined
        }
      />
      <PageContent>
        {projects.length === 0 ? (
          <div className="overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)">
            <EmptyState
              icon={HeartHandshake}
              title="Ancora nessun progetto"
              text={
                canWrite
                  ? "Crea un progetto, ad esempio Redesign Sito Web, per iniziare a ringraziare chi ci ha lavorato. Finché è vuota, la sezione non compare sul sito."
                  : "I progetti e le loro persone compaiono qui."
              }
              action={
                canWrite ? (
                  <Button variant="outline" size="sm" className={buttonMotion} onClick={() => openProjectDialog(null)}>
                    <FolderPlus aria-hidden data-icon="inline-start" />
                    Nuovo progetto
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="grid items-start gap-5 min-[1100px]:grid-cols-[260px_minmax(0,1fr)]">
            <DragDropProvider
              onDragEnd={(event) => {
                const ordered = droppedOrder(event, projects)
                if (ordered) reorderProjects(ordered.map((item) => item.id))
              }}
            >
              <DropSettle />
              <ProjectList
                projects={projects}
                currentId={project?.id ?? null}
                sortable={canWrite && projects.length > 1}
                onSelect={setSelectedId}
                onAdd={canWrite ? () => openProjectDialog(null) : undefined}
              />
            </DragDropProvider>

            {project ? (
              <div className="flex min-w-0 flex-col gap-5">
                <div className="flex min-w-55 flex-wrap items-center gap-x-2.5 gap-y-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <h2 className="truncate text-[18px] leading-6 font-semibold">{project.name}</h2>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-[13px] text-(--pn-fg-muted)">
                      {project.nameEn ? (
                        <>
                          <span className="inline-flex min-w-0 items-center">
                            <LanguageTag lang="en" className="mr-1.5" />
                            <span lang="en" className="truncate">
                              {project.nameEn}
                            </span>
                          </span>
                          <span aria-hidden>·</span>
                        </>
                      ) : null}
                      <span>
                        <SensitiveDetails>{people(total)}</SensitiveDetails>
                      </span>
                      {total > 0 ? (
                        <>
                          <span aria-hidden>·</span>
                          <Hint
                            label={
                              wide
                                ? "Sul sito la scheda è larga quando almeno una sezione contiene persone"
                                : "Sul sito la scheda è stretta quando tutte le persone sono direttamente nel progetto"
                            }
                          >
                            <span tabIndex={0} className="inline-flex items-center gap-1 rounded-sm">
                              {wide ? (
                                <LayoutGrid aria-hidden className="size-3.5" />
                              ) : (
                                <Rows3 aria-hidden className="size-3.5" />
                              )}
                              {wide ? "Scheda larga" : "Scheda stretta"}
                            </span>
                          </Hint>
                        </>
                      ) : null}
                      {project.url ? (
                        <>
                          <span aria-hidden>·</span>
                          <a
                            href={project.url.startsWith("/") ? `https://polinetwork.org${project.url}` : project.url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-w-0 items-center gap-1 text-(--pn-accent) hover:underline"
                          >
                            <Link2 aria-hidden className="size-3.5 shrink-0" />
                            <span className="truncate">{project.url}</span>
                            <ExternalLink aria-hidden className="size-3 shrink-0" />
                          </a>
                        </>
                      ) : null}
                    </span>
                  </div>
                  {canWrite ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {sections.length === 0 && direct ? addPersonButton(direct, "Aggiungi persona") : null}
                      <Button
                        ref={newSectionButton}
                        variant="outline"
                        size="sm"
                        className={buttonMotion}
                        onClick={() => openSectionDialog(null)}
                      >
                        <FolderPlus aria-hidden data-icon="inline-start" />
                        Nuova sezione
                      </Button>
                      <RowActions className="max-shell:ml-0">
                        <IconButton
                          label="Modifica progetto"
                          ariaLabel={`Modifica ${project.name}`}
                          icon={Pencil}
                          onClick={() => openProjectDialog(project)}
                        />
                        <IconButton
                          key={project.id}
                          label="Elimina progetto"
                          ariaLabel={`Elimina ${project.name}`}
                          icon={Trash2}
                          tone="danger"
                          onClick={(event) => askDelete({ kind: "project", project }, event.currentTarget)}
                        />
                      </RowActions>
                    </div>
                  ) : null}
                </div>

                {direct && (canWrite || sections.length === 0 || directCredits.length > 0) ? (
                  <section
                    aria-label="Persone del progetto"
                    data-acknowledgement-credit-list=""
                    tabIndex={-1}
                    className="flex min-w-0 flex-col gap-2.5"
                  >
                    {sections.length > 0 ? (
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-[14px] font-semibold">Direttamente nel progetto</h3>
                        {canWrite ? addPersonButton(direct, "Aggiungi persona") : null}
                      </div>
                    ) : null}
                    {creditList(
                      direct,
                      directCredits,
                      `Persone di ${project.name}`,
                      sections.length > 0 ? null : (
                        <EmptyState
                          icon={UserRound}
                          title="Nessuna persona in questo progetto"
                          text={
                            canWrite
                              ? "Aggiungi le persone qui, oppure crea delle sezioni (ad esempio Design e IT) per dividerle. Finché il progetto è vuoto, non compare sul sito."
                              : "Finché il progetto è vuoto, non compare sul sito."
                          }
                          action={canWrite ? addPersonButton(direct, "Aggiungi persona") : undefined}
                        />
                      )
                    )}
                  </section>
                ) : null}

                {sections.map((section, index) => {
                  const list = { projectId: project.id, sectionId: section.id }
                  const credits = creditsOf(list, section.credits)
                  return (
                    <section
                      key={section.id}
                      aria-labelledby={`section-${section.id}`}
                      data-acknowledgement-credit-list=""
                      tabIndex={-1}
                      className="flex min-w-0 flex-col gap-2.5"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-(--pn-line) bg-(--pn-muted) text-(--pn-fg)">
                          <AcknowledgementIcon
                            icon={section.icon}
                            aria-hidden
                            strokeWidth={1.75}
                            className="size-4.5"
                          />
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <h3 id={`section-${section.id}`} className="truncate text-[15px] leading-5 font-semibold">
                            {section.name}
                          </h3>
                          <span className="truncate text-[13px] text-(--pn-fg-muted)">
                            {section.nameEn ? (
                              <>
                                <LanguageTag lang="en" className="mr-1.5 align-middle" />
                                <span lang="en">{section.nameEn}</span>
                                {" · "}
                              </>
                            ) : null}
                            <SensitiveDetails>{people(credits.length)}</SensitiveDetails>
                          </span>
                        </div>
                        {canWrite ? (
                          <div className="flex items-center gap-2">
                            {addPersonButton(list, "Aggiungi")}
                            <RowActions className="max-shell:ml-0">
                              <IconButton
                                label="Sposta su"
                                ariaLabel={`Sposta su ${section.name}`}
                                icon={ArrowUp}
                                disabled={index === 0}
                                onClick={() => moveSection(index, -1)}
                              />
                              <IconButton
                                label="Sposta giù"
                                ariaLabel={`Sposta giù ${section.name}`}
                                icon={ArrowDown}
                                disabled={index === sections.length - 1}
                                onClick={() => moveSection(index, 1)}
                              />
                              <IconButton
                                label="Modifica sezione"
                                ariaLabel={`Modifica ${section.name}`}
                                icon={Pencil}
                                onClick={() => openSectionDialog(section)}
                              />
                              <IconButton
                                label="Elimina sezione"
                                ariaLabel={`Elimina ${section.name}`}
                                icon={Trash2}
                                tone="danger"
                                onClick={(event) => askDelete({ kind: "section", section }, event.currentTarget)}
                              />
                            </RowActions>
                          </div>
                        ) : null}
                      </div>
                      {creditList(
                        list,
                        credits,
                        `Persone di ${section.name}`,
                        <EmptyState
                          icon={UserRound}
                          title="Nessuna persona in questa sezione"
                          text="Finché la sezione è vuota, non compare sul sito."
                        />
                      )}
                    </section>
                  )
                })}
              </div>
            ) : null}
          </div>
        )}
      </PageContent>

      {canWrite && (
        <>
          <AcknowledgementProjectDialog
            key={`project-${projectDialog.key}`}
            open={projectDialog.open}
            onOpenChange={(open) => setProjectDialog((current) => ({ ...current, open }))}
            project={projectDialog.project}
            onSaved={async (projectId) => {
              await refresh()
              appToast.success(projectDialog.project ? "Progetto aggiornato." : "Progetto creato.")
              if (!projectDialog.project) setSelectedId(projectId)
            }}
          />
          {project && (
            <AcknowledgementSectionDialog
              key={`section-${sectionDialog.key}`}
              open={sectionDialog.open}
              onOpenChange={(open) => setSectionDialog((current) => ({ ...current, open }))}
              project={project}
              section={sectionDialog.section}
              onSaved={async () => {
                await refresh()
                appToast.success(sectionDialog.section ? "Sezione aggiornata." : "Sezione creata.")
              }}
            />
          )}
          {creditDialog.list && (
            <AcknowledgementCreditDialog
              key={`credit-${creditDialog.key}`}
              open={creditDialog.open}
              onOpenChange={(open) => setCreditDialog((current) => ({ ...current, open }))}
              projects={projects}
              credit={creditDialog.credit}
              list={creditDialog.list}
              finalFocus={creditDialog.credit ? creditFocus.target : undefined}
              onSaved={async () => {
                await refresh()
                appToast.success(creditDialog.credit ? "Persona aggiornata." : "Persona aggiunta.")
              }}
            />
          )}
        </>
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={deleteCopy.title}
        finalFocus={deleteFinalFocus}
        description={deleteCopy.description}
        confirmLabel={deleteCopy.confirm}
        cancelLabel="Annulla"
        onConfirm={confirmDelete}
      />
    </>
  )
}

type SortableRefs = {
  itemRef: (element: Element | null) => void
  handleRef: (element: Element | null) => void
  lifted: boolean
}

type ProjectListProps = {
  projects: Project[]
  currentId: number | null
  sortable: boolean
  onSelect: (projectId: number) => void
  /** Without write access there is no "Nuovo progetto". */
  onAdd?: () => void
}

/**
 * The projects as a list beside the chosen one (name, people count); below 1100px a scrolling row of pills. Writers
 * drag them to reorder. The current one is marked with `aria-current`.
 */
function ProjectList({ projects, currentId, sortable, onSelect, onAdd }: ProjectListProps) {
  return (
    <nav
      aria-label="Progetti"
      className="flex min-w-0 gap-1.5 overflow-x-auto [scrollbar-width:none] max-shell:-mx-4 max-shell:px-4 min-[1100px]:flex-col min-[1100px]:gap-0.5 min-[1100px]:rounded-(--pn-r-5) min-[1100px]:border min-[1100px]:border-(--pn-line) min-[1100px]:bg-(--pn-surface) min-[1100px]:p-2"
    >
      <p className="px-3 pt-2 pb-1.5 text-xs font-medium text-(--pn-fg-muted) max-[1099px]:hidden">Progetti</p>
      {projects.map((item, index) => (
        <ProjectButton
          key={item.id}
          project={item}
          index={index}
          current={item.id === currentId}
          sortable={sortable}
          onSelect={() => onSelect(item.id)}
        />
      ))}
      {onAdd ? (
        <Button
          variant="ghost"
          size="sm"
          onClick={onAdd}
          className={cn(
            buttonMotion,
            "h-9 shrink-0 rounded-full border border-dashed border-(--pn-line-strong) text-(--pn-fg-muted) hover:border-(--pn-hover-line) hover:text-(--pn-fg) min-[1100px]:mt-1.5 min-[1100px]:h-10 min-[1100px]:rounded-(--pn-r-3)"
          )}
        >
          <FolderPlus aria-hidden data-icon="inline-start" />
          Nuovo progetto
        </Button>
      ) : null}
    </nav>
  )
}

type ProjectButtonProps = {
  project: Project
  index: number
  current: boolean
  sortable: boolean
  onSelect: () => void
}

/** Read-only users get a plain button: dnd-kit marks every registered item as a disabled drag source otherwise. */
function ProjectButton(props: ProjectButtonProps) {
  return props.sortable ? <SortableProjectButton {...props} /> : <ProjectPill {...props} />
}

function SortableProjectButton(props: ProjectButtonProps) {
  const reduceMotion = useReducedMotion()
  // Only the grip drags, so the project button keeps selecting with Enter/Space.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: props.project.id,
    index: props.index,
    group: PROJECT_SORT_GROUP,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  return <ProjectPill {...props} sortableRefs={{ itemRef: ref, handleRef, lifted: isDragging || isDropping }} />
}

function ProjectPill({
  project,
  current,
  onSelect,
  sortableRefs,
}: ProjectButtonProps & { sortableRefs?: SortableRefs }) {
  const wide = hasPublicSections(project)
  return (
    <div
      ref={sortableRefs?.itemRef}
      className={cn(
        "group/cat relative flex shrink-0 rounded-full min-[1100px]:w-full min-[1100px]:rounded-[9px]",
        sortableRefs?.lifted && "z-10 bg-(--pn-surface) shadow-(--pn-shadow-float)"
      )}
    >
      {sortableRefs ? (
        <button
          ref={sortableRefs.handleRef}
          type="button"
          aria-label={`Riordina ${project.name}`}
          className="absolute inset-y-0 left-0 z-1 flex w-8 cursor-grab items-center justify-center rounded-l-full text-(--pn-fg-subtle) outline-offset-[-2px] select-none group-hover/cat:text-(--pn-fg-muted) active:cursor-grabbing min-[1100px]:rounded-l-[9px]"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      ) : null}
      <button
        type="button"
        aria-current={current ? "true" : undefined}
        onClick={onSelect}
        className={cn(
          "relative flex h-9 w-full items-center gap-2.5 rounded-full border border-(--pn-line) bg-(--pn-surface) px-3 text-[14px] font-medium whitespace-nowrap text-(--pn-fg-muted) transition-[background-color,color] duration-120 hover:text-(--pn-fg) min-[1100px]:h-11 min-[1100px]:rounded-[9px] min-[1100px]:border-0 min-[1100px]:bg-transparent min-[1100px]:hover:bg-(--pn-hover)",
          current &&
            "text-(--pn-fg) min-[1100px]:bg-(--pn-muted) min-[1100px]:shadow-[inset_0_0_0_1px_var(--pn-line-strong)] max-[1099px]:border-(--pn-line-strong) max-[1099px]:bg-(--pn-muted) max-[1099px]:text-(--pn-fg)",
          sortableRefs && "pl-8"
        )}
      >
        {wide ? (
          <LayoutGrid
            aria-hidden
            className={cn("size-4 shrink-0", current ? "text-(--pn-accent)" : "text-(--pn-fg-muted)")}
          />
        ) : (
          <Rows3
            aria-hidden
            className={cn("size-4 shrink-0", current ? "text-(--pn-accent)" : "text-(--pn-fg-muted)")}
          />
        )}
        <span className="min-w-0 truncate">{project.name}</span>
        <span className="ml-auto font-mono text-xs font-normal text-(--pn-fg-muted) tabular-nums max-[1099px]:ml-1">
          <Sensitive>{formatNumber(projectPeople(project))}</Sensitive>
        </span>
      </button>
    </div>
  )
}

type CreditRowProps = {
  credit: Credit
  index: number
  group: string
  canWrite: boolean
  onEdit: (trigger: HTMLElement) => void
  onDelete: (trigger: HTMLElement) => void
}

/** One person: the name, the tag under it as on the website, and the row actions. */
function CreditRow(props: CreditRowProps) {
  return props.canWrite ? <SortableCreditRow {...props} /> : <CreditRowView {...props} />
}

function SortableCreditRow(props: CreditRowProps) {
  const reduceMotion = useReducedMotion()
  // Only the grip drags, so the actions keep their own keys and clicks.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: props.credit.id,
    index: props.index,
    group: props.group,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  return <CreditRowView {...props} sortableRefs={{ itemRef: ref, handleRef, lifted: isDragging || isDropping }} />
}

function CreditRowView({
  credit,
  canWrite,
  onEdit,
  onDelete,
  sortableRefs,
}: CreditRowProps & { sortableRefs?: SortableRefs }) {
  const unlessPrivate = useUnlessPrivate()
  return (
    <li
      ref={sortableRefs?.itemRef}
      data-slot="acknowledgement-row"
      className={cn(
        "relative flex min-h-14 items-center gap-3 border-b border-(--pn-line) bg-(--pn-surface) py-2 pr-3 pl-5 last:border-b-0",
        sortableRefs?.lifted && "z-10 shadow-(--pn-shadow-float)"
      )}
    >
      {sortableRefs ? (
        <button
          ref={sortableRefs.handleRef}
          type="button"
          aria-label={unlessPrivate(`Riordina ${credit.name}`, "Riordina persona")}
          className="tap-target -my-2 -mr-2 -ml-4 flex size-8 shrink-0 cursor-grab items-center justify-center rounded-(--pn-r-2) text-(--pn-fg-subtle) select-none hover:text-(--pn-fg-muted) active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Hint overflowOnly label={<Sensitive>{credit.name}</Sensitive>}>
          <span className="truncate text-[14px] leading-5 font-medium text-(--pn-fg)">
            <Sensitive>{credit.name}</Sensitive>
          </span>
        </Hint>
        {credit.tag || credit.tagEn ? (
          <span className="truncate text-xs font-medium tracking-wide text-(--pn-fg-muted) uppercase">
            {credit.tag}
            {credit.tagEn && credit.tagEn !== credit.tag ? (
              <>
                <LanguageTag lang="en" className={cn("mr-1.5 align-middle", credit.tag && "ml-2")} />
                <span lang="en">{credit.tagEn}</span>
              </>
            ) : null}
          </span>
        ) : null}
      </span>
      {canWrite && (
        <RowActions>
          <IconButton
            label="Modifica"
            ariaLabel={unlessPrivate(`Modifica ${credit.name}`, "Modifica persona")}
            icon={Pencil}
            onClick={(event) => onEdit(event.currentTarget)}
          />
          <IconButton
            label="Elimina"
            ariaLabel={unlessPrivate(`Elimina ${credit.name}`, "Elimina persona")}
            icon={Trash2}
            tone="danger"
            onClick={(event) => onDelete(event.currentTarget)}
          />
        </RowActions>
      )}
    </li>
  )
}
