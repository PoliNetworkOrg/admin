import { useNavigate } from "@tanstack/react-router"

import { FilterMenu, SegmentedControl } from "@/components/primitives"
import { PageBar, PageContent, Toolbar } from "@/components/shell"

import { HandledItems } from "./handled-items"
import { KIND, KIND_ORDER, LOG_TYPE_LABEL } from "./moderation-copy"
import { ModerationLog } from "./moderation-log"
import {
  type ItemKind,
  type ItemPage,
  LOG_TYPES,
  type LogInput,
  type LogPage,
  type LogType,
  type ModerationItem,
  type OpenCounts,
} from "./moderation.contract"
import { OpenItems } from "./open-items"

export const MODERATION_VIEWS = ["open", "handled", "log"] as const
export type ModerationView = (typeof MODERATION_VIEWS)[number]

const VIEW = {
  open: { label: "To handle", description: "What the bot asks moderators to decide, here or in Telegram" },
  handled: { label: "Handled", description: "How each card ended, wherever it was decided" },
  log: { label: "Log", description: "Bans, kicks and mutes in every group, by people and by the bot" },
} satisfies Record<ModerationView, { label: string; description: string }>

export type ModerationData =
  | { view: "open"; counts: OpenCounts; items: Record<ItemKind, ModerationItem[]> }
  | { view: "handled"; kind: ItemKind | undefined; page: ItemPage }
  | { view: "log"; filters: Pick<LogInput, "type" | "view">; page: LogPage }

type ModerationPageProps = {
  data: ModerationData
  /** The views the user may open: the cards and the log have separate permissions. */
  views: readonly ModerationView[]
}

/** Telegram › Moderation: the cards waiting for a decision, those that ended, and the moderation log. */
export function ModerationPage({ data, views }: ModerationPageProps) {
  return (
    <>
      <PageBar
        description={VIEW[data.view].description}
        left={
          views.length > 1 || data.view !== "open" ? (
            <Toolbar
              lead={views.length > 1 && <ViewControl view={data.view} views={views} />}
              filters={<Filters data={data} />}
            />
          ) : undefined
        }
      />
      <PageContent>
        {data.view === "open" && <OpenItems counts={data.counts} items={data.items} />}
        {data.view === "handled" && <HandledItems page={data.page} kind={data.kind} />}
        {data.view === "log" && <ModerationLog page={data.page} filters={data.filters} />}
      </PageContent>
    </>
  )
}

function ViewControl({ view, views }: { view: ModerationView; views: readonly ModerationView[] }) {
  const navigate = useNavigate({ from: "/dashboard/telegram/moderation" })
  return (
    <SegmentedControl
      label="View"
      items={views.map((value) => ({ value, label: VIEW[value].label }))}
      value={view}
      // Each view has its own filters: they don't follow.
      onValueChange={(next) => void navigate({ search: next === "open" ? {} : { view: next } })}
    />
  )
}

function Filters({ data }: { data: ModerationData }) {
  const navigate = useNavigate({ from: "/dashboard/telegram/moderation" })
  if (data.view === "handled")
    return (
      <FilterMenu<ItemKind>
        label="Type"
        allLabel="Any type"
        options={KIND_ORDER.map((value) => ({ value, label: KIND[value].one }))}
        value={data.kind ?? null}
        onChange={(kind) => void navigate({ search: (prev) => ({ ...prev, kind: kind ?? undefined }), replace: true })}
      />
    )
  if (data.view === "log")
    return (
      <>
        <FilterMenu<LogType>
          label="Action"
          allLabel="Any action"
          options={LOG_TYPES.map((value) => ({ value, label: LOG_TYPE_LABEL[value] }))}
          value={data.filters.type ?? null}
          onChange={(type) =>
            void navigate({ search: (prev) => ({ ...prev, type: type ?? undefined }), replace: true })
          }
        />
        <FilterMenu<NonNullable<LogInput["view"]>>
          label="By"
          allLabel="Anyone"
          options={[
            { value: "people", label: "People" },
            { value: "automatic", label: "Moderation bot" },
            { value: "review", label: "To check" },
          ]}
          value={data.filters.view ?? null}
          onChange={(by) => void navigate({ search: (prev) => ({ ...prev, by: by ?? undefined }), replace: true })}
        />
      </>
    )
  return null
}
