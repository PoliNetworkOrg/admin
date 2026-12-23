import { EyeOff } from "lucide-react"

import { Sensitive, StatusBadge } from "@/components/primitives"

import {
  baseLabel,
  deliberaLine,
  formatDay,
  KIND_LABELS,
  STATE_LABELS,
  STATE_TONES,
  versionOrigin,
} from "./regulations-format"
import type { Delibera, DocumentInfo, DraftBase, DraftKind, StateKey, VersionSummary } from "./regulations.contract"

/** A draft's state, in the procedure's words when given. */
export function DraftStateBadge({ state, label }: { state: StateKey; label?: string }) {
  return <StatusBadge tone={STATE_TONES[state]}>{label ?? STATE_LABELS[state]}</StatusBadge>
}

/** "Rettifica" next to a title; ordinary drafts (modifiche) show nothing. */
export function DraftKindMark({ kind }: { kind: DraftKind }) {
  if (kind === "modifica") return null
  return (
    <span className="inline-flex h-[22px] items-center rounded-(--pn-r-full) border border-(--pn-line) px-2 text-xs font-medium text-(--pn-fg-muted)">
      {KIND_LABELS[kind]}
    </span>
  )
}

/** "Segreta" next to a title: only its creator and their members see the draft. */
export function DraftSecretMark({ secret }: { secret: boolean }) {
  if (!secret) return null
  return (
    <span className="inline-flex h-[22px] items-center gap-1 rounded-(--pn-r-full) border border-(--pn-line) px-2 text-xs font-medium text-(--pn-fg-muted)">
      <EyeOff aria-hidden className="size-3" />
      Segreta
    </span>
  )
}

/** A published document anyone can read: in the public repository, not private, not still in creation. */
export function isPublicDocument(document: Pick<DocumentInfo, "kind" | "storage" | "status">) {
  return document.storage === "repo" && document.kind !== "privato" && document.status === "active"
}

/** A document's title: hidden in privacy mode for a private document. */
export function DocumentTitle({ document }: { document: Pick<DocumentInfo, "title" | "kind"> }) {
  return document.kind === "privato" ? <Sensitive>{document.title}</Sensitive> : document.title
}

/** A draft's title: hidden in privacy mode while the draft is secret. */
export function DraftTitle({ draft }: { draft: { title: string; secret: boolean } }) {
  return draft.secret ? <Sensitive>{draft.title}</Sensitive> : draft.title
}

/** `deliberaLine`, with the name of who rectified hidden in privacy mode. */
export function DeliberaText({ delibera }: { delibera: Delibera }) {
  if (delibera.kind === "approvazione") return deliberaLine(delibera)
  return (
    <>
      Rettificato da <Sensitive>{delibera.rectifiedBy.name}</Sensitive>
      {delibera.onBehalfOf ? " su delega del Segretario" : ""} il {formatDay(delibera.date)}
    </>
  )
}

/** `versionOrigin`, with the name of who rectified hidden in privacy mode. */
export function VersionOriginText({ version }: { version: VersionSummary }) {
  return version.delibera ? <DeliberaText delibera={version.delibera} /> : versionOrigin(version)
}

/** `baseLabel`: a secret draft's base may be another secret draft, whose title is hidden in privacy mode. */
export function BaseText({ base, secret }: { base: DraftBase; secret: boolean }) {
  if (base.kind === "version" || !secret) return baseLabel(base)
  return (
    <>
      Bozza «<Sensitive>{base.title}</Sensitive>»
    </>
  )
}
