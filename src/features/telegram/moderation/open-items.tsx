import { getRouteApi, Link, useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { CircleCheck } from "lucide-react"
import { useState } from "react"

import {
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  inlineLink,
  SensitiveDetails,
  useFocusAfterRemoval,
} from "@/components/primitives"
import { failureText, sensitiveRefusal } from "@/components/primitives/sensitive"
import { appToast } from "@/components/shell"
import { useReloadWhile } from "@/features/esign/use-reload-while"
import { useLiveConnected, useLiveReload } from "@/features/live/live-provider"
import type { LiveTopic } from "@/features/live/live.types"
import { errorMessage, useDialog } from "@/features/people/people-hooks"
import { hidingIn } from "@/features/people/people-ui"
import { OwnWordsError } from "@/lib/errors"

import { BUTTON, ICON_COLOR } from "./item-actions"
import { ItemCard } from "./item-card"
import { actionCopy, actOutcome, hiddenIn, KIND, newestFirst, NO_ANSWER, openTotal, REFUSED } from "./moderation-copy"
import { actOnModerationItem } from "./moderation.functions"
import type { ActRefusal, ActResult, ItemAction, ItemKind, ModerationItem, OpenCounts } from "./moderation.types"

/** Someone else may decide in Telegram at any moment: without live updates, the page asks. */
const RELOAD_MS = 30_000
const LIVE: readonly LiveTopic[] = ["tg.moderation"]

const dashboardRoute = getRouteApi("/dashboard")

type Press = { item: ModerationItem; action: ItemAction }

export type OpenTab = ItemKind | "all"

type OpenItemsProps = { tab: OpenTab; counts: OpenCounts; items: Record<ItemKind, ModerationItem[]> }

/** Moderation, what waits: the cards of every kind together, or of one. */
export function OpenItems({ tab, counts, items }: OpenItemsProps) {
  const router = useRouter()
  const act = useServerFn(actOnModerationItem)
  const linked = dashboardRoute.useRouteContext({ select: (context) => context.user.telegramId !== null })
  const dialog = useDialog<Press>()
  /** The buttons being pressed without a dialog, by card: several cards can wait for the bot at once. */
  const [running, setRunning] = useState<ReadonlyMap<string, ItemAction>>(new Map())
  const focus = useFocusAfterRemoval<HTMLDivElement>("article")
  const acting = dialog.open || running.size > 0
  useLiveReload(LIVE, acting)
  useReloadWhile(!useLiveConnected() && !acting, RELOAD_MS)

  /** Presses the button in the bot. Throws what to tell when the card still waits, so it can be tried again. */
  async function press(target: Press) {
    let result: ActResult | ActRefusal | undefined
    try {
      result = await act({ data: { id: target.item.id, action: target.action } })
    } catch (error) {
      console.error(error)
    }
    // Refusals are returned, so an error is a lost answer, whatever it says: a proxy's error page has its own text, or
    // resolves to nothing when it is JSON.
    if (!result || "refusal" in result) {
      void reload()
      const reason = result && errorMessage(result.refusal, "")
      throw reason ? new Error(reason) : new OwnWordsError(result ? REFUSED : NO_ANSWER)
    }
    const outcome = actOutcome(target, result)
    if (!outcome.settled) {
      if (result.error === "timeout") void reload()
      throw outcome.quoted ? new Error(outcome.message) : new OwnWordsError(outcome.message)
    }
    await reload()
    appToast[outcome.tone](
      outcome.quoted ? sensitiveRefusal(outcome.message) : hidingIn(outcome.message, hiddenIn(result.item))
    )
  }

  async function reload() {
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
  }

  async function start(target: Press, trigger: HTMLElement) {
    if (actionCopy(target.item, target.action).confirm) {
      focus.capture(trigger)
      dialog.show(target)
      return
    }
    focus.capture(trigger, { restore: true })
    const { id } = target.item
    setRunning((current) => new Map(current).set(id, target.action))
    try {
      await press(target)
    } catch (error) {
      console.error(error)
      appToast.error(failureText(error, NO_ANSWER))
    } finally {
      setRunning((current) => new Map([...current].filter(([other]) => other !== id)))
    }
  }

  const total = openTotal(counts)
  const shown = tab === "all" ? newestFirst(items) : items[tab]
  const waiting = tab === "all" ? total : counts[tab]
  const button = dialog.target && BUTTON[dialog.target.action]
  const asked = dialog.target && actionCopy(dialog.target.item, dialog.target.action)

  return (
    <div ref={focus.surfaceRef} tabIndex={-1} className="flex flex-col gap-5 rounded-(--pn-r-5)">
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
        <section aria-labelledby="moderation-kind" className="flex flex-col gap-3">
          <h2 id="moderation-kind" className="sr-only">
            {tab === "all" ? "All" : KIND[tab].title}
          </h2>
          {tab !== "all" && shown.length === 0 ? (
            <EmptyState icon={CircleCheck} title={KIND[tab].empty} text="New ones appear here as the bot posts them." />
          ) : (
            shown.map((item) => (
              <ItemCard
                key={item.id}
                item={item}
                canAct={linked}
                running={running.get(item.id) ?? null}
                onAction={(action, trigger) => void start({ item, action }, trigger)}
              />
            ))
          )}
          {waiting > shown.length && shown.length > 0 && (
            <p className="text-[13px] leading-5 text-(--pn-fg-muted)">
              <SensitiveDetails>{`The newest ${tab === "all" ? "of each kind" : shown.length} are shown. Older ones appear as these are handled.`}</SensitiveDetails>
            </p>
          )}
        </section>
      )}
      {dialog.target && asked?.confirm && (
        <ConfirmDialog
          key={dialog.key}
          open={dialog.open}
          onOpenChange={dialog.onOpenChange}
          title={hidingIn(asked.confirm.title, hiddenIn(dialog.target.item))}
          description={hidingIn(asked.confirm.description, hiddenIn(dialog.target.item))}
          confirmLabel={asked.label}
          icon={button?.icon}
          iconClassName={button ? ICON_COLOR[button.color] : undefined}
          tone={button?.color === "red" ? "alarm" : "danger"}
          finalFocus={focus.target}
          onConfirm={() => (dialog.target ? press(dialog.target) : Promise.resolve())}
        />
      )}
    </div>
  )
}
