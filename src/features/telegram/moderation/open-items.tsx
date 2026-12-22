import { getRouteApi, Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleCheck } from "lucide-react"
import { useState } from "react"

import {
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  inlineLink,
  SectionHeading,
  useFocusAfterRemoval,
} from "@/components/primitives"
import { appToast } from "@/components/shell"
import { useReloadWhile } from "@/features/esign/use-reload-while"
import { errorMessage, useDialog } from "@/features/people/people-hooks"

import { ItemCard } from "./item-card"
import { actionCopy, type ActOutcome, actOutcome, KIND, KIND_ORDER } from "./moderation-copy"
import type { ItemAction, ItemKind, ModerationItem, OpenCounts } from "./moderation.contract"
import { actOnModerationItem } from "./moderation.functions"

/** Someone else may decide in Telegram at any moment. */
const RELOAD_MS = 30_000

const dashboardRoute = getRouteApi("/dashboard")

type Press = { item: ModerationItem; action: ItemAction }

type OpenItemsProps = { counts: OpenCounts; items: Record<ItemKind, ModerationItem[]> }

/** Moderation › To handle: the cards waiting for a moderator, the most urgent kind first. */
export function OpenItems({ counts, items }: OpenItemsProps) {
  const router = useRouter()
  const act = useServerFn(actOnModerationItem)
  const linked = dashboardRoute.useRouteContext({ select: (context) => context.user.telegramId !== null })
  const dialog = useDialog<Press>()
  const [running, setRunning] = useState<Press | null>(null)
  const focus = useFocusAfterRemoval<HTMLDivElement>("article")
  useReloadWhile(!dialog.open && running === null, RELOAD_MS)

  /** Presses the button in the bot. Throws what to tell when the card still waits, so it can be tried again. */
  async function press(target: Press) {
    let outcome: ActOutcome
    try {
      outcome = actOutcome(target, await act({ data: { id: target.item.id, action: target.action } }))
    } catch (error) {
      console.error(error)
      throw new Error(errorMessage(error, "Couldn't reach the bot. Check your connection and try again."))
    }
    if (!outcome.settled) throw new Error(outcome.message)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
    appToast[outcome.tone](outcome.message)
  }

  async function start(target: Press, trigger: HTMLElement) {
    if (actionCopy(target.item, target.action).confirm) {
      focus.capture(trigger)
      dialog.show(target)
      return
    }
    focus.capture(trigger, { restore: true })
    setRunning(target)
    try {
      await press(target)
    } catch (error) {
      console.error(error)
      appToast.error(errorMessage(error, "Couldn't reach the bot. Try again."))
    } finally {
      setRunning(null)
    }
  }

  const total = KIND_ORDER.reduce((sum, kind) => sum + counts[kind], 0)
  const asked = dialog.target && actionCopy(dialog.target.item, dialog.target.action)

  return (
    <div ref={focus.surfaceRef} tabIndex={-1} className="flex flex-col gap-8 rounded-(--pn-r-5)">
      {!linked && total > 0 && (
        <InlineAlert tone="info">
          Link your Telegram account in{" "}
          <Link to="/dashboard/account" className={inlineLink}>
            Sign-in & security
          </Link>{" "}
          to act from here: the bot does it in your name, as when you press its buttons.
        </InlineAlert>
      )}
      {total === 0 ? (
        <EmptyState
          icon={CircleCheck}
          title="Nothing to handle"
          text="User reports, suspected campaign spam and messages sent with a grant appear here as the bot posts them."
        />
      ) : (
        KIND_ORDER.map((kind) => (
          <section key={kind} aria-labelledby={`moderation-${kind}`} className="flex flex-col gap-3">
            <SectionHeading id={`moderation-${kind}`} title={KIND[kind].title} count={counts[kind]} />
            {items[kind].length === 0 ? (
              <p className="text-[13px] leading-5 text-(--pn-fg-muted)">{KIND[kind].empty}.</p>
            ) : (
              items[kind].map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  canAct={linked}
                  running={running?.item.id === item.id ? running.action : null}
                  onAction={(action, trigger) => void start({ item, action }, trigger)}
                />
              ))
            )}
            {counts[kind] > items[kind].length && items[kind].length > 0 && (
              <p className="text-[13px] leading-5 text-(--pn-fg-muted)">
                The newest {items[kind].length} are shown. Older ones appear as these are handled.
              </p>
            )}
          </section>
        ))
      )}
      {dialog.target && asked?.confirm && (
        <ConfirmDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={dialog.onOpenChange}
          title={asked.confirm.title}
          description={asked.confirm.description}
          confirmLabel={asked.label}
          finalFocus={focus.target}
          onConfirm={() => (dialog.target ? press(dialog.target) : Promise.resolve())}
        />
      )}
    </div>
  )
}
