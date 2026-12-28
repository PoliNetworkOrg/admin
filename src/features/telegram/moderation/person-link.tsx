import { Link } from "@tanstack/react-router"
import { useState } from "react"

import { floatingMotion, raisedSurface, Sensitive, sensitive, Unset } from "@/components/primitives"
import { useCan } from "@/components/shell"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { PersonAvatar } from "@/features/people/people-ui"
import { cn } from "@/lib/utils"

import { type NamedPerson, personParts } from "./moderation-copy"
import type { ModerationItem } from "./moderation.types"

/** A group's title, which anyone may read; the ID of one without a title is hidden in privacy mode. */
export function ChatName({ chat }: { chat: ModerationItem["chat"] }) {
  return chat.title || sensitive`Chat ${chat.id}`
}

type PersonLinkProps = { person: NamedPerson; className?: string }

/**
 * A Telegram user's name, underlined like a link: hovering or focusing it opens a card with their name, username and
 * ID. It leads to their page for who may read it; for anyone else a click or a tap opens the card.
 */
export function PersonLink({ person, className }: PersonLinkProps) {
  const canOpen = useCan("tg:users:read")
  const [open, setOpen] = useState(false)
  const { name, username } = personParts(person)
  return (
    <HoverCard open={open} onOpenChange={setOpen}>
      <HoverCardTrigger
        delay={200}
        closeDelay={150}
        render={
          canOpen ? (
            <Link to="/dashboard/telegram/users/$userId" params={{ userId: String(person.id) }} />
          ) : (
            <button type="button" onClick={() => setOpen(true)} />
          )
        }
        className={cn(
          "block max-w-full min-w-0 cursor-pointer truncate text-left underline decoration-(--pn-line-strong) underline-offset-3 transition-[color,text-decoration-color] duration-120 hover:text-(--pn-accent) hover:decoration-current",
          className
        )}
      >
        <Sensitive>{name}</Sensitive>
      </HoverCardTrigger>
      <HoverCardContent
        align="start"
        sideOffset={6}
        className={cn(
          raisedSurface,
          floatingMotion,
          "flex w-max max-w-[min(320px,calc(100vw-32px))] min-w-56 items-start gap-3 rounded-(--pn-r-3) border border-(--pn-line) p-3"
        )}
      >
        <PersonAvatar name={name} />
        <div className="flex min-w-0 flex-col gap-1.5">
          <p className="text-sm leading-5 font-semibold [overflow-wrap:anywhere]">
            <Sensitive>{name}</Sensitive>
          </p>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px] leading-5">
            <dt className="text-(--pn-fg-muted)">Username</dt>
            <dd className="[overflow-wrap:anywhere]">
              {username ? <Sensitive>{`@${username}`}</Sensitive> : <Unset />}
            </dd>
            <dt className="text-(--pn-fg-muted)">ID</dt>
            <dd className="font-mono tabular-nums">
              <Sensitive>{String(person.id)}</Sensitive>
            </dd>
          </dl>
        </div>
      </HoverCardContent>
    </HoverCard>
  )
}
