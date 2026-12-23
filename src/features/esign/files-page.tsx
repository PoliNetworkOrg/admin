import { Link, useNavigate, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Download, ExternalLink, FileCheck2, FolderOpen, Trash2 } from "lucide-react"
import { useDeferredValue, useMemo, useState } from "react"

import {
  AvatarGroup,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  FormDialog,
  Hint,
  IconButton,
  RadioCard,
  RadioCardGroup,
  Sensitive,
  StatusBadge,
  useFocusAfterRemoval,
  useUnlessPrivate,
} from "@/components/primitives"
import { SegmentedControl } from "@/components/primitives/segmented-control"
import { appToast, Count, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import type { EsignFileLocation, EsignRequest } from "@/lib/api/types"
import { errorHasCode } from "@/lib/errors"
import { formatDate, pluralize } from "@/lib/format"

import { getEsignSignedPdf } from "./esign.functions"
import { deleteEsignFile, deleteEsignRequest, locateEsignFile } from "./requests.functions"
import {
  byCompletion,
  type DeleteChoice,
  driveOptions,
  inPeriod,
  isInDrive,
  type Period,
  savedPath,
  savedState,
  searchText,
} from "./signed-files"

const SCOPE_ITEMS: { value: "mine" | "all"; label: string }[] = [
  { value: "mine", label: "Mine" },
  { value: "all", label: "Everyone" },
]

const PERIOD_ITEMS: { value: Period; label: string }[] = [
  { value: "all", label: "Any time" },
  { value: "30d", label: "Last 30 days" },
  { value: "year", label: "This year" },
]

/** How long OneDrive for Business and SharePoint keep a deleted file in their recycle bins. */
const RECYCLE_DAYS = 93

function downloadBase64(base64: string, fileName: string) {
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "OneDrive · Segreteria", or OneDrive when the drive is no longer configured. */
function driveName(file: EsignRequest) {
  return file.outputDriveLabel ?? "OneDrive"
}

/** Where the signed PDF is: the drive and path, or that it stays in the dashboard. */
function whereText(file: EsignRequest) {
  const path = savedPath(file)
  if (!path) return "Kept in the dashboard only"
  return (
    <>
      {driveName(file)} › <Sensitive>{path}</Sensitive>
    </>
  )
}

/** The sentence for a file the drive no longer has where the dashboard saved it. */
function notThereText(where: Exclude<EsignFileLocation, { status: "found" }>) {
  return where.status === "deleted"
    ? `The file was deleted from ${where.driveLabel}.`
    : `The file is no longer in ${where.driveLabel}'s shared folder: it was moved out of it or deleted there.`
}

/**
 * Signed files: every completed request's signed PDF and where it was saved, with Download, Show in folder, Open in
 * OneDrive and Delete. A list of its own beside Requests, because it is about the files: their place in OneDrive or
 * SharePoint and what happens to them there, not who still has to sign.
 */
export function EsignFilesPage({
  files,
  scope,
  period,
  drive,
  onSearchChange,
}: {
  files: EsignRequest[]
  scope: "mine" | "all"
  period: Period
  drive: string | null
  onSearchChange: (change: { scope?: "mine" | "all"; period?: Period; drive?: string | null }) => void
}) {
  const canManage = useCan("esign:requests:manage")
  const router = useRouter()
  const navigate = useNavigate()
  const unlessPrivate = useUnlessPrivate()
  const contentFn = useServerFn(getEsignSignedPdf)
  const locateFn = useServerFn(locateEsignFile)
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query.trim().toLocaleLowerCase())
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [downloading, setDownloading] = useState<string | null>(null)
  const [locating, setLocating] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<{ file: EsignRequest; open: boolean; key: number } | null>(null)
  const focus = useFocusAfterRemoval<HTMLDivElement>("tbody tr")

  const sorted = useMemo(() => [...files].sort(byCompletion), [files])
  const drives = useMemo(() => driveOptions(sorted), [sorted])
  const visible = useMemo(() => {
    const now = new Date()
    return sorted.filter(
      (file) =>
        inPeriod(file, period, now) &&
        (drive === null || file.output?.driveId === drive) &&
        (deferred === "" || searchText(file).includes(deferred))
    )
  }, [sorted, period, drive, deferred])
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)))
  const rows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const narrowed = visible.length !== files.length

  async function download(file: EsignRequest) {
    setDownloading(file.id)
    try {
      const content = await contentFn({ data: { id: file.id } })
      downloadBase64(content.base64, content.fileName)
    } catch (error) {
      console.error(error)
      appToast.error(error instanceof Error ? error.message : "The PDF couldn't be downloaded.")
    } finally {
      setDownloading(null)
    }
  }

  /**
   * Opens the file's folder, or the file, in OneDrive or SharePoint where it is now: the drive keeps a file's id when
   * someone moves or renames it, so the page asks the drive first. The tab opens in the click, so the browser lets it
   * through, and follows once the drive answered.
   */
  async function openInDrive(file: EsignRequest, target: "folder" | "file") {
    const tab = window.open("", "_blank")
    if (tab) tab.opener = null
    setLocating(file.id)
    try {
      const where = await locateFn({ data: { id: file.id } })
      if (where.status !== "found") {
        tab?.close()
        appToast.warning(notThereText(where))
        if (where.status === "deleted") await router.invalidate({ sync: true })
        return
      }
      const url = target === "folder" ? where.folder.webUrl : where.file.webUrl
      if (!url) {
        tab?.close()
        appToast.error(`${where.driveLabel} gave no web address for this ${target}.`)
        return
      }
      if (tab) tab.location.href = url
      else window.open(url, "_blank", "noopener,noreferrer")
    } catch (error) {
      console.error(error)
      tab?.close()
      appToast.error(error instanceof Error ? error.message : `${driveName(file)} couldn't be reached. Try again.`)
    } finally {
      setLocating(null)
    }
  }

  const columns: DataTableColumn<EsignRequest>[] = [
    {
      id: "title",
      label: "Document",
      fill: true,
      mobile: "main",
      cell: (file) => (
        <span className="flex min-w-0 flex-col">
          {/* Cut on one line in the table; the phone's card wraps them, as it has no tooltip to read the rest. */}
          <span className="truncate font-medium max-shell:whitespace-normal">
            <Sensitive>{file.title}</Sensitive>
          </span>
          <Hint label={whereText(file)} overflowOnly>
            <span className="truncate text-xs text-(--pn-fg-muted) max-shell:whitespace-normal max-shell:[overflow-wrap:anywhere]">
              {whereText(file)}
            </span>
          </Hint>
        </span>
      ),
    },
    {
      id: "saved",
      label: "Saved",
      width: 140,
      mobile: "end",
      cell: (file) => {
        const state = savedState(file)
        const detail = file.delivery?.status === "failed" ? file.delivery.error : null
        const badge = <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
        return detail ? <Hint label={detail}>{badge}</Hint> : badge
      },
    },
    {
      id: "signers",
      label: "Signed by",
      width: 160,
      priority: 1,
      cell: (file) => (
        <AvatarGroup
          people={file.signers.map((s) => ({ id: s.id, name: s.name }))}
          max={4}
          listLabel={`Signers of ${unlessPrivate(file.title, "the document")}`}
        />
      ),
    },
    {
      id: "completed",
      label: "Signed on",
      width: 130,
      priority: 2,
      cell: (file) =>
        file.completedAt ? (
          <span className="tabular-nums whitespace-nowrap">{formatDate(new Date(file.completedAt))}</span>
        ) : null,
    },
  ]

  const filtered = deferred !== "" || period !== "all" || drive !== null

  return (
    <>
      <PageBar
        description={
          files.length ? pluralize(files.length, "signed file") : "PDFs signed by everyone, and where they were saved"
        }
        left={
          files.length > 0 || canManage ? (
            <Toolbar
              lead={
                canManage ? (
                  <SegmentedControl
                    label="Whose files"
                    items={SCOPE_ITEMS}
                    value={scope}
                    onValueChange={(value) => onSearchChange({ scope: value, drive: null })}
                  />
                ) : undefined
              }
              search={
                files.length > 0
                  ? {
                      value: query,
                      onChange: (value) => {
                        setQuery(value)
                        setPage(1)
                      },
                    }
                  : undefined
              }
              filters={
                files.length > 0 ? (
                  <>
                    <SegmentedControl
                      label="Signed"
                      items={PERIOD_ITEMS}
                      value={period}
                      onValueChange={(next) => {
                        setPage(1)
                        onSearchChange({ period: next })
                      }}
                    />
                    {drives.length > 1 && (
                      <FilterMenu
                        label="Drive"
                        allLabel="All drives"
                        options={drives}
                        value={drive}
                        onChange={(next) => {
                          setPage(1)
                          onSearchChange({ drive: next })
                        }}
                      />
                    )}
                  </>
                ) : undefined
              }
              count={narrowed ? <Count value={visible.length} total={files.length} noun="file" /> : undefined}
            />
          ) : undefined
        }
      />
      <PageContent>
        <div ref={focus.surfaceRef} tabIndex={-1} className="outline-none">
          <DataTable
            label="Signed files"
            columns={columns}
            rows={rows}
            getRowId={(file) => file.id}
            rowHref={(file) => `/dashboard/esign/requests/${file.id}`}
            rowLabel={(file) => unlessPrivate(file.title, "Signed file")}
            onRowClick={(file) =>
              void navigate({ to: "/dashboard/esign/requests/$requestId", params: { requestId: file.id } })
            }
            actions={(file) => {
              const inDrive = canManage && isInDrive(file)
              return (
                <>
                  <IconButton
                    label="Download PDF"
                    ariaLabel={`Download ${unlessPrivate(file.title, "the PDF")}`}
                    icon={Download}
                    pending={downloading === file.id}
                    onClick={() => void download(file)}
                  />
                  {inDrive ? (
                    <>
                      <IconButton
                        label="Show in folder"
                        ariaLabel={`Show ${unlessPrivate(file.title, "the file")} in its ${driveName(file)} folder`}
                        icon={FolderOpen}
                        disabled={locating === file.id}
                        onClick={() => void openInDrive(file, "folder")}
                      />
                      <IconButton
                        label={`Open in ${driveName(file)}`}
                        ariaLabel={`Open ${unlessPrivate(file.title, "the file")} in ${driveName(file)}`}
                        icon={ExternalLink}
                        disabled={locating === file.id}
                        onClick={() => void openInDrive(file, "file")}
                      />
                    </>
                  ) : (
                    canManage && <span aria-hidden className="w-[74px] shrink-0 max-shell:hidden" />
                  )}
                  {canManage && file.delivery?.status !== "pending" && (
                    <IconButton
                      label="Delete…"
                      ariaLabel={`Delete ${unlessPrivate(file.title, "the file")}`}
                      icon={Trash2}
                      tone="danger"
                      onClick={(event) => {
                        focus.capture(event.currentTarget)
                        setDeleting((current) => ({ file, open: true, key: (current?.key ?? 0) + 1 }))
                      }}
                    />
                  )}
                </>
              )
            }}
            actionsWidth={canManage ? 200 : 68}
            pagination={{
              page: currentPage,
              pageSize,
              total: visible.length,
              onPage: setPage,
              onPageSize: (size) => {
                setPageSize(size)
                setPage(1)
              },
            }}
            empty={
              files.length === 0 ? (
                <EmptyState
                  icon={FileCheck2}
                  title="No signed files yet"
                  text="When everyone has signed a request, its PDF shows up here with the folder it was saved to."
                  action={
                    <Button variant="outline" nativeButton={false} render={<Link to="/dashboard/esign/requests" />}>
                      Go to Requests
                    </Button>
                  }
                />
              ) : (
                <EmptyState
                  icon={FileCheck2}
                  title="No signed files match"
                  text="Try another search, period or drive."
                  action={
                    filtered ? (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setQuery("")
                          setPage(1)
                          onSearchChange({ period: "all", drive: null })
                        }}
                      >
                        Clear filters
                      </Button>
                    ) : undefined
                  }
                />
              )
            }
          />
        </div>
      </PageContent>

      {deleting && (
        <DeleteSignedFileDialog
          key={deleting.key}
          file={deleting.file}
          open={deleting.open}
          onOpenChange={(open) => setDeleting((current) => current && { ...current, open })}
          finalFocus={focus.target}
        />
      )}
    </>
  )
}

/**
 * Delete, said in full: the copy in OneDrive or SharePoint goes to the drive's recycle bin (recoverable), the request
 * in the dashboard is deleted for good, or both. Only what exists is offered.
 */
function DeleteSignedFileDialog({
  file,
  open,
  onOpenChange,
  finalFocus,
}: {
  file: EsignRequest
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLElement | null
}) {
  const router = useRouter()
  const deleteFileFn = useServerFn(deleteEsignFile)
  const deleteRequestFn = useServerFn(deleteEsignRequest)
  const inDrive = isInDrive(file)
  const [choice, setChoice] = useState<DeleteChoice>(inDrive ? "file" : "request")
  const [error, setError] = useState<string | null>(null)
  const drive = driveName(file)
  const path = savedPath(file)
  const effective: DeleteChoice = inDrive ? choice : "request"

  async function refresh() {
    try {
      await router.invalidate({ sync: true })
    } catch (caught) {
      console.error(caught)
    }
  }

  async function submit() {
    setError(null)
    if (effective !== "request") {
      const { alreadyGone } = await deleteFileFn({ data: { id: file.id } })
      if (effective === "file") {
        await refresh()
        onOpenChange(false)
        appToast.success(
          alreadyGone
            ? `The file was already gone from ${drive}.`
            : `Moved to ${drive}'s recycle bin. You can restore it from there.`
        )
        return
      }
    }
    try {
      await deleteRequestFn({ data: { id: file.id } })
    } catch (caught) {
      console.error(caught)
      // Already gone: the outcome the user asked for.
      if (!errorHasCode(caught, "NOT_FOUND")) {
        if (effective === "both") {
          // The file is gone already: what is left to do is the request.
          await refresh()
          setChoice("request")
          setError(
            `The file was moved to ${drive}'s recycle bin, but the request couldn't be deleted: ${caught instanceof Error ? caught.message : "try again"}.`
          )
          return
        }
        throw caught
      }
    }
    await refresh()
    onOpenChange(false)
    appToast.success(effective === "both" ? "File and request deleted." : "Request deleted.")
  }

  const submitLabel = { file: `Delete from ${drive}`, request: "Delete request", both: "Delete both" }[effective]
  const requestText = `The request, its activity and every version of the PDF are deleted from the dashboard for good.`

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Delete signed file?"
      description={<Sensitive>{file.title}</Sensitive>}
      noun="deletion"
      dirty={false}
      submitLabel={submitLabel}
      onSubmit={submit}
      error={error ?? undefined}
      tone="danger"
      icon={Trash2}
      finalFocus={finalFocus}
    >
      {inDrive ? (
        <RadioCardGroup label="What to delete" value={choice} onValueChange={setChoice}>
          <RadioCard
            value="file"
            label={`From ${drive} only`}
            description={
              <>
                <Sensitive>{path}</Sensitive> moves to the drive's recycle bin, where it can be restored for{" "}
                {RECYCLE_DAYS} days. The request and its signed PDF stay here.
              </>
            }
          />
          <RadioCard
            value="request"
            label="From the dashboard only"
            description={
              <>
                {requestText} <Sensitive>{path}</Sensitive> stays in {drive}.
              </>
            }
          />
          <RadioCard
            value="both"
            label="From both"
            description={
              <>
                <Sensitive>{path}</Sensitive> moves to the recycle bin, and the request is deleted from the dashboard
                for good.
              </>
            }
          />
        </RadioCardGroup>
      ) : (
        <p className="text-[14px] leading-5 text-pretty text-(--pn-fg-muted)">
          {requestText}{" "}
          {file.delivery?.fileDeleted
            ? `The copy in ${drive} was already deleted.`
            : file.output
              ? "There is no saved copy in OneDrive."
              : "It was never saved to OneDrive: download the PDF first if you need it."}
        </p>
      )}
    </FormDialog>
  )
}
