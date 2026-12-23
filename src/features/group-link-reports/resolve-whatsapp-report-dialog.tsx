import { useServerFn } from "@tanstack/react-start"
import { useId, useState } from "react"

import { fieldControl, fieldHintId, FormDialog, FormField } from "@/components/primitives"
import { Input } from "@/components/ui/input"
import { editWhatsappGroup } from "@/features/whatsapp/groups.functions"
import {
  isSameWhatsappInvite,
  isValidWhatsappInviteLink,
  WHATSAPP_INVITE_LINK_MAX,
} from "@/features/whatsapp/whatsapp.validation"
import { errorMessage } from "@/lib/errors"
import { cn } from "@/lib/utils"

const LINK_HINT = "Must start with https://chat.whatsapp.com/"

type ResolveWhatsappReportDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The reported group as it is now: its link may have changed since the report. */
  group: { id: number; title: string; link: string | null }
  reportedLink: string | null
  /** Closes the reports, once the group has a working link. May throw. */
  onResolve: (linkChanged: boolean) => Promise<void>
  finalFocus: () => HTMLElement | null
}

/** Resolving a broken WhatsApp link: the group's new invite link, then the report is closed. Mount it to open it. */
export function ResolveWhatsappReportDialog({
  open,
  onOpenChange,
  group,
  reportedLink,
  onResolve,
  finalFocus,
}: ResolveWhatsappReportDialogProps) {
  const editGroup = useServerFn(editWhatsappGroup)
  const linkId = `${useId()}-link`
  // Already replaced from the group's page: confirming that link is enough.
  const [initialLink] = useState(() =>
    group.link && !(reportedLink && isSameWhatsappInvite(group.link, reportedLink)) ? group.link : ""
  )
  const [link, setLink] = useState(initialLink)
  const [error, setError] = useState<string | null>(null)
  /** Saved by an attempt that then failed to close the report: trying again doesn't save it twice. */
  const [savedLink, setSavedLink] = useState(group.link)

  function validate() {
    const value = link.trim()
    if (!isValidWhatsappInviteLink(value)) return "Enter a valid WhatsApp group invite link."
    if (reportedLink && isSameWhatsappInvite(value, reportedLink)) {
      return "This is the reported link. If it works, close this and choose Not an issue."
    }
    return null
  }

  async function submit() {
    const invalid = validate()
    setError(invalid)
    if (invalid) {
      document.getElementById(linkId)?.focus()
      return
    }

    const value = link.trim()
    if (value !== savedLink) {
      try {
        await editGroup({ data: { id: group.id, title: group.title, link: value } })
      } catch (cause) {
        console.error(cause)
        throw new Error(errorMessage(cause, "The link could not be saved. Check it and try again."), { cause })
      }
      setSavedLink(value)
    }
    try {
      await onResolve(value !== group.link)
    } catch (cause) {
      console.error(cause)
      throw new Error("The group's link is up to date, but the report couldn't be marked as resolved. Try again.", {
        cause,
      })
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Resolve broken link"
      description={
        initialLink
          ? `The link of ${group.title} has changed since this report. Check that it works, or enter another one.`
          : `Enter the new invite link of ${group.title}. It replaces the broken one, and the report is marked as resolved.`
      }
      noun="link"
      dirty={link !== initialLink}
      submitLabel={initialLink && link.trim() === initialLink ? "Resolve" : "Update link"}
      onSubmit={submit}
      finalFocus={finalFocus}
    >
      <FormField label="New invite link" htmlFor={linkId} hint={LINK_HINT} error={error}>
        <Input
          id={linkId}
          type="url"
          inputMode="url"
          value={link}
          maxLength={WHATSAPP_INVITE_LINK_MAX}
          placeholder="https://chat.whatsapp.com/…"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error !== null || undefined}
          aria-describedby={fieldHintId(linkId)}
          onChange={(event) => setLink(event.target.value)}
          onBlur={() => {
            if (error !== null) setError(validate())
          }}
          className={cn("h-9", fieldControl)}
        />
      </FormField>
    </FormDialog>
  )
}
