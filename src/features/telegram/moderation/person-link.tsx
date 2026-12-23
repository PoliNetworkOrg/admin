import { Link } from "@tanstack/react-router"

import { Hint, Sensitive, sensitive } from "@/components/primitives"
import { useCan } from "@/components/shell"
import { cn } from "@/lib/utils"

import { personName } from "./moderation-copy"
import type { ItemPerson, ModerationItem } from "./moderation.contract"

type PersonLinkProps = { person: Pick<ItemPerson, "id" | "name">; className?: string }

/** A group's title, which anyone may read; the ID of one without a title is hidden in privacy mode. */
export function ChatName({ chat }: { chat: ModerationItem["chat"] }) {
  return chat.title || sensitive`Chat ${chat.id}`
}

/** A Telegram user's name, leading to their page for who may read it. */
export function PersonLink({ person, className }: PersonLinkProps) {
  const canOpen = useCan("tg:users:read")
  const name = <Sensitive>{personName(person)}</Sensitive>
  return (
    <Hint overflowOnly label={name}>
      {canOpen ? (
        <Link
          to="/dashboard/telegram/users/$userId"
          params={{ userId: String(person.id) }}
          className={cn(
            "min-w-0 truncate transition-[color] duration-120 hover:text-(--pn-accent) hover:underline hover:underline-offset-2",
            className
          )}
        >
          {name}
        </Link>
      ) : (
        <span className={cn("min-w-0 truncate", className)}>{name}</span>
      )}
    </Hint>
  )
}
