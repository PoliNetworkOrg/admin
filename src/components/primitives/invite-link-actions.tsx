import { CircleCheck, CircleX, Clock, Copy, ExternalLink, Link2Off, LockKeyhole, type LucideIcon } from "lucide-react"
import { AnimatePresence, motion, type Transition, useReducedMotion } from "motion/react"
import { type ReactNode, useEffect, useRef, useState } from "react"

import { appToast } from "@/components/shell/toast"
import { copyText } from "@/lib/clipboard"

import { Hint } from "./hint"
import { IconButton } from "./icon-button"

type InviteLinkActionsProps = {
  /** The raw invite link: it lets anyone in until it is replaced. */
  link: string | null
  /** The short link that leads to it, null while there is none. */
  joinUrl?: string | null
  /** The group should have a short link, but the shortener doesn't have its current invite yet. */
  pending?: boolean
  /** The group's name, added to the accessible labels ("Open short link for Analisi 1"). */
  name?: string
}

/** How long the copy button shows its result before returning to its own icon. */
const RESULT_MS = 1500

const RESULT_ICONS = { copied: CircleCheck, failed: CircleX }
type CopyResult = keyof typeof RESULT_ICONS

/** Icon swap: deep scale, fade and a little blur on a bounce-free spring; under reduced motion the icon just changes. */
const swapTransition: Transition = { type: "spring", duration: 0.35, bounce: 0 }
const swapHidden = { scale: 0.3, opacity: 0, filter: "blur(3px)" }
const swapShown = { scale: 1, opacity: 1, filter: "blur(0px)" }

function CopyResultIcon({ idle, result }: { idle: LucideIcon; result: CopyResult | null }) {
  const reduceMotion = useReducedMotion()
  const Icon = result ? RESULT_ICONS[result] : idle
  return (
    <AnimatePresence initial={false} mode="popLayout">
      <motion.span
        key={result ?? "idle"}
        aria-hidden
        className="grid size-4 place-items-center"
        initial={swapHidden}
        animate={swapShown}
        exit={swapHidden}
        transition={reduceMotion ? { duration: 0 } : swapTransition}
      >
        <Icon className="size-4" />
      </motion.span>
    </AnimatePresence>
  )
}

type CopyLinkButtonProps = {
  value: string
  /** Tooltip, and the accessible name unless `ariaLabel` names the group too. */
  label: string
  ariaLabel?: string
  icon?: LucideIcon
  /** The toasts. */
  copied: string
  failed: string
}

/** Copies a link and shows the result in place (circle-check, circle-x) for 1.5s. */
export function CopyLinkButton({ value, label, ariaLabel, icon = Copy, copied, failed }: CopyLinkButtonProps) {
  const [result, setResult] = useState<CopyResult | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    let outcome: CopyResult
    try {
      await copyText(value)
      outcome = "copied"
      appToast.success(copied)
    } catch (error) {
      console.error(error)
      outcome = "failed"
      appToast.error(failed)
    }
    setResult(outcome)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setResult(null), RESULT_MS)
  }

  return (
    <IconButton
      label={label}
      ariaLabel={ariaLabel}
      icon={icon}
      // The outgoing icon is lifted out of flow (`popLayout`) and positioned against the button.
      className="relative"
      iconNode={<CopyResultIcon idle={icon} result={result} />}
      onClick={() => void copy()}
    />
  )
}

function LinkBadge({ children }: { children: ReactNode }) {
  return (
    <span className="mx-1 inline-flex h-5.5 items-center gap-1.25 rounded-full bg-(--pn-warning-bg) px-2 text-xs font-medium whitespace-nowrap text-(--pn-warning-fg)">
      {children}
    </span>
  )
}

/**
 * Copy and open the link to share: the group's short link, or its invite link while the backend has no short links.
 * Next to a short link the invite link is a third button that says it is private. An amber badge takes the place of the
 * pair for a group without an invite link ("Not shared") and for one whose short link is still pending.
 */
export function InviteLinkActions({ link, joinUrl = null, pending = false, name }: InviteLinkActionsProps) {
  const labelled = (label: string) => ({ label, ariaLabel: name ? `${label} for ${name}` : undefined })
  const shared = joinUrl ?? (pending ? null : link)
  const kind = joinUrl === null ? "invite link" : "short link"

  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {link === null && (
        <LinkBadge>
          <Link2Off aria-hidden strokeWidth={2} className="size-3.25" />
          Not shared
          {name ? <span className="sr-only">: no invite link for {name}</span> : null}
        </LinkBadge>
      )}
      {link !== null && shared === null && (
        <Hint label="The link shortener doesn't have this group's current invite link yet">
          <span className="inline-flex">
            <LinkBadge>
              <Clock aria-hidden strokeWidth={2} className="size-3.25" />
              Link pending
              {name ? <span className="sr-only">: no short link yet for {name}</span> : null}
            </LinkBadge>
          </span>
        </Hint>
      )}
      {link !== null && shared !== null && (
        <>
          <CopyLinkButton
            value={shared}
            {...labelled(`Copy ${kind}`)}
            copied={joinUrl === null ? "Invite link copied." : "Short link copied."}
            failed={`The ${kind} could not be copied.`}
          />
          <IconButton
            {...labelled(`Open ${kind}`)}
            icon={ExternalLink}
            nativeButton={false}
            render={<a href={shared} target="_blank" rel="noreferrer" />}
          />
        </>
      )}
      {link !== null && (joinUrl !== null || pending) && (
        <CopyLinkButton
          value={link}
          label="Copy private invite link (don't share it publicly)"
          ariaLabel={`Copy private invite link${name ? ` for ${name}` : ""}: don't share it publicly`}
          icon={LockKeyhole}
          copied="Private invite link copied. Don't share it publicly."
          failed="The invite link could not be copied."
        />
      )}
    </div>
  )
}
