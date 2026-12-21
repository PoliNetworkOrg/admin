import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { Undo2 } from "lucide-react"
import { type ReactNode, useState } from "react"

import { buttonMotion, ConfirmDialog, type KeyValueItem, type StatusTone } from "@/components/primitives"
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

/** What a requester writes to PoliNetwork's Recapiti about a project. */
export const claimMessage = (projectTitle: string) => ({
  subject: `Richiesta di gestione di ${projectTitle}`,
  text: `Ciao PoliNetwork, ho chiesto di gestire il progetto ${projectTitle} nel portale Progetti.`,
})

/**
 * How the requester proves the project is theirs, as rows of a `KeyValueList`. `writeLink`: the requester's own open
 * request, so a message not sent yet can still be written from here.
 */
export function verificationItems(
  verification: ProjectVerification | null,
  projectTitle: string,
  writeLink: boolean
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
      const message = claimMessage(projectTitle)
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

/** «Ritira»: the requester takes back a claim still waiting for the IT Lead. */
export function WithdrawRequestButton({
  request,
  projectTitle,
}: {
  request: { id: string; revision: number }
  projectTitle: string
}) {
  const router = useRouter()
  const withdraw = useServerFn(withdrawProjectRequest)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="outline" className={buttonMotion} onClick={() => setOpen(true)}>
        <Undo2 data-icon="inline-start" aria-hidden />
        Ritira la richiesta
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Ritirare la richiesta?"
        description={`L’IT Lead non la valuterà più. Per gestire ${projectTitle} potrai inviarne una nuova.`}
        confirmLabel="Ritira la richiesta"
        cancelLabel="Annulla"
        onConfirm={async () => {
          await withdraw({ data: { id: request.id, revision: request.revision } })
          try {
            await router.invalidate({ sync: true })
          } catch (error) {
            console.error(error)
            appToast.warning("Richiesta ritirata. Non è stato possibile aggiornare la pagina: ricaricala.")
            return
          }
          appToast.success("Richiesta ritirata.")
        }}
      />
    </>
  )
}
