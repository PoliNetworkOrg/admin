import { useServerFn } from "@tanstack/react-start"
import { Send } from "lucide-react"
import { useEffect, useEffectEvent, useState } from "react"

import { buttonMotion, ConfirmDialog, InlineAlert, Sensitive } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { errorMessage, useRefreshAfter } from "@/features/people/people-hooks"

import { sendSeasonGreetings } from "./soci-write.functions"
import { getSeasonGreetings } from "./soci.functions"
import type { SeasonGreetings } from "./types"

/** The backend sends queued emails every minute. */
const POLL_MS = 10_000

/**
 * Soci › Register, from 24 December to 6 January, for `soci:write`: the season's greetings to the Soci group, sent once
 * a season by hand. While the email is queued it asks the backend how it went, so a failure shows without a reload.
 */
export function SeasonGreetingsAlert({ greetings }: { greetings: SeasonGreetings }) {
  const send = useServerFn(sendSeasonGreetings)
  const load = useServerFn(getSeasonGreetings)
  const refresh = useRefreshAfter()
  const [open, setOpen] = useState(false)
  const { season, status, error } = greetings
  const failed = status === "failed"

  const check = useEffectEvent(async () => {
    try {
      const next = await load()
      if (next?.status === "sent") await refresh("The greetings were sent to the Soci group.")
      else if (next?.status === "failed") await refresh("The greetings may not have been sent.", "warning")
      else if (!next) await refresh("The season is over: check that the soci got the greetings.", "warning")
    } catch (caught) {
      // The next check tries again.
      console.error(caught)
    }
  })
  useEffect(() => {
    if (status !== "queued") return
    const timer = setInterval(() => void check(), POLL_MS)
    return () => clearInterval(timer)
  }, [status])

  async function confirm() {
    try {
      await send({ data: { retry: failed } })
    } catch (caught) {
      console.error(caught)
      throw new Error(errorMessage(caught, "Couldn't send the greetings. Try again."), { cause: caught })
    }
    await refresh("The greetings leave within a minute.")
  }

  if (status === "queued")
    return <InlineAlert tone="neutral">The season's greetings are leaving for the Soci group.</InlineAlert>
  if (status === "sent")
    return <InlineAlert tone="neutral">The {season} season's greetings have been sent to the Soci group.</InlineAlert>

  return (
    <>
      <InlineAlert
        tone={failed ? "warning" : "neutral"}
        action={
          <Button size="sm" variant="outline" className={buttonMotion} onClick={() => setOpen(true)}>
            <Send data-icon="inline-start" />
            {failed ? "Try again" : "Send greetings"}
          </Button>
        }
      >
        {failed ? (
          <>
            The season's greetings may not have been sent. Check noreply's Sent Items before trying again: the email can
            still be on its way.
            {error ? (
              <span className="mt-1 block">
                <Sensitive>{error}</Sensitive>
              </span>
            ) : null}
          </>
        ) : (
          "The season's greetings haven't been sent to the soci yet."
        )}
      </InlineAlert>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        tone="primary"
        icon={Send}
        title={failed ? "Send the greetings again?" : "Send the season's greetings?"}
        description={
          failed
            ? "If the first email did leave, every socio gets it twice. It can't be undone."
            : "Every socio gets PoliNetwork's holiday email from noreply@polinetwork.org within a minute. It can't be undone, and goes once a season."
        }
        confirmLabel={failed ? "Send again" : "Send to all soci"}
        onConfirm={confirm}
      />
    </>
  )
}
