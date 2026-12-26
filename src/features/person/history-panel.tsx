import { useState } from "react"

import { buttonMotion, Chip, SectionCard, SectionEmpty, SegmentedControl, Sensitive } from "@/components/primitives"
import { Button } from "@/components/ui/button"
import { actorName } from "@/features/people/people-format"
import { PersonAvatar, Row, Rows } from "@/features/people/people-ui"
import type { PersonRow } from "@/features/people/types"
import { formatDateTime, formatNumber } from "@/lib/format"

import { RetryAlert } from "./person-ui"
import type { HistoryEntry } from "./person-view"

const SOURCES = { volunteer: "Volunteer", socio: "Socio" } as const
type Filter = "all" | HistoryEntry["source"]

/** Enough to see what happened lately; the rest is one click away. */
const FIRST = 20

/** Who changed what, from the People record and the Libro Soci together. */
export function HistoryPanel({
  entries,
  unread,
  people,
}: {
  entries: readonly HistoryEntry[]
  /** The records whose changes couldn't be read. */
  unread: readonly HistoryEntry["source"][]
  /** Names who did what; `null` when it couldn't be read. */
  people: readonly PersonRow[] | null
}) {
  const [filter, setFilter] = useState<Filter>("all")
  const [all, setAll] = useState(false)
  const both = (["volunteer", "socio"] as const).every((source) => entries.some((entry) => entry.source === source))
  const matching = entries.filter((entry) => !both || filter === "all" || entry.source === filter)
  const shown = all ? matching : matching.slice(0, FIRST)

  return (
    <>
      {unread.length || !people ? (
        <RetryAlert>
          {unread.length
            ? `The ${unread.length === 2 ? "People record and the Libro Soci" : unread[0] === "socio" ? "Libro Soci" : "People record"} can't be read right now, so the changes there aren't listed.`
            : "The People records can't be read right now, so who made a change may show as an account ID."}
        </RetryAlert>
      ) : null}
      <SectionCard
        title="Changes"
        padding="flush"
        action={
          both ? (
            <SegmentedControl
              label="Show changes to"
              items={[
                { value: "all", label: "All" },
                { value: "volunteer", label: SOURCES.volunteer },
                { value: "socio", label: SOURCES.socio },
              ]}
              value={filter}
              onValueChange={setFilter}
            />
          ) : undefined
        }
        footer={
          shown.length < matching.length ? (
            <Button size="sm" variant="ghost" className={buttonMotion} onClick={() => setAll(true)}>
              Show {formatNumber(matching.length - shown.length)} earlier
            </Button>
          ) : undefined
        }
      >
        {matching.length ? (
          <Rows>
            {shown.map((entry) => {
              const actor = actorName(entry.actor, people ?? [])
              return (
                <Row
                  key={`${entry.source}-${entry.at}-${entry.text}`}
                  lead={<PersonAvatar name={actor} size={24} />}
                  title={
                    <span className="font-normal [overflow-wrap:anywhere]">
                      <span className="font-medium">
                        <Sensitive>{actor}</Sensitive>
                      </span>{" "}
                      {/* Free text ends up in it, such as why a receipt was rejected. */}
                      <Sensitive>{entry.text}</Sensitive>
                    </span>
                  }
                  meta={formatDateTime(new Date(entry.at))}
                  end={both && filter === "all" ? <Chip>{SOURCES[entry.source]}</Chip> : undefined}
                />
              )
            })}
          </Rows>
        ) : (
          <SectionEmpty
            title={unread.length ? "Nothing to show" : "No changes found"}
            hint="People and the Libro Soci keep the changes of their own records."
          />
        )}
      </SectionCard>
    </>
  )
}
