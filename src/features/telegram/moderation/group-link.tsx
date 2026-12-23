import { Link } from "@tanstack/react-router"

import { cn } from "@/lib/utils"

import type { ModerationItem } from "./moderation.contract"
import { ChatName } from "./person-link"

type GroupLinkProps = { chat: ModerationItem["chat"]; className?: string }

/** A group's name, leading to it in Telegram > Groups. Without a title there is nothing to find it by. */
export function GroupLink({ chat, className }: GroupLinkProps) {
  if (!chat.title)
    return (
      <span className={className}>
        <ChatName chat={chat} />
      </span>
    )
  return (
    <Link
      to="/dashboard/telegram/groups"
      search={{ q: chat.title }}
      className={cn(
        "underline decoration-(--pn-line-strong) underline-offset-3 transition-[color,text-decoration-color] duration-120 hover:text-(--pn-accent) hover:decoration-current",
        className
      )}
    >
      {chat.title}
    </Link>
  )
}
