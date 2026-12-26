import { useServerFn } from "@tanstack/react-start"
import { useState } from "react"

import {
  buttonMotion,
  fieldControl,
  fieldHintId,
  FormDialog,
  FormField,
  InlineAlert,
  Spinner,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { errorMessage, useLoaded, useRefreshAfter } from "@/features/people/people-hooks"
import { cn } from "@/lib/utils"

import { previewSwitch, setSwitch } from "./switches.functions"
import { deletionWarning, REASON_MAX, REASON_MIN } from "./switches.validation"
import type { Switch } from "./types"

function consequence({ on, deletes }: Switch) {
  if (on && deletes) return "It stops deleting data. What it already deleted can't be restored."
  return `It turns ${on ? "off" : "on"} for everyone within seconds.`
}

/**
 * Turns `item` the other way, with a reason. Turning on a switch that deletes data also shows how many records would
 * go, which the backend counts now, and needs the switch's name typed: without the count there is no way on. Key it per
 * opening: `item` stays the switch as the person saw it, so a change made meanwhile is a conflict.
 */
export function SwitchDialog({
  open,
  onOpenChange,
  item,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: Switch
}) {
  const change = useServerFn(setSwitch)
  const preview = useServerFn(previewSwitch)
  const refresh = useRefreshAfter()
  const [reason, setReason] = useState("")
  const [typedName, setTypedName] = useState("")
  const [submitted, setSubmitted] = useState(false)

  const on = !item.on
  const verb = on ? "Turn on" : "Turn off"
  const deleting = on && item.deletes
  async function count() {
    const answer = await preview({ data: { name: item.name } })
    // A switch that deletes data always has a count: without one there is nothing to decide on.
    if (!answer) throw new Error(`No count for ${item.name}`)
    return answer
  }
  const [load, setLoad] = useState(() => (deleting ? count : null))
  const { data: deletion, failed } = useLoaded(load)

  const reasonError =
    submitted && reason.trim().length < REASON_MIN ? `Say why, in at least ${REASON_MIN} characters.` : undefined

  async function submit() {
    setSubmitted(true)
    if (reason.trim().length < REASON_MIN) {
      document.getElementById("switch-reason")?.focus()
      return
    }
    let answer: Awaited<ReturnType<typeof change>>
    try {
      answer = await change({
        data: {
          name: item.name,
          on,
          expected: item.on,
          reason: reason.trim(),
          confirm: deleting ? typedName.trim() : undefined,
        },
      })
    } catch (caught) {
      console.error(caught)
      throw new Error(errorMessage(caught, `Couldn't ${verb.toLowerCase()} the switch.`), { cause: caught })
    }
    if (answer.status === "conflict")
      await refresh(`Someone else changed ${item.title} meanwhile, so your change wasn't made.`, "warning")
    else await refresh(`${item.title} turned ${on ? "on" : "off"}.`)
    onOpenChange(false)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`${verb} ${item.title}?`}
      description={deleting ? item.description : `${item.description} ${consequence(item)}`}
      noun="change"
      dirty={reason.trim() !== "" || typedName.trim() !== ""}
      tone={deleting ? "danger" : undefined}
      submitLabel={verb}
      canSubmit={!deleting || (!!deletion && typedName.trim() === item.name)}
      onSubmit={submit}
    >
      {on && item.waitsFor ? <InlineAlert tone="warning">Waiting for: {item.waitsFor}</InlineAlert> : null}
      {!deleting ? null : deletion ? (
        <InlineAlert>{deletionWarning(deletion)}</InlineAlert>
      ) : failed ? (
        <InlineAlert
          action={
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={buttonMotion}
              onClick={() => setLoad(() => count)}
            >
              Try again
            </Button>
          }
        >
          Couldn't count what would be deleted, so it can't be turned on.
        </InlineAlert>
      ) : (
        <p role="status" className="flex items-center gap-2 text-[14px] text-(--pn-fg-muted)">
          <Spinner className="size-4" />
          Counting what would be deleted…
        </p>
      )}
      <FormField
        label="Reason"
        htmlFor="switch-reason"
        hint="Shown on this page and in the audit log."
        error={reasonError}
        counter={{ length: reason.length, max: REASON_MAX }}
      >
        <Textarea
          id="switch-reason"
          value={reason}
          maxLength={REASON_MAX}
          onChange={(event) => setReason(event.target.value)}
          aria-invalid={reasonError ? true : undefined}
          aria-describedby={fieldHintId("switch-reason")}
          className={cn(fieldControl, "min-h-20")}
        />
      </FormField>
      {deleting ? (
        <FormField
          label="Switch name"
          htmlFor="switch-name"
          hint={
            <>
              Type <span className="font-mono text-(--pn-fg) select-all">{item.name}</span> to confirm.
            </>
          }
        >
          <Input
            id="switch-name"
            value={typedName}
            onChange={(event) => setTypedName(event.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            data-privacy-visible
            aria-describedby={fieldHintId("switch-name")}
            className={cn(fieldControl, "font-mono")}
          />
        </FormField>
      ) : null}
    </FormDialog>
  )
}
