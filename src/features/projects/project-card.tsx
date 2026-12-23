import { useSortable } from "@dnd-kit/react/sortable"
import { Link } from "@tanstack/react-router"
import { ExternalLink, FolderInput, Globe, GripVertical, Link2, Trash2 } from "lucide-react"
import { useReducedMotion } from "motion/react"
import { useEffect, useRef, useState } from "react"

import {
  ConfirmDialog,
  IconButton,
  InlineAlert,
  InlineEditCard,
  InlineEditInput,
  InlineEditTextarea,
  Menu,
  MenuContent,
  MenuGroup,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
  StatusBadge,
  TranslationGroup,
  TranslationPanel,
  TranslationText,
  Unset,
} from "@/components/primitives"
import { Hint } from "@/components/primitives/hint"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { WebLogo, WebLogoUpload } from "../web/logo-upload"
import { focusOnFinePointer } from "../web/web-card"
import {
  isProjectCategory,
  PROJECT_CATEGORIES,
  PROJECT_DESCRIPTION_MAX_LENGTH,
  PROJECT_LINK_MAX_LENGTH,
  PROJECT_LOGO_RULES,
  PROJECT_SLUG_MAX_LENGTH,
  PROJECT_TITLE_MAX_LENGTH,
} from "./projects.constants"
import { projectWebsiteUrl, suggestedSlug } from "./projects.validation"
import type { Project, ProjectCategory, ProjectForm } from "./types"

/** The open inline edit, owned by the page so only one card edits at a time. */
export type ProjectEditSession = {
  values: ProjectForm
  onChange: (values: ProjectForm) => void
  dirty: boolean
  valid: boolean
  saving: boolean
  error?: string
  /** Logo validation message, shown in the card footer. */
  message?: string
  /** Shown under the link field. */
  linkError?: string
  /** Shown under the slug field. */
  slugError?: string
  onSave: () => void
  onCancel: () => void
  onLinkBlur: () => void
  onSlugBlur: () => void
  onLogoError: (message: string | null) => void
}

type ProjectCardProps = {
  project: Project
  /** Position within the active category, for sorting. */
  index: number
  draft?: boolean
  canWrite: boolean
  session: ProjectEditSession | null
  onEdit: () => void
  /** Toasts its own outcome; never throws. */
  onMove: (category: ProjectCategory) => Promise<void>
  /** Throws to keep the confirm dialog open with the error. */
  onDelete: () => Promise<void>
}

const SORT_TRANSITION = { duration: 160, easing: "cubic-bezier(0.45, 0, 0.2, 1)", idle: false }

export function ProjectCard({
  project,
  index,
  draft = false,
  canWrite,
  session,
  onEdit,
  onMove,
  onDelete,
}: ProjectCardProps) {
  const reduceMotion = useReducedMotion()
  const editing = session !== null
  // A move writes the whole record with its old values, so edit, delete and drag wait for it to finish.
  const [moving, setMoving] = useState(false)
  // Layout follows `draggable`, so a pending move (which pauses sorting) doesn't shift the card's content.
  const draggable = canWrite && !draft && !editing
  const sortable = draggable && !moving
  // The whole card is the drag source: a pointer drags it after 5px (buttons and links still click), touch after a
  // 250ms press, and the keyboard picks it up with Space/Enter while the card itself has focus.
  const { ref, isDragging, isDropping } = useSortable({
    id: project.id,
    index,
    group: project.category,
    disabled: !sortable,
    transition: reduceMotion ? null : SORT_TRANSITION,
  })
  const titleRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) focusOnFinePointer(titleRef.current)
  }, [editing])

  async function move(category: ProjectCategory) {
    setMoving(true)
    await onMove(category)
    setMoving(false)
  }

  const handle = (
    <GripVertical
      aria-hidden
      className="absolute top-1/2 left-2 size-4 -translate-y-1/2 text-(--pn-fg-subtle) transition-[color] duration-120 group-hover/project:text-(--pn-fg-muted) max-shell:hidden"
    />
  )

  const viewHeader = (
    <div className="flex min-w-0 items-center gap-3.5">
      <WebLogo
        src={project.logo}
        name={project.title}
        fallback="PR"
        className="size-12 rounded-(--pn-r-4) max-shell:size-10"
      />
      <div className="flex min-w-0 flex-col">
        <Hint overflowOnly label={project.title}>
          <h3 className="truncate text-[16px] leading-6 font-semibold text-(--pn-fg)">
            {draft ? (
              project.title
            ) : (
              <Link
                to="/dashboard/web/projects/$projectId"
                params={{ projectId: String(project.id) }}
                className="transition-[color] duration-120 hover:text-(--pn-accent) hover:underline"
              >
                {project.title}
              </Link>
            )}
          </h3>
        </Hint>
        {project.link ? (
          <Hint label={project.link}>
            <a
              href={project.link}
              target="_blank"
              rel="noreferrer"

              className="inline-flex max-w-full items-center gap-1 text-[13px] leading-5 text-(--pn-accent) transition-[color] duration-120 hover:text-(--pn-accent-hover) hover:underline"
            >
              <span className="truncate">{project.link.replace(/^https?:\/\//, "")}</span>
              <ExternalLink aria-hidden className="size-3 shrink-0" />
            </a>
          </Hint>
        ) : (
          <Unset className="text-[13px]" />
        )}
      </div>
    </div>
  )

  const view = (
    <TranslationGroup className="shell:pl-[62px]">
      <TranslationPanel lang="it">
        <TranslationText lines={4}>{project.descriptionIt}</TranslationText>
      </TranslationPanel>
      <TranslationPanel lang="en">
        <TranslationText lines={4}>{project.descriptionEn}</TranslationText>
      </TranslationPanel>
    </TranslationGroup>
  )

  const typedSlug = session?.values.slug.trim() ?? ""
  // A new project left without a slug gets the one the backend generates from its title.
  const shownSlug = typedSlug || (draft ? suggestedSlug(session?.values.title ?? "") : project.slug)
  // Moving an existing project's page breaks every link to its current address.
  const slugChanged = !draft && typedSlug !== "" && typedSlug !== project.slug

  const edit = session && (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <WebLogoUpload
          src={session.values.logo}
          name={session.values.title}
          fallback="PR"
          rules={PROJECT_LOGO_RULES}
          disabled={session.saving}
          onChange={({ file, preview }) => session.onChange({ ...session.values, logo: preview, logoFile: file })}
          onError={session.onLogoError}
        />
        {draft && (
          <StatusBadge tone="warning" className="ml-auto">
            Draft
          </StatusBadge>
        )}
      </div>
      <div className="grid gap-3.5 min-[900px]:grid-cols-2">
        <InlineEditInput
          ref={titleRef}
          data-privacy-visible=""
          showLabel
          label="Project title"
          placeholder="Project title"
          value={session.values.title}
          maxLength={PROJECT_TITLE_MAX_LENGTH}
          onChange={(event) => session.onChange({ ...session.values, title: event.target.value })}
        />
        <InlineEditInput
          showLabel
          label="Slug"
          data-privacy-visible=""
          placeholder={draft ? "Made from the title" : "project-name"}
          value={session.values.slug}
          maxLength={PROJECT_SLUG_MAX_LENGTH}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => session.onChange({ ...session.values, slug: event.target.value })}
          onBlur={session.onSlugBlur}
          error={session.slugError}
          hint={`Its page on the website: polinetwork.org/progetti/${shownSlug || "…"}`}
        />
        <InlineEditInput
          showLabel
          label="Project link"
          data-privacy-visible=""
          type="url"
          inputMode="url"
          placeholder="https://…"
          value={session.values.link}
          maxLength={PROJECT_LINK_MAX_LENGTH}
          onChange={(event) => session.onChange({ ...session.values, link: event.target.value })}
          onBlur={session.onLinkBlur}
          error={session.linkError}
        />
      </div>
      {slugChanged && (
        <InlineAlert
          tone="danger"
          className="border-2 border-(--pn-danger-solid) p-4 text-[14px]"
          action={
            <Button
              variant="outline"
              size="sm"
              disabled={session.saving}
              onClick={() => session.onChange({ ...session.values, slug: project.slug })}
            >
              Keep the current slug
            </Button>
          }
        >
          <p className="text-[15px] leading-6 font-semibold text-(--pn-danger-fg)">
            Changing the slug breaks this project's current address
          </p>
          <p className="mt-1">
            Once saved, <strong className="break-all">polinetwork.org/progetti/{project.slug}</strong> answers 404 (page
            not found): every link already shared, bookmark and search result pointing at it stops working. The page
            moves to <strong className="break-all">polinetwork.org/progetti/{typedSlug}</strong>.
          </p>
        </InlineAlert>
      )}
      <TranslationGroup>
        <TranslationPanel lang="it" editing>
          <InlineEditTextarea
            bare
            label="Italian description"
            data-privacy-visible=""
            lang="it"
            placeholder="Descrizione in italiano"
            value={session.values.descriptionIt}
            maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
            onChange={(event) => session.onChange({ ...session.values, descriptionIt: event.target.value })}
          />
        </TranslationPanel>
        <TranslationPanel lang="en" editing>
          <InlineEditTextarea
            bare
            label="English description"
            data-privacy-visible=""
            lang="en"
            placeholder="Description in English"
            value={session.values.descriptionEn}
            maxLength={PROJECT_DESCRIPTION_MAX_LENGTH}
            onChange={(event) => session.onChange({ ...session.values, descriptionEn: event.target.value })}
          />
        </TranslationPanel>
      </TranslationGroup>
    </>
  )

  const moveMenu = (
    <Menu>
      <MenuTrigger
        render={
          <IconButton label="Move project" ariaLabel={`Move ${project.title}`} icon={FolderInput} pending={moving} />
        }
      />
      <MenuContent className="w-48">
        <MenuGroup>
          <MenuLabel>Move to</MenuLabel>
          <MenuRadioGroup
            value={project.category}
            onValueChange={(value: string) => {
              if (isProjectCategory(value) && value !== project.category) void move(value)
            }}
          >
            {PROJECT_CATEGORIES.map((category) => (
              <MenuRadioItem key={category.value} value={category.value}>
                {category.label}
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
      </MenuContent>
    </Menu>
  )

  const websiteButton = (
    <IconButton
      label="View on the website"
      ariaLabel={`View ${project.title} on the website`}
      icon={Globe}
      nativeButton={false}
      render={<a href={projectWebsiteUrl(project.slug)} target="_blank" rel="noreferrer" />}
    />
  )

  const linksButton = (
    <IconButton
      label="Links and downloads"
      ariaLabel={`Links and downloads of ${project.title}`}
      icon={Link2}
      nativeButton={false}
      render={<Link to="/dashboard/web/projects/$projectId" params={{ projectId: String(project.id) }} />}
    />
  )

  const deleteButton = (
    <ConfirmDialog
      title="Delete project?"
      description={`${project.title} is removed from the website, and its pending requests in Progetti are closed. This cannot be undone.`}
      confirmLabel="Delete project"
      onConfirm={onDelete}
      trigger={
        <IconButton
          label="Delete project"
          ariaLabel={`Delete ${project.title}`}
          icon={Trash2}
          tone="danger"
          disabled={moving}
        />
      }
    />
  )

  return (
    <div
      ref={ref}
      role={sortable ? "group" : undefined}
      aria-label={sortable ? project.title : undefined}
      aria-roledescription={sortable ? "sortable project" : undefined}
      className={cn(
        "group/project rounded-(--pn-r-5)",
        sortable && "cursor-grab select-none active:cursor-grabbing",
        (isDragging || isDropping) && "z-10 scale-[1.01] opacity-90 shadow-(--pn-shadow-float)"
      )}
    >
      <InlineEditCard
        className={cn(
          "relative transition-[border-color] duration-120",
          draggable && "shell:pl-8",
          sortable && "group-hover/project:border-(--pn-hover-line)"
        )}
        readOnly={!canWrite}
        editing={editing}
        onEdit={onEdit}
        onCancel={session?.onCancel ?? noop}
        onSave={session?.onSave ?? noop}
        dirty={session?.dirty ?? false}
        valid={session?.valid ?? false}
        saving={session?.saving ?? false}
        error={session?.error}
        message={session?.message}
        editLabel="Edit project"
        editAriaLabel={`Edit ${project.title}`}
        editDisabled={moving}
        handle={handle}
        leadingActions={
          <>
            {draft ? null : websiteButton}
            {draft ? null : linksButton}
            {moveMenu}
          </>
        }
        deleteAction={deleteButton}
        viewHeader={viewHeader}
        view={view}
        edit={edit}
      />
    </div>
  )
}

function noop() {}
