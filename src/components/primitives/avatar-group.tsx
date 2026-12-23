import { CustomScrollbar } from "@/components/primitives/custom-scrollbar"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"

import { Hint, TOOLTIP_DELAY } from "./hint"
import { buttonMotion, floatingMotion, raisedSurface } from "./motion"
import { Sensitive, SensitiveDetails, useUnlessPrivate } from "./sensitive"

export type AvatarPerson = { id: string | number; name: string }

/**
 * First and last initials of `name`; with an empty name, of the email's local part ("lorenzo.corallo@…" →
 * "LC"); "?" when both are empty.
 */
export function initialsOf(name: string, email = ""): string {
  const words = (name.trim() ? name.trim().split(/\s+/) : (email.split("@")[0] ?? "").split(/[._-]+/)).filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return letters.map((word) => word.charAt(0).toLocaleUpperCase()).join("") || "?"
}

const avatarRing = "size-6 ring-2 ring-(--pn-surface)"

function PersonAvatar({ person, className }: { person: AvatarPerson; className?: string }) {
  return (
    <Avatar size="sm" className={className}>
      <AvatarFallback className="bg-(--pn-muted) text-[10px]! leading-none font-medium tracking-[-0.01em] text-(--pn-fg-muted)">
        <Sensitive>{initialsOf(person.name)}</Sensitive>
      </AvatarFallback>
    </Avatar>
  )
}

type AvatarGroupProps = {
  people: AvatarPerson[]
  max?: number
  /** Names the popover's list, e.g. "Members of Soci 2026/27". */
  listLabel?: string
  className?: string
}

/**
 * Up to `max` 24px avatars with name tooltips, then a "+N" chip whose popover (on hover, or on click/Enter) lists the
 * hidden members in one scrollable column (avatar and name), so long groups never become a wall of names.
 */
export function AvatarGroup({ people, max = 7, listLabel = "Members", className }: AvatarGroupProps) {
  const shown = people.slice(0, max)
  const rest = people.slice(max)
  const unlessPrivate = useUnlessPrivate()

  return (
    // Overlap uses fixed margins, not `space-x`: an open popover inserts focus guards beside its trigger, and sibling
    // spacing would then shift the row.
    <div className={cn("flex items-center", className)}>
      <span
        role="img"
        aria-label={unlessPrivate(shown.map((person) => person.name).join(", "), "Hidden people")}
        className="flex items-center"
      >
        {shown.map((person, index) => (
          <Hint key={person.id} label={<Sensitive>{person.name}</Sensitive>}>
            <PersonAvatar person={person} className={cn(avatarRing, index > 0 && "-ml-0.5")} />
          </Hint>
        ))}
      </span>
      {rest.length > 0 && (
        <Popover>
          <PopoverTrigger
            openOnHover
            delay={TOOLTIP_DELAY}
            closeDelay={150}
            aria-label={unlessPrivate(`Show ${pluralize(rest.length, "more member")}`, "Show more members")}
            className={cn(
              buttonMotion,
              "relative -ml-0.5 inline-flex h-6 min-w-6 cursor-pointer items-center justify-center rounded-(--pn-r-full) border border-(--pn-line-strong) bg-(--pn-muted) px-1.5 text-[11px] font-medium text-(--pn-fg-muted) tabular-nums ring-2 ring-(--pn-surface) transition-[color,border-color] hover:border-(--pn-hover-line) hover:text-(--pn-fg) data-popup-open:border-(--pn-fg-subtle) data-popup-open:text-(--pn-fg)"
            )}
          >
            +<Sensitive>{rest.length}</Sensitive>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            sideOffset={8}
            aria-label={listLabel}
            className={cn(raisedSurface, floatingMotion, "w-64 gap-0 rounded-(--pn-r-4) p-0")}
          >
            <p className="border-b border-(--pn-line) px-3 py-2 text-xs text-(--pn-fg-muted) tabular-nums">
              <SensitiveDetails>{pluralize(rest.length, "more member")}</SensitiveDetails>
            </p>
            <CustomScrollbar
              as="ul"
              className="max-h-[min(20rem,var(--available-height))]"
              viewportClassName="overscroll-contain py-1"
            >
              {rest.map((person) => (
                <li key={person.id} className="flex h-9 items-center gap-2.5 px-3">
                  <PersonAvatar person={person} className="size-6 shrink-0" />
                  <Hint overflowOnly label={<Sensitive>{person.name}</Sensitive>}>
                    <span className="truncate text-[13px] text-(--pn-fg)">
                      <Sensitive>{person.name}</Sensitive>
                    </span>
                  </Hint>
                </li>
              ))}
            </CustomScrollbar>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
