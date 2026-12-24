import { Send } from "lucide-react"
import type { ReactNode } from "react"

import {
  buttonMotion,
  IconButton,
  PlatformGlyph,
  Sensitive,
  SensitiveLink,
  usePrivacy,
  useUnlessPrivate,
} from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

import { telegramLabel, telegramUrl } from "./people-format"
import type { Telegram } from "./types"

/** Opens Telegram: a new tab for `t.me`, the app itself for a `tg://` link. */
function telegramLinkProps(telegram: NonNullable<Telegram>) {
  return telegram.username ? { target: "_blank", rel: "noreferrer" } : {}
}

/** "Not linked", muted: what every Telegram value shows when the person has no Telegram account linked. */
export function TelegramNotLinked({ children }: { children?: ReactNode }) {
  return <span className="text-(--pn-fg-muted)">{children ?? "Not linked"}</span>
}

/**
 * The Telegram account linked in PoliNetwork Auth: the glyph and `@username`, or the ID when it has no username.
 * `link` makes it open Telegram; leave it off inside a row that is already a link. `notLinked` replaces the muted
 * "Not linked".
 */
export function TelegramAccount({
  telegram,
  link = false,
  size = "row",
  notLinked,
}: {
  telegram: Telegram
  link?: boolean
  /** `cell`: 13px and truncated, for table columns. */
  size?: "row" | "cell"
  notLinked?: ReactNode
}) {
  if (!telegram) return notLinked ?? <TelegramNotLinked />
  const className = cn(
    "inline-flex min-w-0 items-center gap-1.5 font-mono",
    size === "cell" && "text-[13px]",
    link && "tap-target hover:text-(--pn-accent)"
  )
  const content = (
    <>
      <PlatformGlyph platform="tg" className="size-3.5 shrink-0" />
      <span className={size === "cell" ? "truncate" : "[overflow-wrap:anywhere]"}>
        <Sensitive>{telegramLabel(telegram)}</Sensitive>
      </span>
    </>
  )
  return link ? (
    <SensitiveLink href={telegramUrl(telegram)} {...telegramLinkProps(telegram)} className={className}>
      {content}
    </SensitiveLink>
  ) : (
    <span className={className}>{content}</span>
  )
}

/**
 * The "Open in Telegram" row action, disabled in privacy mode; an empty slot keeps the row's other actions aligned when
 * nothing is linked.
 */
export function OpenInTelegramButton({ name, telegram }: { name: string; telegram: Telegram }) {
  const unlessPrivate = useUnlessPrivate()
  const { privacy } = usePrivacy()
  if (!telegram) return <span aria-hidden className="size-9 max-shell:hidden" />
  return (
    <IconButton
      label="Open in Telegram"
      ariaLabel={unlessPrivate(`Open ${name} in Telegram`, "Open person in Telegram")}
      icon={Send}
      iconNode={<PlatformGlyph platform="tg" className="size-4" />}
      disabled={privacy}
      nativeButton={false}
      render={<SensitiveLink href={telegramUrl(telegram)} {...telegramLinkProps(telegram)} />}
    />
  )
}

/** The person page's "Open in Telegram" button, disabled in privacy mode. */
export function OpenPersonInTelegram({ telegram }: { telegram: NonNullable<Telegram> }) {
  const { privacy } = usePrivacy()
  return (
    <Button
      size="sm"
      variant="ghost"
      className={buttonMotion}
      disabled={privacy}
      nativeButton={false}
      render={<SensitiveLink href={telegramUrl(telegram)} {...telegramLinkProps(telegram)} />}
    >
      <Send data-icon="inline-start" />
      Open in Telegram
    </Button>
  )
}
