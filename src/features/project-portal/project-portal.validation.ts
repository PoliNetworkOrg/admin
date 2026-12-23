import { z } from "zod"

import type { ApiInput } from "@/lib/api/types"

import { PROJECT_REQUEST_KINDS, PROJECT_REQUEST_STATUSES, PROJECT_RESOURCE_KINDS } from "./project-portal.types.ts"

/*
 * What the Progetti server functions (and their MCP operations) accept, checked before calling the backend, which
 * validates again. Each schema `satisfies` the procedure's input in `@polinetwork/backend`, so a change there that the
 * dashboard would send wrongly fails to compile.
 */

type Input = ApiInput["web"]["projectPortal"]

export const projectRequestKindSchema = z.enum(PROJECT_REQUEST_KINDS)
export const projectRequestStatusSchema = z.enum(PROJECT_REQUEST_STATUSES)

const storedText = <T extends z.ZodType<string>>(schema: T) =>
  schema
    .refine((value) => !value.includes("\u0000"), "Text cannot contain NUL characters")
    // The backend's `isWellFormed()`, which this dashboard's ES2023 library doesn't declare: no lone surrogate.
    .refine((value) => !/[\uD800-\uDFFF]/u.test(value), "Text must be valid Unicode")
const httpUrl = storedText(z.url().max(2048)).refine((s) => /^https?:\/\//i.test(s), "Use an HTTP or HTTPS link")
const digitCount = (value: string) => value.replace(/\D/g, "").length

/** An international number WhatsApp can open (`wa.me/<digits>`): a leading +, then digits and spaces. */
export const whatsappNumberSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+[0-9 ]+$/)
  .refine((value) => digitCount(value) >= 8 && digitCount(value) <= 15)
/** The projects' Recapiti, as the IT Lead sets them, apart from the associations' ones. */
export const projectSupportContactsSchema = z.object({
  emails: z
    .array(z.email().max(320))
    .max(5)
    .refine((values) => new Set(values.map((value) => value.toLowerCase())).size === values.length),
  whatsapp: z
    .array(whatsappNumberSchema)
    .max(5)
    .refine((values) => new Set(values.map((value) => value.replace(/\D/g, ""))).size === values.length),
}) satisfies z.ZodType<Input["review"]["setSupportContacts"]>

/**
 * How a requester proves a project is theirs: an address or a number to be contacted at, or a message they wrote to
 * one of the projects' Recapiti (`to`, accepted only while it is one). Only the requester and the IT Lead read it.
 */
export const projectVerificationSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("email"), email: z.email().max(320) }),
  z.object({
    method: z.literal("phone"),
    phone: z
      .string()
      .trim()
      .max(40)
      .regex(/^\+?[0-9(). -]+$/)
      .refine((value) => {
        const digits = digitCount(value)
        return digits >= 6 && digits <= 15
      }),
  }),
  z.object({
    method: z.literal("message"),
    channel: z.enum(["email", "whatsapp"]),
    to: storedText(z.string().trim().max(320)),
  }),
]) satisfies z.ZodType<Input["claim"]["verification"]>
export type ProjectVerification = z.infer<typeof projectVerificationSchema>

/**
 * A project's address on the website, `/progetti/<slug>`: lowercase kebab-case with at least one letter. The same rule
 * as `projectSlugSchema` in `src/utils/slug.ts`.
 */
export const projectSlugSchema = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase kebab-case")
  .regex(/[a-z]/, "Use at least one letter")

/**
 * What a creation or a change proposes (phase 3, PoliNetworkOrg/backend#249): never the category or the order, which
 * only Web › Projects sets. `slug` only for a new project, a suggestion the IT Lead may replace; left out, it is
 * generated from the title on approval. `logo` is an image uploaded with `uploadLogo` for the request, or for a change
 * the project's current logo.
 */
export const projectContentSchema = z.object({
  title: storedText(z.string().trim().min(1).max(200)),
  slug: projectSlugSchema.optional(),
  descriptionIt: storedText(z.string().trim().max(20000)),
  descriptionEn: storedText(z.string().trim().max(20000)),
  link: httpUrl.nullable(),
  logo: httpUrl.nullable(),
  resources: z
    .array(
      z.object({
        kind: z.enum(PROJECT_RESOURCE_KINDS),
        url: httpUrl,
        labelIt: storedText(z.string().trim().max(60)).nullable(),
        labelEn: storedText(z.string().trim().max(60)).nullable(),
      })
    )
    .max(30),
}) satisfies z.ZodType<Input["saveCreation"]["content"]>
export type ProjectContent = z.infer<typeof projectContentSchema>

/** What a change proposes: a project's content without its slug. */
export const publishedContentSchema = projectContentSchema.omit({ slug: true })
export type PublishedProjectContent = z.infer<typeof publishedContentSchema>

const requestId = z.uuid().transform((id) => id.toLowerCase())
const projectId = z.number().int().positive()
const revision = z.number().int().nonnegative()
export const projectRefSchema = z.object({ projectId }) satisfies z.ZodType<Input["get"]>
export const requestRefSchema = z.object({ id: requestId }) satisfies z.ZodType<Input["request"]>
export const claimSchema = z.object({
  projectId,
  /** Who the requester is and why the project is theirs. */
  message: storedText(z.string().trim().min(1).max(1000)),
  verification: projectVerificationSchema,
}) satisfies z.ZodType<Input["claim"]>
export const withdrawSchema = z.object({ id: requestId, revision }) satisfies z.ZodType<Input["withdraw"]>
export const reviewFilterSchema = z
  .object({ kind: projectRequestKindSchema.optional(), status: projectRequestStatusSchema.optional() })
  .optional() satisfies z.ZodType<Input["review"]["list"]>
export const approveSchema = z.object({
  id: requestId,
  revision,
  /** For a new project: its slug, instead of the one the requester suggested or one generated from the title. */
  slug: projectSlugSchema.optional(),
}) satisfies z.ZodType<Input["review"]["approve"]>
export const rejectSchema = z.object({
  id: requestId,
  revision,
  /** Shown to the requester. */
  reason: storedText(z.string().trim().min(1).max(4000)),
}) satisfies z.ZodType<Input["review"]["reject"]>
export const addOwnerSchema = z.object({ projectId, email: z.email().max(320) }) satisfies z.ZodType<
  Input["owners"]["add"]
>
export const removeOwnerSchema = z.object({ projectId, sub: z.string().min(1).max(200) }) satisfies z.ZodType<
  Input["owners"]["remove"]
>

const messageText = storedText(z.string().trim().max(1000))
/**
 * A new project, saved as a draft under the id the browser generated: the same call again saves it again, and a retry
 * of one already saved answers as it did. A draft may lack the message, the verification and the descriptions; `submit`
 * needs them all. `revision` is the draft's, when it already exists.
 */
export const saveCreationSchema = z.object({
  id: requestId,
  content: projectContentSchema,
  /** Who the requester is and why the project is theirs, for the IT Lead. */
  message: messageText,
  verification: projectVerificationSchema.nullish(),
  revision: revision.optional(),
}) satisfies z.ZodType<Input["saveCreation"]>
/**
 * Published content sent back as it was read: only its shape is checked, since Web › Projects saves with looser rules (a
 * link that is not an http(s) address, say), and that it can be saved.
 */
const startedFromSchema = z.object({
  title: storedText(z.string()),
  descriptionIt: storedText(z.string()),
  descriptionEn: storedText(z.string()),
  link: storedText(z.string()).nullable(),
  logo: storedText(z.string()).nullable(),
  resources: z.array(
    z.object({
      kind: z.enum(PROJECT_RESOURCE_KINDS),
      url: storedText(z.string()),
      labelIt: storedText(z.string()).nullable(),
      labelEn: storedText(z.string()).nullable(),
    })
  ),
})
/**
 * The project's single open proposal, created or updated by any of its owners. `revision` is the proposal's, when one
 * is open; the slug cannot be proposed (and is ignored).
 */
export const saveChangeSchema = z.object({
  projectId,
  content: publishedContentSchema,
  /**
   * The published content the editor started from: `published` in a draft's `request`, the project as read otherwise. A
   * field of `content` equal to it is untouched and follows the website; any other is proposed. Without it, the backend
   * works out what changed from what it knows.
   */
  startedFrom: startedFromSchema.optional(),
  revision: revision.optional(),
}) satisfies z.ZodType<Input["saveChange"]>
/** Sends a draft creation or change to the IT Lead. */
export const submitSchema = z.object({ id: requestId, revision }) satisfies z.ZodType<Input["submit"]>
/** The IT Lead finds that a new project already exists: the request becomes a claim on it. */
export const markDuplicateSchema = z.object({ id: requestId, revision, projectId }) satisfies z.ZodType<
  Input["review"]["markDuplicate"]
>

/** An invitation's token, as the email's link carries it. */
const inviteToken = z.string().min(32).max(128)
/** Invites an address to manage a project: any owner of it, or the IT Lead. */
export const createInviteSchema = z.object({ projectId, email: z.email().max(320) }) satisfies z.ZodType<
  Input["invites"]["create"]
>
export const inviteRefSchema = z.object({ id: requestId }) satisfies z.ZodType<Input["invites"]["revoke"]>
export const invitationRefSchema = z.object({ token: inviteToken }) satisfies z.ZodType<Input["invitation"]>
/**
 * Accepts an invitation. With the account that uses the invited address the viewer becomes an owner at once and the
 * rest is ignored; with any other account it opens a claim for the IT Lead, which needs `verification` (as `claim`
 * does) and keeps `message`, or a sentence saying it came from an invitation.
 */
export const acceptInviteSchema = z.object({
  token: inviteToken,
  verification: projectVerificationSchema.nullish(),
  message: messageText.optional(),
}) satisfies z.ZodType<Input["invites"]["accept"]>
