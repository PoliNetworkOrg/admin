import { useRouter } from "@tanstack/react-router"
import { useServerFn } from "@tanstack/react-start"
import { ArrowLeft } from "lucide-react"
import { useId, useMemo, useState } from "react"

import {
  buttonMotion,
  checkboxControl,
  fieldControl,
  fieldHintId,
  FormDialog,
  FormField,
  LabelTreeSelector,
  NavCard,
} from "@/components/primitives"
import { appToast, useCan } from "@/components/shell"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { DEFAULT_GROUP_LABEL_COLOR } from "@/features/group-labels/group-labels.constants"
import { createGroupLabel, tagGroup } from "@/features/group-labels/group-labels.functions"
import { focusFieldSoon, useResetOnOpen } from "@/features/group-labels/label-name-field"
import { formatLabelBreadcrumb } from "@/features/group-labels/label-tree"
import type { GroupLabel } from "@/features/group-labels/types"
import { getSuggestions } from "@/features/group-suggestions/group-suggestions.functions"
import { suggestionsByGroup } from "@/features/group-suggestions/suggestion-format"
import { useLabelGroupsCall } from "@/features/group-suggestions/use-label-groups-call"
import { type PickedGroup, GroupPicker, pickedKey } from "@/features/groups/group-picker"
import { ShortLinkDialog } from "@/features/groups/short-link-dialog"
import type { ShortLinksStatus } from "@/features/groups/short-links"
import { useLoaded } from "@/features/people/people-hooks"
import { createWhatsappGroup } from "@/features/whatsapp/groups.functions"
import { isValidWhatsappInviteLink, WHATSAPP_INVITE_LINK_MAX } from "@/features/whatsapp/whatsapp.validation"
import type { GroupWithLabels, TgGroup } from "@/lib/api/types"
import { errorMessage } from "@/lib/errors"
import { pluralize } from "@/lib/format"
import { cn } from "@/lib/utils"

import { useTelegramTags } from "./label-groups"

type Step = "choose" | "new" | "existing"

const TITLE_MAX = 200
const LINK_ERROR = "Enter a valid WhatsApp group invite link."
const descriptions = {
  choose: "Create a brand new group, or categorize groups that already exist.",
  new: "There's no bot managing WhatsApp groups yet, so this is just a manual record.",
  existing: "Pick one or more groups to categorize.",
} satisfies Record<Step, string>

/** The pending suggestions that would file a group here: "no-reco" has its own kind. */
function suggestionsFor(path: string) {
  return path === "no-reco" ? { kinds: ["no_reco" as const] } : { kinds: ["label" as const], label: path }
}

type AddGroupToLabelDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The category path or tag the groups get. */
  path: string
  labels: GroupLabel[]
  groups: GroupWithLabels[]
  tgGroups: TgGroup[]
  /** With short links, a new group is followed by the short link to share. */
  shortLinks: ShortLinksStatus | null
  /**
   * Off on tag pages: a group created there would carry the tag and no category, so once published it would sit on
   * the site uncategorized. The dialog then opens on the existing-groups step.
   */
  allowCreate?: boolean
}

/** AddGroupToLabelDialog: create a WhatsApp group with this label, or label existing groups. */
export function AddGroupToLabelDialog({
  open,
  onOpenChange,
  path,
  labels,
  groups,
  tgGroups,
  shortLinks,
  allowCreate = true,
}: AddGroupToLabelDialogProps) {
  const router = useRouter()
  const canCreateWhatsapp = useCan("wa:groups:manage")
  const createGroupLabelFn = useServerFn(createGroupLabel)
  const createWhatsappGroupFn = useServerFn(createWhatsappGroup)
  const tagGroupFn = useServerFn(tagGroup)
  const labelGroups = useLabelGroupsCall()
  const initialStep: Step = allowCreate && canCreateWhatsapp ? "choose" : "existing"
  const ids = { title: useId(), link: useId(), hide: useId(), tags: useId(), search: useId() }

  const [step, setStep] = useState<Step>(initialStep)
  const [selected, setSelected] = useState<PickedGroup[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [title, setTitle] = useState("")
  const [link, setLink] = useState("")
  const [linkError, setLinkError] = useState<string | null>(null)
  const [hide, setHide] = useState(false)
  const [tags, setTags] = useState<string[]>([])
  /** The new group whose short link shows after the save; kept while that dialog fades out. */
  const [shared, setShared] = useState<{ id: number; title: string } | null>(null)
  const [sharing, setSharing] = useState(false)
  const telegramTags = useTelegramTags(tgGroups)

  useResetOnOpen(open, () => {
    setStep(initialStep)
    setSelected([])
    setTitle("")
    setLink("")
    setLinkError(null)
    setHide(false)
    setTags([])
  })

  const breadcrumb = formatLabelBreadcrumb(path)
  const pickable = groups.filter((group) => !group.labels.includes(path))
  const loadSuggestions = useServerFn(getSuggestions)
  // Bumped after a failed submit: somebody may have decided one of the suggestions meanwhile.
  const [suggestionsRead, setSuggestionsRead] = useState(0)
  const suggested = useLoaded(
    useMemo(
      () => (open ? () => loadSuggestions({ data: suggestionsFor(path) }) : null),
      // oxlint-disable-next-line react-hooks/exhaustive-deps -- `suggestionsRead` asks for a new read.
      [open, loadSuggestions, path, suggestionsRead]
    )
  )
  const pickableKeys = new Set(pickable.map(pickedKey))
  const suggestedCount = [...suggestionsByGroup(suggested.data ?? []).keys()].filter((key) =>
    pickableKeys.has(key)
  ).length

  /** The first group filed under a new path (e.g. a bare root) also creates its label row. */
  async function ensureLabelExists() {
    if (labels.some((label) => label.label === path)) return
    await createGroupLabelFn({ data: { label: path, color: DEFAULT_GROUP_LABEL_COLOR, description: "" } })
  }

  async function submitNew() {
    const trimmedLink = link.trim()
    if (!isValidWhatsappInviteLink(trimmedLink)) {
      setLinkError(LINK_ERROR)
      return
    }
    const trimmedTitle = title.trim()
    let created: { id: number }
    try {
      await ensureLabelExists()
      created = await createWhatsappGroupFn({ data: { title: trimmedTitle, link: trimmedLink, hide } })
    } catch (cause) {
      console.error(cause)
      throw new Error(errorMessage(cause, "Couldn't add the group. Check the details and try again."))
    }

    const labelsToApply = [path, ...tags]
    const results = await Promise.allSettled(
      labelsToApply.map((label) => tagGroupFn({ data: { groupId: created.id, type: "wa", label } }))
    )
    const failed = labelsToApply.filter((_, index) => results[index]?.status === "rejected")
    await router.invalidate({ sync: true })
    onOpenChange(false)
    if (failed.length > 0) {
      console.error(results)
      appToast.warning(
        `${trimmedTitle} was added, but couldn't be labeled ${failed.map(formatLabelBreadcrumb).join(", ")}.`
      )
    } else {
      appToast.success(`${trimmedTitle} added and labeled ${breadcrumb}.`)
    }
    if (shortLinks?.enabled) {
      setShared({ id: created.id, title: trimmedTitle })
      setSharing(true)
    }
  }

  async function submitExisting() {
    const submitted = [...selected]
    try {
      await ensureLabelExists()
    } catch (cause) {
      console.error(cause)
      throw new Error(errorMessage(cause, "Couldn't label the groups. Check your permissions and try again."))
    }
    // Without the suggestions, which the picker says it couldn't load, the groups are labeled directly.
    const failed = await labelGroups(submitted, path, suggested.data ?? [])
    if (failed.length > 0) {
      // Some groups may already be labeled: refresh so the page shows what was saved, and keep only the rest.
      setSelected(failed.map(({ group }) => group))
      setSuggestionsRead((current) => current + 1)
      await router.invalidate({ sync: true })
      const names = failed.map(({ group, reason }) => (reason ? `${group.title} (${reason})` : group.title)).join(", ")
      throw new Error(
        failed.length === submitted.length
          ? `Couldn't label ${names}. Check your permissions and try again.`
          : `Couldn't label ${names}. The other ${pluralize(submitted.length - failed.length, "group")} got the label.`
      )
    }
    await router.invalidate({ sync: true })
    const [only] = submitted
    appToast.success(
      submitted.length === 1 && only
        ? `${only.title} labeled ${breadcrumb}.`
        : `${submitted.length} groups labeled ${breadcrumb}.`
    )
    onOpenChange(false)
  }

  function toggle(group: PickedGroup) {
    const key = pickedKey(group)
    setSelected((current) =>
      current.some((picked) => pickedKey(picked) === key)
        ? current.filter((picked) => pickedKey(picked) !== key)
        : [...current, group]
    )
  }

  function toggleTags(changed: GroupLabel[], select: boolean) {
    const names = changed.map((label) => label.label)
    setTags((current) =>
      select ? [...new Set([...current, ...names])] : current.filter((name) => !names.includes(name))
    )
  }

  const back =
    step === "choose" || !allowCreate || !canCreateWhatsapp ? undefined : (
      <Button
        type="button"
        variant="ghost"
        disabled={submitting}
        onClick={() => setStep("choose")}
        className={buttonMotion}
      >
        <ArrowLeft aria-hidden data-icon="inline-start" />
        Back
      </Button>
    )

  const newReady = title.trim() !== "" && link.trim() !== ""
  // A group with a pending suggestion is labeled by accepting it, so the choice waits to know which ones have one.
  const existingReady = selected.length > 0 && (suggested.data !== null || suggested.failed)

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        title={`Add group to ${breadcrumb}`}
        description={descriptions[step]}
        noun="group"
        dirty={step === "new" ? title !== "" || link !== "" || tags.length > 0 : selected.length > 0}
        submitLabel={
          step === "choose"
            ? undefined
            : step === "existing" && selected.length > 1
              ? `Add ${selected.length} groups`
              : "Add group"
        }
        canSubmit={step === "new" ? newReady : step === "existing" && existingReady}
        onSubmit={async () => {
          setSubmitting(true)
          try {
            await (step === "new" ? submitNew() : submitExisting())
          } finally {
            setSubmitting(false)
          }
        }}
        submitOnEnter={step === "new"}
        footerStart={back}
      >
        <fieldset disabled={submitting} className="contents">
          {step === "choose" && (
            <div className="grid gap-3 min-[480px]:grid-cols-2">
              <NavCard
                title="New group"
                description="Create a group that doesn't exist yet."
                onClick={() => {
                  setStep("new")
                  focusFieldSoon(ids.title)
                }}
              />
              <NavCard
                title="Existing groups"
                description={
                  suggestedCount > 0
                    ? `Label groups you already have: ${suggestedCount} suggested.`
                    : "Label groups you already have."
                }
                onClick={() => {
                  setStep("existing")
                  focusFieldSoon(ids.search)
                }}
              />
            </div>
          )}

          {step === "new" && (
            <>
              <FormField label="Title" htmlFor={ids.title} counter={{ length: title.length, max: TITLE_MAX }}>
                <Input
                  id={ids.title}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="Gruppo Informatica 1"
                  maxLength={TITLE_MAX}
                  autoComplete="off"
                  className={cn("h-9", fieldControl)}
                />
              </FormField>
              <FormField
                label="Invite link"
                htmlFor={ids.link}
                hint="Must start with https://chat.whatsapp.com/"
                error={linkError}
              >
                <Input
                  id={ids.link}
                  type="url"
                  value={link}
                  onChange={(event) => setLink(event.target.value)}
                  onBlur={() => {
                    if (linkError !== null) setLinkError(isValidWhatsappInviteLink(link.trim()) ? null : LINK_ERROR)
                  }}
                  placeholder="https://chat.whatsapp.com/…"
                  maxLength={WHATSAPP_INVITE_LINK_MAX}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={linkError !== null || undefined}
                  aria-describedby={fieldHintId(ids.link)}
                  className={cn("h-9", fieldControl)}
                />
              </FormField>
              <label htmlFor={ids.hide} className="flex cursor-pointer items-start gap-3">
                <Checkbox
                  id={ids.hide}
                  checked={hide}
                  onCheckedChange={(checked) => setHide(checked)}
                  className={checkboxControl}
                />
                <span className="flex flex-col gap-0.5">
                  <span className="text-[13px] leading-5 font-medium text-(--pn-fg)">Hide until published</span>
                  <span className="text-xs text-(--pn-fg-muted)">
                    Keeps this group off the site until you make it visible later.
                  </span>
                </span>
              </label>
              <div className="flex flex-col gap-1.5">
                <p id={ids.tags} className="text-[13px] leading-5 font-medium text-(--pn-fg)">
                  Attributes and publications <span className="font-normal text-(--pn-fg-muted)">(optional)</span>
                </p>
                <div role="group" aria-labelledby={ids.tags}>
                  <LabelTreeSelector allLabels={labels} selected={tags} onToggleMany={toggleTags} tagsOnly />
                </div>
              </div>
            </>
          )}

          {step === "existing" && (
            <GroupPicker
              searchId={ids.search}
              groups={pickable}
              tags={telegramTags}
              selected={selected}
              onToggle={toggle}
              suggested={{ suggestions: suggested.data, failed: suggested.failed }}
            />
          )}
        </fieldset>
      </FormDialog>
      {shared && <ShortLinkDialog open={sharing} onOpenChange={setSharing} group={shared} />}
    </>
  )
}
