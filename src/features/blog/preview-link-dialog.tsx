import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useId, useState } from "react"

import { FormDialog, FormField, fieldControl, InlineAlert, LoadingButton } from "@/components/primitives"
import { appToast } from "@/components/shell"
import { Input } from "@/components/ui/input"
import { formatMoment } from "@/features/association-portal/portal-dates"
import { copyText } from "@/lib/clipboard"
import { cn } from "@/lib/utils"

import { actionRefusalText } from "./publication-format"
import { revokePostPreviewLinks } from "./publication.functions"
import type { PostDetail } from "./types"

export type PreviewLink = { url: string; expiresAt: string }

/** Copies a link to the draft that needs no account, says how far it reaches, and turns every link off. */
export function PreviewLinkDialog({
  post,
  link,
  onOpenChange,
  onCreate,
  onRevoked,
}: {
  post: PostDetail
  link: PreviewLink | null
  onOpenChange: (open: boolean) => void
  /** The link to share, of the saved text; null when that couldn't be saved. Throws why not. */
  onCreate: () => Promise<PreviewLink | null>
  onRevoked: () => void
}) {
  const router = useRouter()
  const revoke = useServerFn(revokePostPreviewLinks)
  const [revoking, setRevoking] = useState(false)
  const [notCopied, setNotCopied] = useState(false)
  const id = useId()
  const links = post.previewLinks

  async function copy() {
    const created = await onCreate()
    if (!created) return
    try {
      await copyText(created.url)
      setNotCopied(false)
      appToast.success("Link copiato")
    } catch (error) {
      console.error(error)
      setNotCopied(true)
    }
  }

  async function turnOff() {
    setRevoking(true)
    try {
      const answer = await revoke({ data: { id: post.id } })
      if (answer.status === "refused") return appToast.error(actionRefusalText(answer.reason))
      onRevoked()
      // A failure to read the post again is not one of the links, which are off.
      await router.invalidate({ sync: true }).catch((error) => console.error(error))
      appToast.success(answer.revoked === 1 ? "Il link non funziona più" : "I link non funzionano più")
    } catch (error) {
      console.error(error)
      appToast.error("I link non sono stati disattivati. Riprova.")
    } finally {
      setRevoking(false)
    }
  }

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      locale="it"
      title="Link di anteprima"
      description="Chi ha il link vede la bozza sul sito, anche senza un account, per 7 giorni. Mostra sempre l’ultimo testo salvato."
      noun="link"
      dirty={false}
      submitLabel="Copia link"
      onSubmit={copy}
    >
      {link && (
        <FormField label="Link" htmlFor={id} hint={`Funziona fino al ${formatMoment(link.expiresAt)}.`}>
          <Input
            id={id}
            readOnly
            value={link.url}
            className={cn(fieldControl, "font-mono text-[13px]")}
            onFocus={(event) => event.target.select()}
          />
        </FormField>
      )}
      {notCopied && (
        <InlineAlert tone="warning">Il browser non l’ha copiato: selezionalo qui sopra e copialo a mano.</InlineAlert>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <span className="text-(--pn-fg-muted)">
          {links === 0 && "Nessun link attivo per questo post."}
          {links === 1 && "Un link attivo per questo post."}
          {links > 1 && `${links} link attivi per questo post.`}
        </span>
        {links > 0 && (
          <LoadingButton tone="dangerOutline" variant="outline" pending={revoking} onClick={turnOff}>
            {links === 1 ? "Disattiva il link" : "Disattiva tutti"}
          </LoadingButton>
        )}
      </div>
    </FormDialog>
  )
}
