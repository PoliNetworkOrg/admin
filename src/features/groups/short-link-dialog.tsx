import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { useEffect, useEffectEvent, useId, useState } from "react"

import {
  CopyLinkButton,
  dialogFooter,
  dialogFooterButton,
  fieldControl,
  FormDialog,
  FormField,
  InlineAlert,
  Spinner,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getWhatsappGroup } from "@/features/whatsapp/groups.functions"
import { cn } from "@/lib/utils"

const RETRY_MS = 1_000
/** The backend gives a push up to about 15 seconds. */
const ATTEMPTS = 15

type ShortLinkDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The WhatsApp group whose invite link was just saved. */
  group: { id: number; title: string }
}

/** The group's short link, right after its invite link was saved: it exists once the shortener has the invite. */
export function ShortLinkDialog({ open, onOpenChange, group }: ShortLinkDialogProps) {
  const router = useRouter()
  const readGroup = useServerFn(getWhatsappGroup)
  const fieldId = useId()
  const [joinUrl, setJoinUrl] = useState<string | null>(null)
  const [late, setLate] = useState(false)

  // The list behind was loaded while the link was still pending.
  const refreshList = useEffectEvent(async () => {
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
  })

  useEffect(() => {
    if (!open) return
    let stopped = false
    let timer: number | undefined
    setJoinUrl(null)
    setLate(false)

    async function look(attempt: number) {
      let found: string | null = null
      try {
        found = (await readGroup({ data: { id: group.id } }))?.joinUrl ?? null
      } catch (error) {
        console.error(error)
      }
      if (stopped) return
      if (found) {
        setJoinUrl(found)
        void refreshList()
      } else if (attempt < ATTEMPTS) timer = window.setTimeout(() => void look(attempt + 1), RETRY_MS)
      else setLate(true)
    }

    void look(1)
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [open, group.id, readGroup])

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Share the short link"
      description={`Use it for ${group.title} instead of the invite link: it stays the same when the invite link changes.`}
      noun="link"
      dirty={false}
      onSubmit={() => onOpenChange(false)}
      footer={
        <div className={dialogFooter}>
          <Button type="button" onClick={() => onOpenChange(false)} className={dialogFooterButton}>
            Done
          </Button>
        </div>
      }
    >
      {joinUrl ? (
        <FormField label="Short link" htmlFor={fieldId}>
          <div className="flex items-center gap-1">
            <Input
              id={fieldId}
              readOnly
              value={joinUrl}
              onFocus={(event) => event.target.select()}
              className={cn("h-9 font-mono", fieldControl)}
            />
            <CopyLinkButton
              value={joinUrl}
              label="Copy short link"
              copied="Short link copied."
              failed="The short link could not be copied."
            />
          </div>
        </FormField>
      ) : late ? (
        <InlineAlert tone="info">
          The short link isn't ready yet. The group is saved, and its link appears in the list once the link shortener
          has it.
        </InlineAlert>
      ) : (
        <p role="status" className="flex h-9 items-center gap-2 text-[13px] text-(--pn-fg-muted)">
          <Spinner />
          Creating the short link…
        </p>
      )}
    </FormDialog>
  )
}
