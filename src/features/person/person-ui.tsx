import { Link, useRouter } from "@tanstack/react-router"
import { ChevronRight, Copy } from "lucide-react"
import { type ComponentProps, type ReactNode, useId, useState } from "react"

import {
  buttonMotion,
  CopyableText,
  InlineAlert,
  LoadingButton,
  Reveal,
  SectionCard,
  type StatusTone,
} from "@/components/primitives"
import { cn } from "@/lib/utils"

import type { PersonOrigin, PersonTab } from "./person-view"

/** The status dot's fill, and the text next to it when the tone asks for attention. */
export const DOT = {
  neutral: "bg-(--pn-fg-subtle)",
  brand: "bg-(--pn-accent)",
  success: "bg-(--pn-success-solid)",
  warning: "bg-(--pn-warning-solid)",
  danger: "bg-(--pn-danger-solid)",
} satisfies Record<StatusTone, string>

/** A tab is the page's own address with `?tab=`, whichever list it was opened from; Back still leads to that list. */
export function TabLink({
  origin,
  tab,
  ...props
}: { origin: PersonOrigin; tab: PersonTab } & Pick<ComponentProps<"a">, "className" | "aria-current" | "children">) {
  const link = { ...props, search: { tab }, replace: true, resetScroll: false }
  switch (origin.kind) {
    case "record":
      return <Link to="/dashboard/people/$personId" params={{ personId: origin.personId }} {...link} />
    case "socio":
      return <Link to="/dashboard/people/soci/$number" params={{ number: origin.number }} {...link} />
    case "member":
      return <Link to="/dashboard/azure/members/$memberId" params={{ memberId: origin.memberId }} {...link} />
  }
}

/** Lists on the left, facts on the right; one column below 1100px. */
export function PanelColumns({ main, aside }: { main: ReactNode; aside: ReactNode }) {
  return (
    <div className="grid items-start gap-4 desk:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">{main}</div>
      <div className="flex min-w-0 flex-col gap-4">{aside}</div>
    </div>
  )
}

/** A value that is copied on click, with the icon that says so. */
export function CopyValue({
  value,
  what,
  children,
  className,
}: {
  value: string
  what: string
  /** Shown instead of `value`, through `Sensitive` when it is personal. */
  children?: ReactNode
  className?: string
}) {
  return (
    <span className={cn("group/copy relative inline-flex max-w-full min-w-0 items-center gap-1.5", className)}>
      {/* The press area is the whole line, icon included: the button itself is only its text. */}
      <CopyableText value={value} what={what} className="static after:absolute after:inset-0 max-shell:after:inset-x-0">
        {children}
      </CopyableText>
      <Copy
        aria-hidden
        strokeWidth={1.75}
        className="pointer-events-none size-3.5 shrink-0 text-(--pn-fg-subtle) group-hover/copy:text-(--pn-accent)"
      />
    </span>
  )
}

/** The last row of a list card, or a card of its own: what is settled, past or rarely needed, one click away. */
export function Disclosure({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div className="not-first:border-t not-first:border-(--pn-line)">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center gap-2 px-4 py-2 text-left text-[13px] transition-[background-color] duration-120 hover:bg-(--pn-hover) focus-visible:-outline-offset-2"
      >
        <ChevronRight
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-(--pn-fg-muted) transition-transform duration-150 ease-(--pn-ease-out) motion-reduce:transition-none",
            open && "rotate-90"
          )}
        />
        <span className="font-medium">{label}</span>
        {note ? <span className="ml-auto text-(--pn-fg-muted)">{note}</span> : null}
      </button>
      <div id={id}>
        <Reveal open={open} lazy>
          <div className="border-t border-(--pn-line)">{children}</div>
        </Reveal>
      </div>
    </div>
  )
}

/** Why one of the person's records isn't here, and what would show it. */
export function MissingRecord({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <SectionCard title={title} action={action}>
      <div className="max-w-[72ch] text-[14px] leading-[22px] text-pretty text-(--pn-fg-muted)">{children}</div>
    </SectionCard>
  )
}

/**
 * Something that couldn't be read: only the tab that needs it says so, with a way to read the page again, or only what
 * is missing with `onRetry`.
 */
export function RetryAlert({
  onRetry,
  className,
  children,
}: {
  onRetry?: () => void
  className?: string
  children: ReactNode
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  async function retry() {
    if (onRetry) return onRetry()
    setPending(true)
    try {
      await router.invalidate({ sync: true })
    } catch (error) {
      console.error(error)
    }
    setPending(false)
  }

  return (
    <InlineAlert
      tone="warning"
      className={className}
      action={
        <LoadingButton
          size="sm"
          variant="outline"
          className={buttonMotion}
          pending={pending}
          onClick={() => void retry()}
        >
          Try again
        </LoadingButton>
      }
    >
      {children}
    </InlineAlert>
  )
}
