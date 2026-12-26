import { ArrowUpRight, BadgeCheck, Copy, History, KeyRound, type LucideIcon, UserRound } from "lucide-react"
import type { ReactNode } from "react"

import { CopyableText, Hint, PlatformGlyph, Sensitive, SensitiveLink, Unset } from "@/components/primitives"
import { telegramLabel, telegramUrl } from "@/features/people/people-format"
import { formatMemberNumber } from "@/features/soci/soci-format"
import { formatNumber } from "@/lib/format"
import { cn, cssVariables } from "@/lib/utils"

import { DOT, TabLink } from "./person-ui"
import {
  accountsSummary,
  type Contact,
  type Contacts,
  formatPhone,
  type HistoryEntry,
  historySummary,
  type PersonOrigin,
  type PersonTab,
  type PersonView,
  socioOf,
  socioSummary,
  type TabSummary,
  volunteerSummary,
} from "./person-view"

const TAB = {
  volunteer: { label: "Volunteer", icon: UserRound },
  socio: { label: "Socio", icon: BadgeCheck },
  accounts: { label: "Accounts", icon: KeyRound },
  history: { label: "History", icon: History },
} satisfies Record<PersonTab, { label: string; icon: LucideIcon }>

/**
 * Both rows of the card share one grid: as many columns as cells from 860px, two from 480px, and one (the contacts) or
 * two (the tabs) on phones. The 1px gaps show the card's line color, so cells need no borders of their own.
 */
const cells =
  "grid gap-px bg-(--pn-line) *:bg-(--pn-surface) @min-[480px]:grid-cols-2 @min-[480px]:@max-[859px]:*:last:odd:col-span-2 @min-[860px]:grid-cols-[repeat(var(--cells),minmax(0,1fr))]"

const count = (cells: number) => cssVariables({ "--cells": cells })

/**
 * The person at a glance, and the same for everyone: how to reach them, always in the same four places, then a tab per
 * record, each saying where it stands before it is opened.
 */
export function IdentityCard({
  view,
  contacts,
  history,
  tabs,
  current,
  origin,
}: {
  view: PersonView
  contacts: Contacts
  history: readonly HistoryEntry[]
  tabs: readonly PersonTab[]
  current: PersonTab
  origin: PersonOrigin
}) {
  const { mailbox, emails, phones, telegram } = contacts
  const slots = [mailbox, emails, phones, telegram].filter((contact) => contact !== undefined).length
  return (
    <section
      aria-label="Contacts and records"
      className="@container overflow-hidden rounded-(--pn-r-5) border border-(--pn-line) bg-(--pn-surface)"
    >
      <dl className={cells} style={count(slots)}>
        <MailboxSlot mailbox={mailbox} />
        {emails !== undefined ? <ContactSlot label="Contact email" contacts={emails} /> : null}
        {phones !== undefined ? <ContactSlot label="Phone" contacts={phones} format={formatPhone} /> : null}
        {telegram !== undefined ? <TelegramSlot telegram={telegram} /> : null}
      </dl>
      {/* One record alone needs no choice: the page is that record. */}
      {tabs.length > 1 ? (
        <nav aria-label="Records" className="border-t border-(--pn-line)">
          <ul className={cn(cells, "grid-cols-2")} style={count(tabs.length)}>
            {tabs.map((tab) => (
              <li key={tab} className="min-w-0">
                <RecordTab origin={origin} tab={tab} current={tab === current}>
                  <TabContent tab={tab} view={view} history={history} current={tab === current} />
                </RecordTab>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </section>
  )
}

/* ---------------------------------------------------------------------------------------------- Contacts */

const slotIcon =
  "pointer-events-none ml-auto size-3.5 shrink-0 text-(--pn-fg-subtle) group-hover/value:text-(--pn-accent)"
/** A value is pressed anywhere on its line, icon included; alone in its slot, anywhere on the slot. */
const wholeLine = "static after:absolute after:inset-0 max-shell:after:inset-0"

function Slot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="relative flex min-w-0 flex-col gap-0.5 px-4 py-2.5 transition-[background-color] duration-120 has-[a,button]:hover:bg-(--pn-hover) @min-[480px]:py-3.5">
      <dt className="text-xs text-(--pn-fg-muted)">{label}</dt>
      <dd className="flex min-w-0 flex-1 flex-col gap-1 text-[14px] leading-5 font-medium">{children}</dd>
    </div>
  )
}

/** Not "—", which is a record saying there is none: nothing the viewer reads says either way. */
function NotKnown() {
  return <span className="font-normal text-(--pn-fg-muted)">Not known</span>
}

function CopyLine({
  value,
  what,
  shown = value,
  note,
  alone,
}: {
  value: string
  what: string
  shown?: string
  note?: string
  alone: boolean
}) {
  return (
    <span className={cn("group/value flex min-w-0 items-center gap-2", !alone && "relative")}>
      <Hint overflowOnly label={<Sensitive>{shown}</Sensitive>}>
        <span className="flex min-w-0 flex-col">
          <CopyableText value={value} what={what} className={wholeLine}>
            <Sensitive>{shown}</Sensitive>
          </CopyableText>
          {note ? <span className="text-xs font-normal text-(--pn-fg-muted)">{note}</span> : null}
        </span>
      </Hint>
      <Copy aria-hidden strokeWidth={1.75} className={slotIcon} />
    </span>
  )
}

function MailboxSlot({ mailbox }: { mailbox: Contacts["mailbox"] }) {
  return (
    <Slot label="PoliNetwork email">
      {mailbox ? (
        <CopyLine
          value={mailbox.value}
          what="PoliNetwork email"
          note={mailbox.deleted ? "Account deleted" : undefined}
          alone
        />
      ) : (
        <NotKnown />
      )}
    </Slot>
  )
}

function ContactSlot({
  label,
  contacts,
  format = (value) => value,
}: {
  label: string
  contacts: readonly Contact[] | "mailbox" | null
  format?: (value: string) => string
}) {
  if (contacts === null || contacts === "mailbox")
    return (
      <Slot label={label}>
        {contacts ? <span className="font-normal text-(--pn-fg-muted)">Same as PoliNetwork email</span> : <NotKnown />}
      </Slot>
    )
  // Which record a value comes from matters only when there are two, or when the one email isn't a contact email.
  const named = contacts.length > 1
  return (
    <Slot label={label}>
      {contacts.length ? (
        contacts.map(({ value, from }) => (
          <CopyLine
            key={value}
            value={value}
            shown={format(value)}
            what={label}
            note={named || (label === "Contact email" && from !== "Volunteer profile") ? from : undefined}
            alone={contacts.length === 1}
          />
        ))
      ) : (
        <Unset />
      )}
    </Slot>
  )
}

function TelegramSlot({ telegram }: { telegram: Exclude<Contacts["telegram"], undefined> }) {
  return (
    <Slot label="Telegram">
      {telegram === null ? (
        <NotKnown />
      ) : telegram !== "none" ? (
        <span className="group/value flex min-w-0 items-center gap-2">
          <SensitiveLink
            href={telegramUrl(telegram)}
            {...(telegram.username ? { target: "_blank", rel: "noreferrer" } : {})}
            className="flex min-w-0 items-center gap-1.5 after:absolute after:inset-0"
          >
            <PlatformGlyph platform="tg" className="size-4 shrink-0" />
            <span className="truncate">
              <Sensitive>{telegramLabel(telegram)}</Sensitive>
            </span>
          </SensitiveLink>
          <ArrowUpRight aria-hidden strokeWidth={1.75} className={slotIcon} />
        </span>
      ) : (
        <span className="font-normal text-(--pn-fg-muted)">Not linked</span>
      )}
    </Slot>
  )
}

/* -------------------------------------------------------------------------------------------------- Tabs */

function RecordTab({
  origin,
  tab,
  current,
  children,
}: {
  origin: PersonOrigin
  tab: PersonTab
  current: boolean
  children: ReactNode
}) {
  return (
    <TabLink
      origin={origin}
      tab={tab}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex h-full flex-col gap-1 px-4 py-3.5 transition-[background-color] duration-120 focus-visible:-outline-offset-2",
        current
          ? "bg-(--pn-accent-soft) after:absolute after:inset-x-0 after:bottom-0 after:h-[3px] after:bg-(--pn-accent-solid)"
          : "hover:bg-(--pn-hover)"
      )}
    >
      {children}
    </TabLink>
  )
}

function summaryOf(tab: PersonTab, view: PersonView): TabSummary | null {
  switch (tab) {
    case "volunteer":
      return view.record ? volunteerSummary(view.record, view.suggested) : null
    case "socio":
      return view.socio ? socioSummary(view.socio) : null
    case "accounts":
      return accountsSummary(view)
    case "history":
      return historySummary(view)
  }
}

function TabContent({
  tab,
  view,
  history,
  current,
}: {
  tab: PersonTab
  view: PersonView
  history: readonly HistoryEntry[]
  current: boolean
}) {
  const { label, icon: Icon } = TAB[tab]
  const summary = summaryOf(tab, view)
  const socio = tab === "socio" ? socioOf(view) : null
  if (!summary) return null
  const { headline, empty, detail, tone, personal } = summary
  const urgent = tone === "warning" || tone === "danger"
  return (
    <>
      <span className="flex items-center gap-1.5 text-[13px] leading-5 text-(--pn-fg-muted)">
        <Icon aria-hidden strokeWidth={1.75} className={cn("size-4 shrink-0", current && "text-(--pn-accent)")} />
        <span className={cn("truncate", current && "font-medium text-(--pn-accent)")}>{label}</span>
        <span className="ml-auto font-mono text-xs tabular-nums">
          {socio ? <Sensitive>{formatMemberNumber(socio.number)}</Sensitive> : null}
          {tab === "history" && history.length ? formatNumber(history.length) : null}
        </span>
      </span>
      <Hint overflowOnly label={headline}>
        <span
          className={cn(
            "line-clamp-2 text-[15px] leading-[22px] font-semibold tracking-[-0.005em] @min-[480px]:line-clamp-1",
            empty && "font-medium text-(--pn-fg-muted)"
          )}
        >
          {headline}
        </span>
      </Hint>
      {detail ? (
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-(--pn-fg-muted)">
          {/* A gray dot would say nothing: only a status that is good, moving or wrong gets one. */}
          {tone === "neutral" ? null : <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} />}
          <span className={cn("truncate", urgent && "font-medium text-(--pn-fg)")}>
            {personal ? <Sensitive>{detail}</Sensitive> : detail}
          </span>
        </span>
      ) : null}
    </>
  )
}
