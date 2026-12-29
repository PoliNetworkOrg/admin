import { Link } from "@tanstack/react-router"
import { ToggleRight, Trash2 } from "lucide-react"

import { buttonMotion, Chip, EmptyState, inlineLink, Sensitive, StatusBadge } from "@/components/primitives"
import { PageBar, PageContent, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { formatDay } from "@/features/people/people-format"
import { useDialog } from "@/features/people/people-hooks"
import { formatDateTime } from "@/lib/format"

import { SwitchDialog } from "./switch-dialog"
import type { Switch } from "./types"

export const SWITCHES_DESCRIPTION = "Backend features that Master Admins turn on and off, without a release"

/**
 * The backend's switches. `audit:read` reads them; `switches:manage` (Master Admins) also gets a button per switch,
 * which opens `SwitchDialog`. The page shows only what the backend answered: a change appears once it is saved.
 */
export function SwitchesPage({ switches }: { switches: Switch[] }) {
  const canManage = useCan("switches:manage")
  const dialog = useDialog<Switch>()

  return (
    <>
      <PageBar description={SWITCHES_DESCRIPTION} />
      <PageContent>
        {switches.length === 0 ? (
          <EmptyState icon={ToggleRight} title="No switches yet" text="The backend's code declares them." />
        ) : (
          <ul
            aria-label="Switches"
            className="divide-y divide-(--pn-line) overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)"
          >
            {switches.map((item) => (
              <SwitchRow key={item.name} item={item} onChange={canManage ? () => dialog.show(item) : undefined} />
            ))}
          </ul>
        )}
      </PageContent>
      {dialog.target ? (
        <SwitchDialog key={dialog.key} open={dialog.open} onOpenChange={dialog.onOpenChange} item={dialog.target} />
      ) : null}
    </>
  )
}

/** One switch; without `onChange` its state is only text. */
function SwitchRow({ item, onChange }: { item: Switch; onChange: (() => void) | undefined }) {
  return (
    <li className="flex items-start justify-between gap-x-8 gap-y-4 p-5 max-shell:flex-col max-shell:p-4">
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <h2 className="text-[15px] leading-[22px] font-semibold">{item.title}</h2>
          <StatusBadge tone={item.on ? "success" : "neutral"}>{item.on ? "On" : "Off"}</StatusBadge>
          {item.deletes ? (
            <Chip>
              <Trash2 aria-hidden />
              Deletes data
            </Chip>
          ) : null}
        </div>
        <p className="max-w-[72ch] text-[14px] leading-5 text-pretty">{item.description}</p>
        {item.waitsFor && !item.on ? (
          <p className="max-w-[72ch] text-[13px] leading-5 text-pretty">Waiting for: {item.waitsFor}</p>
        ) : null}
        {item.reviewDue && !item.permanent ? (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5">
            <StatusBadge tone="warning">Review due</StatusBadge>
            <span>
              {item.reviewBy ? `Since ${formatDay(item.reviewBy)}. ` : ""}Decide in{" "}
              <a href={item.issue} target="_blank" rel="noreferrer" className={`${inlineLink} tap-target`}>
                its issue
                <span className="sr-only"> about {item.title}</span>
              </a>{" "}
              whether to keep it.
            </span>
          </p>
        ) : null}
        <LastChange item={item} />
      </div>
      {onChange ? (
        <Button variant="outline" size="sm" className={`${buttonMotion} shrink-0 max-shell:w-full`} onClick={onChange}>
          {item.on ? "Turn off" : "Turn on"}
          <span className="sr-only"> {item.title}</span>
        </Button>
      ) : null}
    </li>
  )
}

/**
 * Who last changed it, when and why (nobody, for a value that an earlier release or a migration copied from another
 * setting), and the way to its earlier changes in the audit log.
 */
function LastChange({ item }: { item: Switch }) {
  const { changed } = item
  return (
    <p className="max-w-[72ch] text-[13px] leading-5 text-pretty text-(--pn-fg-muted) [overflow-wrap:anywhere]">
      {changed === null ? (
        "Default"
      ) : (
        <>
          {changed.bySub === null ? (
            "Carried over from an earlier setting"
          ) : (
            <>
              Last changed by <Sensitive>{changed.byName ?? changed.bySub}</Sensitive>
            </>
          )}
          {` on ${formatDateTime(changed.at)}`}
          {changed.reason ? (
            <>
              : <Sensitive>{changed.reason}</Sensitive>
            </>
          ) : null}
        </>
      )}
      {" · "}
      <Link
        to="/dashboard/audit-log"
        search={{ targetType: "switches.switch", targetId: item.name }}
        className={`${inlineLink} tap-target`}
      >
        History
        <span className="sr-only"> of {item.title}</span>
      </Link>
    </p>
  )
}
