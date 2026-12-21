import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { RotateCw, Undo2 } from "lucide-react"
import { type ReactNode, useState } from "react"

import { buttonMotion, ConfirmDialog, InlineAlert, type KeyValueItem, type StatusTone } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Button } from "@/components/ui/button"

import { mailtoHref, whatsappHref } from "../association-portal/portal-contacts"
import { PortalBadge } from "../association-portal/portal-ui"
import { WebLogo } from "../web/logo-upload"
import type {
  PROJECT_RESOURCE_KINDS,
  ProjectOwnerSource,
  ProjectRequestKind,
  ProjectRequestStatus,
  ProjectVerification,
} from "./project-portal.contract"
import { withdrawProjectRequest } from "./project-portal.functions"

export const muted = "text-sm text-(--pn-fg-muted)"
export const panelClass = "rounded-xl border border-(--pn-line) bg-(--pn-surface) p-5 space-y-4"

export const requestKindLabel = {
  claim: "Richiesta di gestione",
  creation: "Nuovo progetto",
  change: "Modifica del progetto",
} satisfies Record<ProjectRequestKind, string>

export const requestStatusLabel = {
  draft: "Bozza",
  submitted: "In attesa",
  approved: "Approvata",
  rejected: "Rifiutata",
  withdrawn: "Ritirata",
  closed: "Chiusa",
} satisfies Record<ProjectRequestStatus, string>

const requestTone = {
  draft: "neutral",
  submitted: "brand",
  approved: "success",
  rejected: "danger",
  withdrawn: "neutral",
  closed: "neutral",
} satisfies Record<ProjectRequestStatus, StatusTone>

/** What a link of a project is, in the portal's Italian. */
export const resourceKindLabel = {
  web: "Sito web",
  telegram: "Telegram",
  windows: "Windows",
  macos: "macOS",
  linux: "Linux",
  android: "Android",
  ios: "iOS",
  source: "Codice sorgente",
} satisfies Record<(typeof PROJECT_RESOURCE_KINDS)[number], string>

/** A request's title: its kind and the project it is about, or the one it proposes. */
export function requestTitle(request: {
  kind: ProjectRequestKind
  projectTitle: string | null
  proposedTitle: string | null
}) {
  const title =
    request.kind === "creation"
      ? (request.proposedTitle ?? "Nuovo progetto")
      : (request.projectTitle ?? request.proposedTitle ?? "Progetto eliminato")
  return `${requestKindLabel[request.kind]} · ${title}`
}

/** How someone became an owner. */
export const ownerSourceLabel = {
  claim: "Richiesta approvata",
  creation: "Ha proposto il progetto",
  operator: "Aggiunto dall’IT Lead",
  invite: "Invito accettato",
} satisfies Record<ProjectOwnerSource, string>

export function RequestStatusBadge({ status, className }: { status: ProjectRequestStatus; className?: string }) {
  return (
    <PortalBadge tone={requestTone[status]} className={className}>
      {requestStatusLabel[status]}
    </PortalBadge>
  )
}

export function ProjectMark({ title, logo, className }: { title: string; logo: string | null; className?: string }) {
  return <WebLogo src={logo} name={title} fallback="PR" className={className ?? "size-10 rounded-lg"} />
}

const dateFormat = new Intl.DateTimeFormat("it-IT", { dateStyle: "medium", timeZone: "Europe/Rome" })
export const formatDate = (value: string) => dateFormat.format(new Date(value))

/** What a requester writes to PoliNetwork's Recapiti about a project: a claim, or a new project. */
export const claimMessage = (projectTitle: string, kind: ProjectRequestKind = "claim") =>
  kind === "creation"
    ? {
        subject: `Proposta del nuovo progetto ${projectTitle}`,
        text: `Ciao PoliNetwork, ho proposto il nuovo progetto ${projectTitle} nel portale Progetti.`,
      }
    : {
        subject: `Richiesta di gestione di ${projectTitle}`,
        text: `Ciao PoliNetwork, ho chiesto di gestire il progetto ${projectTitle} nel portale Progetti.`,
      }

/**
 * How the requester proves the project is theirs, as rows of a `KeyValueList`. `writeLink`: the requester's own open
 * request, so a message not sent yet can still be written from here.
 */
export function verificationItems(
  verification: ProjectVerification | null,
  projectTitle: string,
  writeLink: boolean,
  kind: ProjectRequestKind = "claim"
): KeyValueItem[] {
  if (!verification) return []
  switch (verification.method) {
    case "email":
      return [
        {
          key: "Email indicata",
          value: (
            <a className="break-all underline" href={`mailto:${encodeURIComponent(verification.email)}`}>
              {verification.email}
            </a>
          ),
        },
      ]
    case "phone":
      return [
        {
          key: "Telefono indicato",
          value: (
            <a className="break-all underline" href={`tel:${verification.phone.replace(/[^+\d]/g, "")}`}>
              {verification.phone}
            </a>
          ),
        },
      ]
    case "message": {
      const message = claimMessage(projectTitle, kind)
      const label: ReactNode = writeLink ? (
        <a
          className="break-all underline"
          href={
            verification.channel === "email"
              ? mailtoHref(verification.to, message.subject)
              : whatsappHref(verification.to, message.text)
          }
          {...(verification.channel === "whatsapp" && { target: "_blank", rel: "noreferrer" })}
        >
          {verification.channel === "email"
            ? `Scrivi a ${verification.to}`
            : `Scrivi su WhatsApp al ${verification.to}`}
        </a>
      ) : verification.channel === "email" ? (
        <span className="break-all">Email a {verification.to}</span>
      ) : (
        `Messaggio WhatsApp al ${verification.to}`
      )
      return [{ key: "Verifica", value: label }]
    }
  }
}

/** What taking a request back does, by kind and status (the backend's `withdraw`). */
function withdrawCopy(kind: ProjectRequestKind, status: ProjectRequestStatus, title: string) {
  if (kind === "change" && status === "submitted")
    return {
      label: "Ritira",
      title: "Ritirare la proposta?",
      description:
        "Torna in bozza: potrai modificarla e inviarla di nuovo. Il sito continua a mostrare la versione pubblicata.",
      done: "Proposta ritirata: è di nuovo una bozza.",
    }
  if (kind === "change")
    return {
      label: "Scarta la bozza",
      title: "Scartare la bozza?",
      description: `Le modifiche a ${title} non inviate vanno perse, anche per gli altri owner.`,
      done: "Bozza scartata.",
    }
  if (kind === "creation" && status === "draft")
    return {
      label: "Scarta la bozza",
      title: "Scartare la bozza?",
      description: `La proposta di ${title} va persa. Potrai proporre di nuovo il progetto.`,
      done: "Bozza scartata.",
    }
  if (kind === "creation")
    return {
      label: "Ritira la proposta",
      title: "Ritirare la proposta?",
      description: `L’IT Lead non la valuterà più. Potrai proporre di nuovo ${title}.`,
      done: "Proposta ritirata.",
    }
  return {
    label: "Ritira la richiesta",
    title: "Ritirare la richiesta?",
    description: `L’IT Lead non la valuterà più. Per gestire ${title} potrai inviarne una nuova.`,
    done: "Richiesta ritirata.",
  }
}

/**
 * «Ritira»: takes a request back one step. A claim or a new project is withdrawn, a change waiting for the IT Lead goes
 * back to a draft, and a draft is discarded.
 */
export function WithdrawRequestButton({
  request,
  projectTitle,
  variant = "outline",
  onDone,
}: {
  request: { id: string; revision: number; kind: ProjectRequestKind; status: ProjectRequestStatus }
  projectTitle: string
  variant?: "outline" | "ghost"
  /** Instead of reloading the page, e.g. to leave a page about the request. */
  onDone?: () => Promise<void>
}) {
  const router = useRouter()
  const withdraw = useServerFn(withdrawProjectRequest)
  const [open, setOpen] = useState(false)
  const copy = withdrawCopy(request.kind, request.status, projectTitle)
  return (
    <>
      <Button variant={variant} className={buttonMotion} onClick={() => setOpen(true)}>
        <Undo2 data-icon="inline-start" aria-hidden />
        {copy.label}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.title}
        description={copy.description}
        confirmLabel={copy.label}
        cancelLabel="Annulla"
        onConfirm={async () => {
          await withdraw({ data: { id: request.id, revision: request.revision } })
          try {
            await (onDone ? onDone() : router.invalidate({ sync: true }))
          } catch (error) {
            console.error(error)
            appToast.warning(`${copy.done} Non è stato possibile aggiornare la pagina: ricaricala.`)
            return
          }
          appToast.success(copy.done)
        }}
      />
    </>
  )
}

/**
 * A request changed by someone else since the page read it: say so and reload on request. `unsaved`: the page holds
 * edits the reload loses.
 */
export function StaleNotice({ onReload, unsaved = false }: { onReload: () => Promise<void>; unsaved?: boolean }) {
  const [reloading, setReloading] = useState(false)
  return (
    <InlineAlert
      tone="warning"
      action={
        <Button
          size="sm"
          variant="outline"
          className={buttonMotion}
          disabled={reloading}
          onClick={async () => {
            setReloading(true)
            try {
              await onReload()
            } catch (error) {
              console.error(error)
              appToast.error("Non è stato possibile ricaricare la pagina. Riprova.")
            } finally {
              setReloading(false)
            }
          }}
        >
          <RotateCw data-icon="inline-start" aria-hidden />
          Ricarica
        </Button>
      }
    >
      La proposta è cambiata nel frattempo, forse per mano di un altro owner. Ricarica la pagina per vedere la versione
      salvata.
      {unsaved && " Ricaricando perdi le modifiche non salvate: copia prima quello che vuoi tenere."}
    </InlineAlert>
  )
}
