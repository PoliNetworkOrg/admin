import { Link } from "@tanstack/react-router"
import { Plus, Tags } from "lucide-react"
import { useState } from "react"

import {
  buttonMotion,
  EmptyState,
  labelDisplayName,
  labelKind,
  RecordHeader,
  SectionHeading,
} from "@/components/primitives"
import { type PageBarBack, PageBar, PageContent, SearchField, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import type { GroupLabel } from "@/features/group-labels/types"
import type { ShortLinksStatus } from "@/features/groups/short-links"
import type { GroupWithLabels, TgGroup } from "@/lib/api/types"
import { pluralize } from "@/lib/format"

import { AddGroupToLabelDialog } from "./add-group-to-label-dialog"
import { CombinedGroupsTable } from "./combined-groups-table"
import { GROUP_SEARCH_PLACEHOLDER, useLabelGroups } from "./label-groups"
import { PublishTagGroupsDialog } from "./publish-tag-groups-dialog"

const back: PageBarBack = { label: "labels", link: { to: "/dashboard/web/group-labels" } }

type TagGroupsPageProps = {
  /** An attribute or a `release-` publication; categories redirect to their browser page in the route. */
  tag: string
  labels: GroupLabel[]
  groups: GroupWithLabels[]
  tgGroups: TgGroup[]
  shortLinks: ShortLinksStatus | null
}

/** One flat tag's groups: the category node layout without sub-categories. */
export function TagGroupsPage({ tag, labels, groups, tgGroups, shortLinks }: TagGroupsPageProps) {
  const canWrite = useCan("groups:labels:write")
  const canTelegram = useCan("tg:groups:manage")
  const canWhatsapp = useCan("wa:groups:manage")
  const [query, setQuery] = useState("")
  const [addOpen, setAddOpen] = useState(false)

  const label = labels.find((candidate) => candidate.label === tag) ?? null
  const { rows, visible, searching } = useLabelGroups({ label: tag, query, groups, tgGroups, shortLinks })
  const kind = labelKind(tag)
  const title = labelDisplayName(tag)

  if (kind === "category" || (!label && rows.length === 0)) {
    return (
      <>
        <PageBar back={back} context="Labels" />
        <PageContent width="wide">
          <h1 className="sr-only">Tag not found</h1>
          <EmptyState
            icon={Tags}
            title="Tag not found"
            text="It may have been published, renamed or deleted."
            action={
              <Button
                variant="outline"
                size="sm"
                nativeButton={false}
                render={<Link to="/dashboard/web/group-labels" />}
                className={buttonMotion}
              >
                Go to labels
              </Button>
            }
          />
        </PageContent>
      </>
    )
  }

  const publication = kind === "publication"
  const publishable = publication && rows.length > 0

  return (
    <>
      <PageBar
        back={back}
        context={publication ? "Publications" : "Attributes"}
        right={
          canWrite && (
            <>
              <Button
                variant={publishable ? "outline" : "default"}
                size="sm"
                onClick={() => setAddOpen(true)}
                className={buttonMotion}
              >
                <Plus aria-hidden data-icon="inline-start" />
                Add group
              </Button>
              {publication && rows.every((row) => (row.type === "tg" ? canTelegram : canWhatsapp)) && (
                <PublishTagGroupsDialog tag={tag} rows={rows} />
              )}
            </>
          )
        }
      />
      <PageContent width="wide">
        <div className="flex flex-col gap-8">
          <RecordHeader
            title={title}
            dot={label?.color}
            meta={
              publication ? (
                "Publishing makes these groups visible and clears this tag."
              ) : (
                <span className="tabular-nums">{pluralize(rows.length, "group")} with this attribute.</span>
              )
            }
            description={label?.description}
          />

          <section className="flex flex-col gap-3" aria-labelledby="tag-groups">
            <SectionHeading
              id="tag-groups"
              title="Groups"
              action={
                <SearchField
                  value={query}
                  onChange={setQuery}
                  placeholder={GROUP_SEARCH_PLACEHOLDER}
                  className="w-70 max-sm:w-40"
                />
              }
            />
            <CombinedGroupsTable
              search={query}
              rows={visible}
              labels={labels}
              tgGroups={tgGroups}
              shortLinks={shortLinks}
              canWrite={canWrite}
              empty={
                searching ? (
                  <EmptyState
                    icon={Tags}
                    title="No groups match"
                    text="Try a different group name or tag."
                    action={
                      <Button variant="ghost" size="sm" onClick={() => setQuery("")} className={buttonMotion}>
                        Clear search
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    icon={Tags}
                    title={`No groups tagged ${title}`}
                    text="Add existing groups to this tag to start using it."
                    action={
                      canWrite && (
                        <Button variant="outline" size="sm" onClick={() => setAddOpen(true)} className={buttonMotion}>
                          <Plus aria-hidden data-icon="inline-start" />
                          Add group
                        </Button>
                      )
                    }
                  />
                )
              }
            />
          </section>
        </div>
      </PageContent>

      <AddGroupToLabelDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        path={tag}
        labels={labels}
        groups={groups}
        tgGroups={tgGroups}
        shortLinks={shortLinks}
        allowCreate={false}
      />
    </>
  )
}
