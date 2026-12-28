import { DragDropProvider } from "@dnd-kit/react"
import { useSortable } from "@dnd-kit/react/sortable"
import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import {
  AppWindow,
  ExternalLink,
  Globe,
  GripVertical,
  Laptop,
  Link2,
  type LucideIcon,
  Monitor,
  Pencil,
  Plus,
  Send,
  Smartphone,
  Terminal,
  Trash2,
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
  RecordHeader,
  RowActions,
  SectionCard,
  StatusBadge,
  useFocusAfterRemoval,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, useCan } from "@/components/shell"
import { GithubIcon } from "@/components/shell/github-icon"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { FileRoutesById } from "@/routeTree.gen"

import { droppedOrder, inOrder } from "../documents/documents-page"
import { WebLogo } from "../web/logo-upload"
import { ProjectResourceDialog } from "./project-resource-dialog"
import { DropSettle } from "./projects-page"
import { getProjectCategoryLabel, PROJECT_RESOURCE_KIND_LABELS, type ProjectResourceKind } from "./projects.constants"
import { deleteProjectResource, getProjectDetail, reorderProjectResources } from "./projects.functions"
import { projectResourceErrorMessage, projectWebsiteUrl } from "./projects.validation"
import type { ProjectDetail, ProjectResource } from "./types"

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }
const ROW_SELECTOR = "[data-slot=project-resource-row]"

const KIND_ICONS: Record<ProjectResourceKind, LucideIcon> = {
  web: Globe,
  telegram: Send,
  windows: Monitor,
  macos: Laptop,
  linux: Terminal,
  android: Smartphone,
  ios: AppWindow,
  source: GithubIcon,
}

type DialogState = { key: number; open: boolean; resource: ProjectResource | null }

/**
 * Each project's reorders, one at a time in the order they were made. Kept outside the page, so leaving and reopening
 * a project can't send a newer order before an older one that is still waiting.
 */
const reorderQueues = new Map<number, Promise<unknown>>()

/** "Windows · ARM64": the kind, and the label that tells apart two links of the same kind (Italian, else English). */
function resourceTitle(resource: ProjectResource) {
  const kind = PROJECT_RESOURCE_KIND_LABELS[resource.kind]
  const label = resource.labelIt || resource.labelEn
  return label ? `${kind} · ${label}` : kind
}

/** "Windows · ARM64 (example.org)": the title and the host, for the row's actions. */
function resourceName(resource: ProjectResource) {
  const title = resourceTitle(resource)
  return URL.canParse(resource.url) ? `${title} (${new URL(resource.url).host})` : title
}

function noop() {}

/** This page's route: a refresh reloads every other loader through the router, and the project itself. */
const PROJECT_ROUTE_ID: keyof FileRoutesById = "/dashboard/web/projects/$projectId"

/** A project's page: its header and the links the website shows on the project's page, sortable. */
export function ProjectPage({ project: loaded }: { project: ProjectDetail }) {
  const router = useRouter()
  const canWrite = useCan("web:content:write")
  const getFn = useServerFn(getProjectDetail)
  const deleteFn = useServerFn(deleteProjectResource)
  const reorderFn = useServerFn(reorderProjectResources)

  // The project as last loaded: the route's, then each refresh's. A failed refresh keeps it shown.
  const [project, setProject] = useState(loaded)
  const [loadedFrom, setLoadedFrom] = useState(loaded)
  if (loaded !== loadedFrom) {
    setLoadedFrom(loaded)
    setProject(loaded)
  }

  // The order shown while a reorder is saving or the backend's order isn't loaded yet; else the project's.
  const [optimistic, setOptimistic] = useState<number[] | undefined>(undefined)
  const reorderRequest = useRef(0)
  const settledRequest = useRef(0)
  // The last order the backend accepted, until a refresh loads it: a later reorder that fails reverts to it.
  const acceptedOrder = useRef<number[] | null>(null)
  const addButtonRef = useRef<HTMLButtonElement>(null)
  const resources = inOrder(project.resources, optimistic)
  const focus = useFocusAfterRemoval<HTMLDivElement>(ROW_SELECTOR)

  const [dialog, setDialog] = useState<DialogState>({ key: 0, open: false, resource: null })
  const [deleting, setDeleting] = useState<ProjectResource | null>(null)
  const [deleteOpen, setDeleteOpen] = useState(false)

  /**
   * Reloads the project and, through the router, the shell's data. The project's route isn't invalidated: a failed
   * reload there would replace the page with the route error, so the page applies the project only once it loaded.
   */
  async function refresh(saved = true) {
    const accepted = acceptedOrder.current
    try {
      const [fresh] = await Promise.all([
        getFn({ data: { id: project.id } }),
        router.invalidate({ sync: true, filter: (match) => match.routeId !== PROJECT_ROUTE_ID }),
      ])
      if (!fresh) {
        // Deleted meanwhile: the route's loader shows the not-found page.
        await router.invalidate({ sync: true })
        return
      }
      setProject(fresh)
      // The loaded project has every order accepted before it was fetched.
      if (acceptedOrder.current === accepted) acceptedOrder.current = null
      if (settledRequest.current === reorderRequest.current) setOptimistic(acceptedOrder.current ?? undefined)
    } catch (error) {
      console.error(error)
      appToast.warning(
        saved
          ? "Your change was saved, but the project's links could not be refreshed."
          : "The project's links could not be refreshed. Reload the page."
      )
    }
  }

  function openDialog(resource: ProjectResource | null) {
    setDialog((current) => ({ key: current.key + 1, open: true, resource }))
  }

  /** Reorders run one at a time, in the order they were made; only the latest one clears or reverts the order shown. */
  function reorder(ids: number[]) {
    reorderRequest.current += 1
    const request = reorderRequest.current
    flushSync(() => setOptimistic(ids))
    const queue = reorderQueues.get(project.id) ?? Promise.resolve()
    const operation = queue.then(() => reorderFn({ data: { projectId: project.id, resourceIds: ids } }))
    // The caller handles the failure; the queue only needs to know it settled.
    const settled = operation.then(noop, noop)
    reorderQueues.set(project.id, settled)
    void settled.then(() => {
      if (reorderQueues.get(project.id) === settled) reorderQueues.delete(project.id)
    })
    void settleReorder(operation, request, ids)
  }

  async function settleReorder(operation: Promise<unknown>, request: number, ids: number[]) {
    try {
      await operation
    } catch (error) {
      console.error(error)
      settledRequest.current = request
      if (reorderRequest.current !== request) return
      // Back to the last order the backend accepted, or the project's when none was since it loaded.
      setOptimistic(acceptedOrder.current ?? undefined)
      appToast.error(projectResourceErrorMessage(error, "Couldn't save the order of the links."))
      void refresh(false)
      return
    }
    settledRequest.current = request
    acceptedOrder.current = ids
    if (reorderRequest.current !== request) return
    await refresh()
  }

  const addButton = (
    <Button ref={addButtonRef} size="sm" className={buttonMotion} onClick={() => openDialog(null)}>
      <Plus aria-hidden data-icon="inline-start" />
      Add link
    </Button>
  )

  const sortable = canWrite && resources.length > 1

  return (
    <>
      <PageBar
        width="record"
        back={{ label: "projects", link: { to: "/dashboard/web/projects" } }}
        context={project.title}
        right={canWrite ? addButton : undefined}
      />
      <PageContent width="record">
        <div className="flex flex-col gap-6">
          <RecordHeader
            title={project.title}
            avatar={
              <WebLogo src={project.logo} name={project.title} fallback="PR" className="size-14 rounded-(--pn-r-4)" />
            }
            badge={<StatusBadge tone="neutral">{getProjectCategoryLabel(project.category)}</StatusBadge>}
            meta={
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1">
                <a
                  href={projectWebsiteUrl(project.slug)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-full items-center gap-1 text-(--pn-accent) hover:text-(--pn-accent-hover) hover:underline"
                >
                  <Globe aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">polinetwork.org/progetti/{project.slug}</span>
                  <ExternalLink aria-hidden className="size-3 shrink-0" />
                </a>
                {project.link && (
                  <a
                    href={project.link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1 text-(--pn-accent) hover:text-(--pn-accent-hover) hover:underline"
                  >
                    <span className="truncate">{project.link.replace(/^https?:\/\//, "")}</span>
                    <ExternalLink aria-hidden className="size-3 shrink-0" />
                  </a>
                )}
              </div>
            }
          />

          <SectionCard title="Links and downloads" count={resources.length} padding="flush">
            <div ref={focus.surfaceRef} tabIndex={-1}>
              {resources.length === 0 ? (
                <EmptyState
                  icon={Link2}
                  title="No links yet"
                  text={
                    project.link
                      ? "Until you add one, the website shows the project's main link."
                      : "The website shows no way to use or get this project."
                  }
                  action={
                    canWrite ? (
                      <Button variant="outline" size="sm" className={buttonMotion} onClick={() => openDialog(null)}>
                        <Plus aria-hidden data-icon="inline-start" />
                        Add link
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <DragDropProvider
                  onDragEnd={(event) => {
                    const ordered = droppedOrder(event, resources)
                    if (ordered) reorder(ordered.map((item) => item.id))
                  }}
                >
                  <DropSettle />
                  <ul aria-label={`Links of ${project.title}`}>
                    {resources.map((resource, index) => (
                      <ResourceRow
                        key={resource.id}
                        resource={resource}
                        index={index}
                        sortable={sortable}
                        canWrite={canWrite}
                        onEdit={(trigger) => {
                          focus.capture(trigger)
                          openDialog(resource)
                        }}
                        onDelete={(trigger) => {
                          focus.capture(trigger)
                          setDeleting(resource)
                          setDeleteOpen(true)
                        }}
                      />
                    ))}
                  </ul>
                </DragDropProvider>
              )}
            </div>
          </SectionCard>
        </div>
      </PageContent>

      {canWrite && (
        <ProjectResourceDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={(open) => setDialog((current) => ({ ...current, open }))}
          projectId={project.id}
          resource={dialog.resource}
          // Adding from the empty state unmounts its button once the list appears: return to the page's Add link.
          finalFocus={dialog.resource ? focus.target : () => addButtonRef.current}
          onSaved={async () => {
            await refresh()
            appToast.success(dialog.resource ? "Link updated." : "Link added.")
          }}
        />
      )}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete link?"
        finalFocus={focus.target}
        description={
          deleting
            ? `The ${resourceTitle(deleting)} link ${deleting.url} is removed from the project's page on the website. This cannot be undone.`
            : ""
        }
        confirmLabel="Delete link"
        onConfirm={async () => {
          if (!deleting) return
          try {
            await deleteFn({ data: { id: deleting.id } })
          } catch (error) {
            console.error(error)
            throw new Error(projectResourceErrorMessage(error, "Couldn't delete the link."))
          }
          await refresh()
          appToast.success("Link deleted.")
        }}
      />
    </>
  )
}

type ResourceRowProps = {
  resource: ProjectResource
  index: number
  sortable: boolean
  canWrite: boolean
  onEdit: (trigger: HTMLElement) => void
  onDelete: (trigger: HTMLElement) => void
}

type SortableRefs = {
  itemRef: (element: Element | null) => void
  handleRef: (element: Element | null) => void
  lifted: boolean
}

function ResourceRow(props: ResourceRowProps) {
  return props.sortable ? <SortableResourceRow {...props} /> : <ResourceRowView {...props} />
}

function SortableResourceRow(props: ResourceRowProps) {
  const reduceMotion = useReducedMotion()
  // Only the grip drags, so the link and the actions keep their own keys and clicks.
  const { ref, handleRef, isDragging, isDropping } = useSortable({
    id: props.resource.id,
    index: props.index,
    group: "project-resources",
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  return <ResourceRowView {...props} sortableRefs={{ itemRef: ref, handleRef, lifted: isDragging || isDropping }} />
}

/** One link: what it is, its address, and the row actions. */
function ResourceRowView({
  resource,
  canWrite,
  onEdit,
  onDelete,
  sortableRefs,
}: ResourceRowProps & { sortableRefs?: SortableRefs }) {
  const Icon = KIND_ICONS[resource.kind]
  const title = resourceTitle(resource)
  const name = resourceName(resource)
  return (
    <li
      ref={sortableRefs?.itemRef}
      data-slot="project-resource-row"
      className={cn(
        "relative flex min-h-14 items-center gap-3 border-b border-(--pn-line) bg-(--pn-surface) py-2 pr-3 pl-5 last:border-b-0",
        sortableRefs?.lifted && "z-10 shadow-(--pn-shadow-float)"
      )}
    >
      {sortableRefs ? (
        <button
          ref={sortableRefs.handleRef}
          type="button"
          aria-label={`Reorder the ${name} link`}
          className="tap-target -my-2 -mr-2 -ml-4 flex size-8 shrink-0 cursor-grab items-center justify-center rounded-(--pn-r-2) text-(--pn-fg-subtle) select-none hover:text-(--pn-fg-muted) active:cursor-grabbing"
        >
          <GripVertical aria-hidden className="size-4" />
        </button>
      ) : null}
      <span className="grid size-9 shrink-0 place-items-center rounded-[9px] border border-(--pn-line) bg-(--pn-muted) text-(--pn-fg)">
        <Icon aria-hidden strokeWidth={1.75} className="size-4" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Hint overflowOnly label={title}>
          <span className="truncate text-[14px] leading-5 font-medium text-(--pn-fg)">{title}</span>
        </Hint>
        <Hint overflowOnly label={resource.url}>
          <a
            href={resource.url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1 text-[13px] leading-5 text-(--pn-accent) transition-[color] duration-120 hover:text-(--pn-accent-hover) hover:underline"
          >
            <span className="truncate">{resource.url.replace(/^https?:\/\//, "")}</span>
            <ExternalLink aria-hidden className="size-3 shrink-0" />
          </a>
        </Hint>
      </span>
      {canWrite && (
        <RowActions>
          <IconButton
            label="Edit"
            ariaLabel={`Edit the ${name} link`}
            icon={Pencil}
            onClick={(event) => onEdit(event.currentTarget)}
          />
          <IconButton
            label="Delete"
            ariaLabel={`Delete the ${name} link`}
            icon={Trash2}
            tone="danger"
            onClick={(event) => onDelete(event.currentTarget)}
          />
        </RowActions>
      )}
    </li>
  )
}
