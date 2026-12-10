import type {
  RegulationsDocument,
  RegulationsDraft,
  RegulationsDraftSummary,
  RegulationsVersion,
} from "@polinetwork/backend"

import type { ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

/**
 * The `regulations.*` types (docs/regulations/README.md), from the backend's `AppRouter` in `@polinetwork/backend`. It
 * covers every PoliNetwork document, not only the regulations: the documents of the repository (its `documents.json`),
 * with the procedure each one declares, and the private documents kept only in the backend.
 *
 * Dates and instants are ISO 8601 strings: `YYYY-MM-DD` for calendar dates (a delibera), full timestamps otherwise.
 * People are IdP accounts, identified by their subject (`id`).
 */

type Regulations = ApiOutput["regulations"]

export type {
  RegulationsArticleChange as ArticleChange,
  RegulationsAssignment as Assignment,
  RegulationsBinaryFile as BinaryFile,
  RegulationsCapabilities as Capabilities,
  RegulationsCollabTicket as CollabTicket,
  RegulationsCommentThread as CommentThread,
  RegulationsCompileStatus as CompileStatus,
  RegulationsDeadline as Deadline,
  RegulationsDelega as Delega,
  RegulationsDelibera as Delibera,
  RegulationsDiff as Diff,
  RegulationsDocument as DocumentInfo,
  RegulationsDraft as Draft,
  RegulationsDraftSummary as DraftSummary,
  RegulationsEmanation as Emanation,
  RegulationsMe as Me,
  RegulationsMergeConflict as MergeConflict,
  RegulationsMergePreview as MergePreview,
  RegulationsProcedure as Procedure,
  RegulationsSnapshot as Snapshot,
  RegulationsStructure as Structure,
  RegulationsStructureNode as StructureNode,
  RegulationsValidationIssue as ValidationIssue,
  RegulationsVersion as VersionSummary,
} from "@polinetwork/backend"

/**
 * The states a procedure may use. A document type picks its own subset, transitions and deadlines:
 * - `rri`: bozza → in_approvazione → approvata → emanata (rettifica: bozza → emanata);
 * - `documento`: bozza → pubblicata.
 * `emanata` and `pubblicata` are final: the draft became a published version.
 */
export type StateKey = RegulationsDraft["state"]
/**
 * The procedure a document declares in `documents.json`: `rri` (the Raccolta dei Regolamenti Interni's) or
 * `documento` (bozza → pubblicata). A document without a procedure (`null`) is read-only ("sola consultazione").
 */
export type ProcedureKey = NonNullable<RegulationsDocument["procedureKey"]>
/** `modifica`: the ordinary path; `rettifica`: typos with no change of meaning, `rri` documents only. */
export type DraftKind = RegulationsDraft["kind"]
/** The caller's role in a draft. */
export type DraftRole = RegulationsDraft["myRole"]
/** What a draft started from: a published version or another draft. */
export type DraftBase = RegulationsDraftSummary["base"]
/**
 * How the dashboard groups documents: `regolamento` (procedure `rri`, or the `regolamento` template), `generale` (any
 * other repository document with a procedure), `privato` (only in the backend) and `consultazione` (read-only).
 */
export type DocumentKind = RegulationsDocument["kind"]
/** `repo`: in the documents repository on GitHub; `private`: only in the backend's database. */
export type DocumentStorage = RegulationsDocument["storage"]
export type DeliberaBody = Extract<NonNullable<RegulationsVersion["delibera"]>, { kind: "approvazione" }>["body"]
/** An IdP account (not only Soci). */
export type UserMatch = Regulations["users"]["search"][number]
/** A template of `documents.json`: the starting files and the shared class of new documents. */
export type TemplateInfo = Regulations["templates"]["list"][number]
/** `documents.sync`: what the import from the repository did. */
export type SyncResult = Regulations["documents"]["sync"]
/** A draft's sources, its parsed structure and the globs it may add files under. */
export type DraftFiles = Regulations["drafts"]["files"]
/** Source files by path, relative to the document's directory (e.g. `regolamenti/2_interno.tex`). */
export type Files = DraftFiles["files"]
export type SnapshotWithFiles = Regulations["snapshots"]["get"]

/** A draft in one of these states is closed: it is a published version now. */
export const FINAL_STATES = ["emanata", "pubblicata"] as const satisfies readonly StateKey[]

/** The groups of Documenti, in the page's order. */
export const DOCUMENT_KINDS = everyMember<DocumentKind>()(["regolamento", "generale", "privato", "consultazione"])

/** The roles a member of a draft can be given, from the most to the least. */
export const DRAFT_ROLES = everyMember<DraftRole>()(["editor", "commenter", "viewer"])

/** The largest PDF `documents.upload` and `versions.upload` accept. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
