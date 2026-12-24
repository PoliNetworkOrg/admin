import { getRouteApi } from "@tanstack/react-router"
import { Check, ClipboardList, Mail } from "lucide-react"
import { useState } from "react"

import {
  buttonMotion,
  DataTable,
  type DataTableColumn,
  EmptyState,
  FilterMenu,
  Sensitive,
} from "@/components/primitives"
import { appToast, PageBar, PageContent, Toolbar, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { ProjectContactsDialog } from "./project-contacts"
import { formatDate, RequestStatusBadge } from "./project-portal-ui"
import {
  PROJECT_REQUEST_KINDS,
  PROJECT_REQUEST_STATUSES,
  type ProjectRequestKind,
  type ProjectRequestStatus,
  type ProjectReviewItem,
  type ProjectSupportContacts,
} from "./project-portal.types"
import { requestKindLabel, requestStatusLabel } from "./project-request-labels"

const requestsRoute = getRouteApi("/dashboard/projects/requests/")
/** Drafts are their requester's own: the queue never lists them. */
const QUEUE_STATUSES = PROJECT_REQUEST_STATUSES.filter((status) => status !== "draft")
/** The project a request is about: a new project's proposed title, else the project's own. */
const projectOf = (request: ProjectReviewItem) =>
  request.kind === "creation"
    ? (request.proposedTitle ?? "Nuovo progetto")
    : (request.projectTitle ?? request.proposedTitle ?? "Progetto eliminato")

/** The IT Lead's queue: claims, new projects and proposed changes, those waiting first. */
export function ProjectRequestsPage({
  requests,
  contacts,
}: {
  requests: ProjectReviewItem[]
  /** Null when they could not be read: the editor does not open, lest it save over them. */
  contacts: ProjectSupportContacts | null
}) {
  const canReview = useCan("projects:review")
  const { kind, status } = requestsRoute.useSearch()
  const navigate = requestsRoute.useNavigate()
  const [query, setQuery] = useState("")
  const [editingContacts, setEditingContacts] = useState(false)
  const needle = query.trim().toLocaleLowerCase("it")
  const rows = requests.filter(
    (request) =>
      projectOf(request).toLocaleLowerCase("it").includes(needle) ||
      request.requester.name.toLocaleLowerCase("it").includes(needle)
  )
  const waiting = requests.filter((request) => request.status === "submitted").length
  const columns: DataTableColumn<ProjectReviewItem>[] = [
    {
      id: "project",
      label: "Progetto",
      fill: true,
      mobile: "main",
      cell: (request) => <span className="truncate font-medium">{projectOf(request)}</span>,
    },
    {
      id: "request",
      label: "Richiesta",
      mobile: "meta",
      minWidth: 220,
      cell: (request) => (
        <span className="flex min-w-0 flex-col">
          <span className="truncate">{requestKindLabel[request.kind]}</span>
          <span className="truncate text-xs text-(--pn-fg-muted)">
            <Sensitive>{request.requester.name}</Sensitive>
          </span>
        </span>
      ),
    },
    {
      id: "date",
      label: "Inviata",
      priority: 1,
      minWidth: 120,
      className: "w-px whitespace-nowrap",
      cell: (request) => formatDate(request.submittedAt ?? request.createdAt),
    },
    {
      id: "status",
      label: "Stato",
      mobile: "end",
      minWidth: 140,
      className: "w-px whitespace-nowrap",
      cell: (request) => <RequestStatusBadge status={request.status} className="shell:w-full" />,
    },
  ]
  return (
    <>
      <PageBar
        title="Richieste"
        description={
          waiting
            ? `${waiting === 1 ? "1 richiesta attende" : `${waiting} richieste attendono`} una decisione.`
            : "Valuta chi chiede di gestire un progetto, i nuovi progetti e le modifiche proposte dagli owner."
        }
        left={
          <Toolbar
            filters={
              <>
                <FilterMenu<ProjectRequestKind>
                  label="Tipo"
                  allLabel="Tutti"
                  value={kind ?? null}
                  onChange={(next) => void navigate({ search: (prev) => ({ ...prev, kind: next ?? undefined }) })}
                  options={PROJECT_REQUEST_KINDS.map((value) => ({ value, label: requestKindLabel[value] }))}
                />
                <FilterMenu<ProjectRequestStatus>
                  label="Stato"
                  allLabel="Tutti"
                  value={status ?? null}
                  onChange={(next) => void navigate({ search: (prev) => ({ ...prev, status: next ?? undefined }) })}
                  options={QUEUE_STATUSES.map((value) => ({ value, label: requestStatusLabel[value] }))}
                />
              </>
            }
            search={{
              value: query,
              onChange: setQuery,
              className: "max-w-none",
              placeholder: "Cerca per progetto o persona…",
            }}
          />
        }
        right={
          canReview ? (
            <Button
              variant="outline"
              className={buttonMotion}
              onClick={() =>
                contacts
                  ? setEditingContacts(true)
                  : appToast.error("Impossibile leggere i recapiti salvati. Ricarica la pagina e riprova.")
              }
            >
              <Mail data-icon="inline-start" aria-hidden />
              Recapiti
            </Button>
          ) : undefined
        }
      />
      <PageContent width="wide">
        {rows.length ? (
          <DataTable
            label="Richieste"
            locale="it"
            columns={columns}
            rows={rows}
            getRowId={(request) => request.id}
            rowHref={(request) => `/dashboard/projects/requests/${request.id}`}
            rowLabel={(request) => `${requestKindLabel[request.kind]} · ${projectOf(request)}`}
            empty={null}
          />
        ) : needle ? (
          <p className="text-sm text-(--pn-fg-muted)">
            Nessun risultato per «<Sensitive>{query.trim()}</Sensitive>».
          </p>
        ) : (
          <EmptyState
            icon={status === "submitted" ? Check : ClipboardList}
            title={status === "submitted" ? "Nessuna richiesta in attesa" : "Nessuna richiesta"}
            text={
              kind || status
                ? "Nessuna richiesta corrisponde ai filtri."
                : "Le richieste di gestione, i nuovi progetti e le modifiche proposte compariranno qui."
            }
          />
        )}
        {editingContacts && contacts && (
          <ProjectContactsDialog contacts={contacts} onClose={() => setEditingContacts(false)} />
        )}
      </PageContent>
    </>
  )
}
