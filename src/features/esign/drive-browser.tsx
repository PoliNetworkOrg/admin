import { useServerFn } from "@tanstack/react-start"
import { ArrowUp, Check, ChevronRight, FileText, Folder, FolderPlus, House, LoaderCircle, X } from "lucide-react"
import { motion, useReducedMotion } from "motion/react"
import { Fragment, type ReactNode, useEffect, useId, useRef, useState } from "react"

import {
  buttonMotion,
  fieldControl,
  Hint,
  IconButton,
  InlineAlert,
  Menu,
  MenuContent,
  MenuItem,
  MenuTrigger,
  Sensitive,
  useUnlessPrivate,
} from "@/components/primitives"
import { floatingMotion, raisedSurface } from "@/components/primitives/motion"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { EsignDrive, EsignDriveItem, EsignDriveListing } from "@/lib/api/types"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

import { FieldError } from "./composer-fields"
import { folderNameError, MAX_FOLDER_NAME } from "./folder-name"
import { HiddenValues } from "./hidden-values"
import { createEsignDriveFolder, listEsignDrive } from "./requests.functions"

/** A folder in one of the shared drives: item IDs are only unique within their drive. */
export type DriveFolder = { driveId: string; id: string; path: string }

type DriveBrowserProps = {
  /** "file" picks a PDF, "folder" picks the open folder and can create folders in it. */
  mode: "file" | "folder"
  /** What the list holds, e.g. "Files"; the drive's name is added. */
  label: string
  /** The configured drives, at least one; a picker appears when there are several. */
  drives: EsignDrive[]
  /** The drive opened first, the first one by default. */
  initialDriveId?: string
  /** The folder opened first in the initial drive, its top folder by default; ignored when initialDriveId is not one of drives. */
  initialFolderId?: string
  /** A PDF, with the folder it is in. */
  onPickFile?: (item: EsignDriveItem, folder: DriveFolder) => void
  onPickFolder?: (folder: DriveFolder) => void
  /** The item being imported, shown with a spinner. */
  busyId?: string | null
  /** Inside a form whose primary action is elsewhere: "Save here" is an outline button. */
  embedded?: boolean
  /** Folder mode: a control at the start of the footer, before "Save here". */
  footerStart?: ReactNode
  className?: string
}

function sizeLabel(bytes: number | null) {
  if (bytes === null) return ""
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * Walks the association's shared drives (each below its configured root) to pick a PDF or a folder. The breadcrumb
 * starts at the drive's root, and nothing above it opens; in folder mode, "New folder" creates one in the open folder
 * and opens it.
 */
export function DriveBrowser({
  mode,
  label,
  drives,
  initialDriveId,
  initialFolderId,
  onPickFile,
  onPickFolder,
  busyId,
  embedded = false,
  footerStart,
  className,
}: DriveBrowserProps) {
  const unlessPrivate = useUnlessPrivate()
  const listFn = useServerFn(listEsignDrive)
  const createFn = useServerFn(createEsignDriveFolder)
  const initialDrive = drives.some((d) => d.id === initialDriveId)
  const [driveId, setDriveId] = useState(initialDrive ? initialDriveId : drives[0]?.id)
  const [folderId, setFolderId] = useState(initialDrive ? initialFolderId : undefined)
  /** The initial folder until a listing loads: if it was moved or deleted, the drive's top folder opens instead. */
  const initialFolder = useRef(folderId)
  const drive = drives.find((d) => d.id === driveId)
  const [listing, setListing] = useState<EsignDriveListing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  /** Bumped by "Try again", to list the same folder once more. */
  const [attempt, setAttempt] = useState(0)
  const root = useRef<HTMLDivElement>(null)
  /** A folder was opened from the browser: once it lists, the focus its row or "Up" held comes back in. */
  const navigated = useRef(false)
  /** A folder was just created and opened: once it lists, "Save here" takes the focus. */
  const focusSave = useRef(false)
  const [naming, setNaming] = useState(false)
  const newFolderButton = useRef<HTMLButtonElement>(null)
  /** Said to screen readers once a folder is created: the browser shows it by opening the folder. */
  const [announcement, setAnnouncement] = useState("")

  function openFolder(id: string | undefined) {
    navigated.current = true
    setNaming(false)
    setFolderId(id)
  }

  function startNaming() {
    setAnnouncement("")
    setNaming(true)
  }

  // The rows of the folder just left are gone, and "Up" is disabled at the top: whatever had the focus no longer
  // exists or can't hold it. The first row takes it, else "Up", else the list, unless it moved on meanwhile.
  useEffect(() => {
    if (!listing || !navigated.current) return
    navigated.current = false
    if (focusSave.current) {
      focusSave.current = false
      const save = root.current?.querySelector<HTMLElement>("[data-save]:not(:disabled)")
      if (save) return save.focus()
    }
    const active = document.activeElement
    const kept = active instanceof HTMLElement && active !== document.body && !active.matches(":disabled")
    if (kept) return
    const target =
      root.current?.querySelector<HTMLElement>("li button:not(:disabled)") ??
      root.current?.querySelector<HTMLElement>("[data-up]:not(:disabled)") ??
      root.current?.querySelector<HTMLElement>("ul")
    target?.focus()
  }, [listing])

  useEffect(() => {
    if (!driveId) return
    let cancelled = false
    setLoading(true)
    setError(null)
    // Loading ends in the same render as the listing arrives, so the focus moved then finds "Save here" enabled.
    listFn({ data: { driveId, folderId } })
      .then((result) => {
        if (cancelled) return
        initialFolder.current = undefined
        setListing(result)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        console.error(cause)
        if (cancelled) return
        if (folderId !== undefined && folderId === initialFolder.current) {
          initialFolder.current = undefined
          setFolderId(undefined)
          return
        }
        setError(cause instanceof Error ? cause.message : "Couldn't open the folder.")
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [driveId, folderId, attempt, listFn])

  const items = listing?.items.filter((item) => mode === "file" || item.kind === "folder") ?? []
  const here = listing && driveId ? { driveId, id: listing.folder.id, path: listing.path } : null
  const canCreate = mode === "folder" && here !== null && !loading && !error

  async function createFolder(name: string) {
    if (!here) return
    const created = await createFn({ data: { driveId: here.driveId, parentId: here.id, name } })
    setAnnouncement(`Folder ${created.name} created.`)
    focusSave.current = true
    openFolder(created.id)
  }

  return (
    <div
      ref={root}
      className={cn("flex min-h-0 flex-col overflow-hidden rounded-(--pn-r-4) border border-(--pn-line)", className)}
    >
      <div className="flex h-11 shrink-0 items-center gap-1 border-b border-(--pn-line) bg-(--pn-surface) pr-1 pl-1">
        {drives.length > 1 && (
          <Select
            items={drives.map((d) => ({ value: d.id, label: d.label }))}
            value={driveId}
            onValueChange={(value) => {
              if (value === null) return
              setListing(null)
              setNaming(false)
              setFolderId(undefined)
              setDriveId(value)
            }}
          >
            <SelectTrigger
              aria-label="Drive"
              className="h-8 max-w-[35%] min-w-0 shrink-0 border-(--pn-line-strong) bg-(--pn-muted) text-[13px] text-(--pn-fg)"
            >
              {/* The trigger lays its value out as a flex box, which can't end in an ellipsis: the name's span does. */}
              <SelectValue className="min-w-0">
                {(value: string) => <span className="truncate">{drives.find((d) => d.id === value)?.label}</span>}
              </SelectValue>
            </SelectTrigger>
            <SelectContent className={cn(raisedSurface, floatingMotion)}>
              {drives.map((d) => (
                <SelectItem key={d.id} value={d.id} className="h-9 text-[13px]">
                  {d.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <IconButton
          data-up
          label="Up one folder"
          icon={ArrowUp}
          disabled={!listing || listing.folder.isRoot}
          onClick={() => openFolder(listing?.folder.parentId ?? undefined)}
        />
        <Breadcrumb
          listing={listing}
          rootLabel={drive?.label ?? "OneDrive"}
          rootIcon={drives.length > 1}
          onOpen={openFolder}
        />
        {loading && listing && (
          <LoaderCircle aria-label="Loading" className="size-4 shrink-0 animate-spin text-(--pn-fg-muted)" />
        )}
        {mode === "folder" && (
          <IconButton
            ref={newFolderButton}
            label="New folder"
            ariaLabel={
              here
                ? `New folder in ${here.path === "" ? (drive?.label ?? "OneDrive") : unlessPrivate(here.path, "this folder")}`
                : undefined
            }
            icon={FolderPlus}
            disabled={!canCreate}
            aria-expanded={naming}
            onClick={startNaming}
          />
        )}
      </div>
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {error ? (
        <div className="flex flex-col items-start gap-2 bg-(--pn-surface) p-3">
          <InlineAlert className="self-stretch">{error}</InlineAlert>
          <Button variant="outline" size="sm" className={buttonMotion} onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </Button>
        </div>
      ) : !listing ? (
        <ListSkeleton />
      ) : (
        <ul
          aria-label={`${label} in ${drive?.label ?? "the drive"}`}
          aria-busy={loading || undefined}
          tabIndex={-1}
          className={cn(
            "min-h-0 flex-1 overflow-y-auto bg-(--pn-surface) py-1 outline-none transition-opacity duration-120",
            loading && "opacity-60"
          )}
        >
          {naming && here && (
            <NewFolderRow
              key={here.id}
              siblings={listing.items.map((item) => item.name)}
              onCreate={createFolder}
              onCancel={() => {
                setNaming(false)
                newFolderButton.current?.focus()
              }}
            />
          )}
          {items.length === 0 && !naming && (
            <li className="flex flex-col items-center gap-2 px-4 py-6 text-center text-[13px] text-(--pn-fg-muted)">
              {mode === "file" ? "No PDFs or folders here" : "No folders here"}
              {mode === "folder" && (
                <Button variant="ghost" size="sm" className={buttonMotion} disabled={!canCreate} onClick={startNaming}>
                  <FolderPlus aria-hidden className="size-4" />
                  New folder
                </Button>
              )}
            </li>
          )}
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                disabled={Boolean(busyId)}
                onClick={() => (item.kind === "folder" ? openFolder(item.id) : here && onPickFile?.(item, here))}
                className="flex h-11 w-full items-center gap-3 px-3 text-left text-[14px] transition-colors duration-120 hover:bg-(--pn-hover) focus-visible:outline-offset-[-2px] disabled:opacity-60"
              >
                {item.kind === "folder" ? (
                  <Folder aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
                ) : busyId === item.id ? (
                  <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin text-(--pn-accent)" />
                ) : (
                  <FileText aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
                )}
                <span className="min-w-0 flex-1 truncate">
                  <Sensitive>{item.name}</Sensitive>
                </span>
                {item.kind === "pdf" && (
                  <span className="shrink-0 text-[12px] text-(--pn-fg-muted) tabular-nums">
                    {item.modifiedAt ? formatDate(new Date(item.modifiedAt)) : ""} {sizeLabel(item.size)}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      {mode === "folder" && (
        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-(--pn-line) bg-(--pn-surface) p-2">
          {footerStart && <div className="mr-auto flex">{footerStart}</div>}
          <Button
            data-save
            size="sm"
            variant={embedded ? "outline" : "default"}
            className={buttonMotion}
            disabled={loading || !here || Boolean(error)}
            onClick={() => here && onPickFolder?.(here)}
          >
            Save here
          </Button>
        </div>
      )}
    </div>
  )
}

type Crumb = { id: string | undefined; name: string }

/**
 * Where the browser is, from the drive's root: every folder above opens with a click. Deep paths keep the root and the
 * open folder, the ones between in a menu, so the open folder keeps room in a narrow column.
 */
function Breadcrumb({
  listing,
  rootLabel,
  rootIcon,
  onOpen,
}: {
  listing: EsignDriveListing | null
  rootLabel: string
  /** The drive picker already names the drive: the root is a house. */
  rootIcon: boolean
  onOpen: (id: string | undefined) => void
}) {
  const trail = listing ? [...listing.ancestors, { id: listing.folder.id, name: listing.folder.name }] : []
  // The root opens without an ID, as the browser first does, so it is the same folder whatever its ID.
  const crumbs: Crumb[] = trail.map((c, at) => (at === 0 ? { id: undefined, name: rootLabel } : c))
  const hidden = crumbs.length > 3 ? crumbs.slice(1, -1) : []
  const shown: (Crumb | "more")[] = hidden.length > 0 ? [crumbs[0], "more", ...crumbs.slice(-1)] : crumbs
  const crumbClass = "h-9 min-w-0 truncate rounded-(--pn-r-2) px-1.5 text-[13px]"

  return (
    <nav aria-label="Folder path" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center">
        {shown.map((crumb, at) => {
          const last = at === shown.length - 1
          const isRoot = at === 0
          return (
            <Fragment key={crumb === "more" ? "more" : (crumb.id ?? "root")}>
              {at > 0 && (
                <li aria-hidden className="flex shrink-0 text-(--pn-fg-subtle)">
                  <ChevronRight className="size-3.5" />
                </li>
              )}
              <li
                className={cn(
                  "flex min-w-0",
                  (isRoot || crumb === "more") && "shrink-0",
                  !isRoot && crumb !== "more" && (last ? "min-w-16" : "min-w-10")
                )}
              >
                {crumb === "more" ? (
                  <Menu>
                    <Hint label="Show folders in between">
                      <MenuTrigger
                        render={
                          <button
                            type="button"
                            aria-label={`Show ${hidden.length} more folders`}
                            className={cn(
                              crumbClass,
                              buttonMotion,
                              "w-8 text-(--pn-fg-muted) hover:bg-(--pn-hover) hover:text-(--pn-fg)"
                            )}
                          />
                        }
                      >
                        …
                      </MenuTrigger>
                    </Hint>
                    <MenuContent align="start" className="max-w-72">
                      {hidden.map((h) => (
                        <MenuItem key={h.id} onClick={() => onOpen(h.id)}>
                          <Folder aria-hidden className="size-4 shrink-0" />
                          <span className="min-w-0 truncate">
                            <Sensitive>{h.name}</Sensitive>
                          </span>
                        </MenuItem>
                      ))}
                    </MenuContent>
                  </Menu>
                ) : last ? (
                  <span
                    aria-current="location"
                    className={cn(crumbClass, "flex items-center gap-1.5 font-medium text-(--pn-fg)")}
                  >
                    {isRoot && rootIcon ? (
                      <RootGlyph label={crumb.name} />
                    ) : (
                      <span className="truncate">{isRoot ? crumb.name : <Sensitive>{crumb.name}</Sensitive>}</span>
                    )}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpen(crumb.id)}
                    aria-label={isRoot && rootIcon ? `Top folder of ${crumb.name}` : undefined}
                    className={cn(
                      crumbClass,
                      "max-w-40 text-(--pn-fg-muted) transition-colors duration-120 hover:bg-(--pn-hover) hover:text-(--pn-fg)"
                    )}
                  >
                    {isRoot && rootIcon ? (
                      <House aria-hidden className="size-4" />
                    ) : isRoot ? (
                      crumb.name
                    ) : (
                      <Sensitive>{crumb.name}</Sensitive>
                    )}
                  </button>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}

function RootGlyph({ label }: { label: string }) {
  return (
    <>
      <House aria-hidden className="size-4 shrink-0" />
      <span className="sr-only">Top folder of {label}</span>
    </>
  )
}

/** The name of a new folder, typed in place at the top of the list. Enter creates it, Escape closes the row. */
function NewFolderRow({
  siblings,
  onCreate,
  onCancel,
}: {
  siblings: string[]
  onCreate: (name: string) => Promise<void>
  onCancel: () => void
}) {
  const inputId = useId()
  const errorId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [name, setName] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    input.current?.focus()
  }, [])

  async function submit() {
    if (pending) return
    const invalid = folderNameError(name, siblings)
    setProblem(invalid)
    if (invalid) return input.current?.focus()
    setPending(true)
    try {
      await onCreate(name.trim())
    } catch (error) {
      console.error(error)
      setProblem(error instanceof Error ? error.message : "Couldn't create the folder.")
      setPending(false)
      input.current?.focus()
    }
  }

  return (
    <li className="flex flex-col gap-1 px-3 py-1.5">
      <div className="flex items-center gap-2">
        <FolderPlus aria-hidden className="size-4 shrink-0 text-(--pn-fg-muted)" />
        <Input
          ref={input}
          id={inputId}
          aria-label="New folder name"
          placeholder="Folder name"
          className={cn(fieldControl, "h-9 flex-1")}
          value={name}
          maxLength={MAX_FOLDER_NAME}
          spellCheck={false}
          autoComplete="off"
          readOnly={pending}
          aria-invalid={problem ? true : undefined}
          aria-describedby={problem ? errorId : undefined}
          onChange={(event) => setName(event.target.value)}
          // Checked again on leaving only once a check failed, never while typing.
          onBlur={() => problem && !pending && setProblem(folderNameError(name, siblings))}
          onKeyDown={(event) => {
            // The composer's Enter never submits the request: here it creates the folder, and Escape stays in the row.
            if (event.key === "Enter" && !event.metaKey && !event.ctrlKey) {
              event.preventDefault()
              event.stopPropagation()
              void submit()
            } else if (event.key === "Escape") {
              event.preventDefault()
              event.stopPropagation()
              onCancel()
            }
          }}
        />
        <IconButton label="Create folder" icon={Check} pending={pending} onClick={() => void submit()} />
        <IconButton label="Cancel" icon={X} disabled={pending} onClick={onCancel} />
      </div>
      {problem && (
        <div className="pl-6">
          <FieldError id={errorId}>
            <HiddenValues text={problem} values={[name.trim()]} />
          </FieldError>
        </div>
      )}
    </li>
  )
}

const skeletonWidths = ["w-2/5", "w-1/3", "w-1/2"]

/** The first listing of a drive: three rows that pulse; static under reduced motion. */
function ListSkeleton() {
  const reduceMotion = useReducedMotion()
  return (
    <div role="status" aria-busy="true" className="min-h-0 flex-1 bg-(--pn-surface) py-1">
      <span className="sr-only">Loading folder…</span>
      <motion.div
        aria-hidden
        animate={reduceMotion ? undefined : { opacity: [1, 0.6, 1] }}
        transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity }}
      >
        {skeletonWidths.map((width) => (
          <div key={width} className="flex h-11 items-center gap-3 px-3">
            <div className="size-4 shrink-0 rounded-(--pn-r-2) bg-(--pn-muted)" />
            <div className={cn("h-3 rounded-(--pn-r-2) bg-(--pn-muted)", width)} />
          </div>
        ))}
      </motion.div>
    </div>
  )
}
