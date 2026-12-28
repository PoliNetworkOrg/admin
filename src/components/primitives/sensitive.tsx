import { createIsomorphicFn } from "@tanstack/react-start"
import { getRequestHeader } from "@tanstack/react-start/server"
import { type ComponentProps, Fragment, type ReactNode, useCallback, useSyncExternalStore } from "react"
import { z } from "zod"

import { OwnWordsError } from "@/lib/errors"
import {
  PRIVACY_ATTRIBUTE,
  PRIVACY_COOKIE,
  privacyFromCookies,
  redact,
  type SentencePart,
  sentenceParts,
} from "@/lib/privacy"
import { cn } from "@/lib/utils"

const YEAR_SECONDS = 31_536_000

const listeners = new Set<() => void>()
let channel: BroadcastChannel | null = null

function readAttribute() {
  return document.documentElement.getAttribute(PRIVACY_ATTRIBUTE) === "on"
}

/** The server reads the request's cookie; the browser the `<html>` attribute that render set. */
export const isPrivacyOn = createIsomorphicFn()
  .server(() => privacyFromCookies(getRequestHeader("cookie") ?? ""))
  .client(readAttribute)

function apply(on: boolean) {
  if (readAttribute() === on) return
  if (on) document.documentElement.setAttribute(PRIVACY_ATTRIBUTE, "on")
  else document.documentElement.removeAttribute(PRIVACY_ATTRIBUTE)
  for (const listener of listeners) listener()
}

function applyCookie() {
  apply(privacyFromCookies(document.cookie))
}

/** Every open tab follows the switch, and a page restored from the back/forward cache reads the cookie again. */
function subscribe(listener: () => void) {
  if (listeners.size === 0) {
    channel = new BroadcastChannel(PRIVACY_COOKIE)
    channel.addEventListener("message", applyCookie)
    window.addEventListener("pageshow", applyCookie)
  }
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    channel?.close()
    channel = null
    window.removeEventListener("pageshow", applyCookie)
  }
}

function togglePrivacy() {
  const on = !readAttribute()
  const secure = window.location.protocol === "https:" ? "; Secure" : ""
  document.cookie = `${PRIVACY_COOKIE}=${on ? "on" : ""}; Path=/; Max-Age=${on ? YEAR_SECONDS : 0}; SameSite=Lax${secure}`
  apply(on)
  channel?.postMessage(null)
}

/**
 * Privacy mode: personal data is replaced and blurred, to show the dashboard to outsiders. A preference of
 * the browser, for presentations: it changes no permission.
 */
export function usePrivacy() {
  const privacy = useSyncExternalStore(subscribe, readAttribute, isPrivacyOn)
  return { privacy, togglePrivacy }
}

/**
 * For attributes, where nothing can be blurred (`aria-label`, `alt`, `placeholder`): the text, or `generic` in privacy
 * mode. `` `Open ${unlessPrivate(name, "person")}` ``
 */
export function useUnlessPrivate() {
  const { privacy } = usePrivacy()
  return useCallback((text: string, generic: string) => (privacy ? generic : text), [privacy])
}

type Text = string | number | null | undefined | false

function textOf(children: Text | readonly Text[]) {
  return [children]
    .flat()
    .filter((part) => part !== null && part !== undefined && part !== false)
    .join("")
}

function Redacted({ text, className }: { text: string; className?: string }) {
  return (
    <span data-sensitive="" role="img" aria-label="Hidden" className={cn(className)}>
      {redact(text)}
    </span>
  )
}

/**
 * A value outsiders must not see: a name, email, username, ID, member number, message; never a count. In privacy mode
 * other characters take its place, blurred; otherwise it renders the bare text. Anything that isn't text (a picture, a
 * PDF, an editor) gets the `data-private` attribute instead, which only blurs it.
 */
export function Sensitive({ children, className }: { children: Text | readonly Text[]; className?: string }) {
  const { privacy } = usePrivacy()
  const text = textOf(children)
  return privacy && text !== "" ? <Redacted text={text} className={className} /> : text
}

function part({ text, sensitive }: SentencePart, index: number) {
  // oxlint-disable-next-line react/no-array-index-key -- the parts of one fixed sentence never reorder.
  return sensitive ? <Redacted key={index} text={text} /> : text
}

/**
 * A sentence whose emails, @usernames and identifiers are sensitive, but not its words or counts: "680 groups managed by
 * the bot" stays as it is. `numbers` hides every number too, where one may be a member number.
 */
export function SensitiveDetails({
  children,
  numbers = false,
}: {
  children: Text | readonly Text[]
  numbers?: boolean
}) {
  const { privacy } = usePrivacy()
  const text = textOf(children)
  return privacy ? sentenceParts(text, numbers).map(part) : text
}

/**
 * A link whose address holds a sensitive value (`mailto:`, `tel:`, a WhatsApp or Telegram account). The browser shows a
 * link's address on hover and focus, so in privacy mode it has none and does nothing. Its text still needs `Sensitive`.
 */
export function SensitiveLink({ href, className, children, ...props }: ComponentProps<"a">) {
  const { privacy } = usePrivacy()
  return (
    <a {...props} href={privacy ? undefined : href} className={cn(className, privacy && "pointer-events-none")}>
      {children}
    </a>
  )
}

/** A sentence with sensitive values in it, for toasts, dialogs and tooltips: `` sensitive`${name} added to ${team}.` `` */
export function sensitive(strings: TemplateStringsArray, ...values: Text[]): ReactNode {
  return (
    <>
      {strings.map((text, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- the parts of one fixed sentence never reorder.
        <Fragment key={index}>
          {text}
          {index < values.length ? <Sensitive>{values[index]}</Sensitive> : null}
        </Fragment>
      ))}
    </>
  )
}

const textNode = z.string()

/** A backend's refusal shown word for word: it may name people, so all of it is hidden. */
export function sensitiveRefusal(node: ReactNode) {
  const text = textNode.safeParse(node)
  return text.success ? <Sensitive>{text.data}</Sensitive> : node
}

/** What a failure says: the dashboard's own words as they are, anyone else's hidden whole. */
export function failureText(cause: unknown, fallback: string): ReactNode {
  if (!(cause instanceof Error) || !cause.message) return fallback
  return cause instanceof OwnWordsError ? cause.message : sensitiveRefusal(cause.message)
}

/** `node` through `SensitiveDetails` when it is a plain string; an element already marks its own values. */
export function sensitiveDetails(node: ReactNode) {
  const text = textNode.safeParse(node)
  return text.success ? <SensitiveDetails>{text.data}</SensitiveDetails> : node
}
