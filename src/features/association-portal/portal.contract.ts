import { z } from "zod"

import type { ApiInput, ApiOutput } from "@/lib/api/types"

import { everyMember } from "../../lib/api/every-member.ts"

/*
 * The backend's `associationPortal` and `associationEvents` routers (`@polinetwork/backend`): the responses are typed by
 * the client, so only what the dashboard itself checks is written here. The input schemas validate every server
 * function's input before it reaches the backend, and the action lists decide which server function may send which
 * command; each one is checked against `AppRouter` at compile time, so a change to the backend's inputs fails
 * compilation here.
 */

type PortalOutput = ApiOutput["associationPortal"]
type PortalInput = ApiInput["associationPortal"]
type EventsOutput = ApiOutput["associationEvents"]
type EventsInput = ApiInput["associationEvents"]

export type Dashboard = PortalOutput["list"]
/**
 * An association in the dashboard's list. `deletedAt`: deleted by the Direttivo, so only approvers still see it, and may
 * restore it; `mergedInto`: the association it was merged into, for one deleted that way.
 */
export type Summary = Dashboard["associations"][number]
/** A request in the dashboard's list, with its association. */
export type DashboardRequest = Dashboard["requests"][number]
export type Directory = PortalOutput["directory"]
export type DirectoryEntry = Directory[number]
/**
 * Politecnico's courses, as the profile editor offers them: those still offered (`active`) and those no longer offered
 * that a profile the viewer can see lists, which stay on it but cannot be chosen again. The campuses are those of the
 * courses still offered.
 */
export type CourseCatalogue = PortalOutput["courses"]
/**
 * A Politecnico course. `regulation`, as in People: "96/23" for the current courses, "270" for the older ones, kept until
 * their students finish. A profile refers to the degree: codes with the same name, level and school are one degree.
 */
export type CatalogueCourse = CourseCatalogue["courses"][number]
/** Where applicants can write to PoliNetwork, set by the Direttivo: none until set. */
export type SupportContacts = PortalOutput["supportContacts"]
export type Detail = PortalOutput["get"]
export type Profile = Detail["profile"]
export type Request = Detail["requests"][number]
export type AccessVerification = NonNullable<Request["verification"]>
export type RequesterIdentity = NonNullable<Request["requesterIdentity"]>
export type Member = Detail["members"][number]
/** An entry of the association's history. */
export type Event = Detail["events"][number]
export type Invitation = PortalOutput["invitation"]
export type Role = Member["role"]
export type LinkPlatform = Profile["links"][number]["platform"]
/**
 * An association's contact by function, with a visibility. Not to be confused with Recapiti (`supportContactsSchema`),
 * PoliNetwork's own contacts for applicants. The backend adds `stale` where it lists them: its linked representative
 * stopped representing the association.
 */
export type Contact = Omit<Detail["contacts"][number], "stale">
/** A contact in the profile: the public ones, published with it. */
export type PublicContact = Profile["contacts"][number]
export type ContactFunction = Contact["function"]
/**
 * `public`: on the website, in the profile, reviewed with it. `associations`: also the representatives of every active
 * association, in the portal directory. `polinetwork`: only the association's own representatives and the Direttivo.
 */
export type ContactVisibility = Contact["visibility"]
/** Whether the association is open to collaborations, and the contact other associations write to (any visibility). */
export type Collaboration = Detail["collaboration"]
/**
 * The guided handover (backend#281): an outgoing responsible hands the association over in three steps, a successor, the
 * personal contacts reviewed and the open work checked. It never changes a representation by itself. `outgoingSub`: the
 * responsible who started it, the only one who confirms, completes or cancels it (besides the Direttivo).
 */
export type Handover = NonNullable<Detail["handover"]>
/** For the outgoing responsible only, computed on read. */
export type HandoverChecklist = NonNullable<Detail["handoverChecklist"]>
/** The steps `handoverConfirm` records. */
export type HandoverStep = Extract<PortalInput["command"], { action: "handoverConfirm" }>["step"]
export const handoverSteps = everyMember<HandoverStep>()(["contacts", "openItems"])
/**
 * What needs the account's attention across every association they deal with ("Da fare"), computed from current state on
 * every call, sorted by urgency, then `at`, then name. `counters` only for approvers, each only with the permission
 * that reviews its queue: a counter that is absent has no tile.
 */
export type Home = PortalOutput["home"]
export type HomeItem = Home["items"][number]
export type HomeItemKind = HomeItem["kind"]
/** "action": someone waits on this account. "todo": unfinished work. "info": no action needed. */
export type HomeUrgency = HomeItem["urgency"]
export type HomeCounters = NonNullable<Home["counters"]>

const storedText = (schema: z.ZodType<string, string>) =>
  schema.refine(
    (value) => !value.includes("\u0000") && !/[\uD800-\uDFFF]/u.test(value),
    "Il testo contiene un carattere non valido"
  )
const text = storedText(z.string().trim().max(20000))
const reason = storedText(z.string().trim().min(1).max(4000))
export const httpUrl = storedText(z.url().max(2048)).refine((s) => /^https?:\/\//i.test(s), "Usa un link HTTP o HTTPS")
export const LINK_PLATFORMS = everyMember<LinkPlatform>()([
  "website",
  "facebook",
  "instagram",
  "tiktok",
  "x",
  "youtube",
  "telegram",
  "linkedin",
  "spotify",
  "twitch",
  "other",
])
export const linkSchema = z.object({
  platform: z.enum(LINK_PLATFORMS),
  label: storedText(z.string().trim().min(1).max(100)),
  url: httpUrl,
})
export const MAX_PROFILE_COURSES = 20
export const MAX_PROFILE_CAMPUSES = 6
export const contactFunction = z.enum(
  everyMember<ContactFunction>()(["presidency", "events", "collaborations", "communication", "other"])
)
export const contactVisibility = z.enum(everyMember<ContactVisibility>()(["public", "associations", "polinetwork"]))
export const contactSchema = z.object({
  /** Chosen by the client, stable across edits. */
  id: z.uuid(),
  function: contactFunction,
  label: storedText(z.string().trim().min(1).max(80)),
  email: z.email().max(320),
  // Personal data, optional: never in the history or the audit.
  name: storedText(z.string().trim().max(120)).default(""),
  /** Free text: digits, spaces, + ( ) -, which the contact dialog checks. */
  phone: storedText(z.string().trim().max(32)).default(""),
  visibility: contactVisibility,
  /** The representative the contact refers to: an active one when saved, flagged `stale` once they stop representing. */
  linkedSub: z.string().min(1).max(200).nullable().default(null),
}) satisfies z.ZodType<Contact>
export const publicContactSchema = contactSchema.extend({
  visibility: z.literal("public"),
}) satisfies z.ZodType<PublicContact>
export const MAX_PUBLIC_CONTACTS = 10
export const MAX_OTHER_CONTACTS = 20
export const profileSchema = z.object({
  name: storedText(z.string().trim().min(1).max(200)),
  acronym: storedText(z.string().trim().max(50)),
  descriptionIt: text,
  descriptionEn: text,
  logo: httpUrl.nullable(),
  email: z.union([z.literal(""), z.email().max(320)]),
  links: z.array(linkSchema).max(30),
  // Courses and campuses: defaults, for a form or a tab that leaves them out.
  /** Polimi course codes (`polimi_courses.code`), at most 20, no duplicates. Empty when `crossProgramme`. */
  courses: z
    .array(z.number().int().positive())
    .max(MAX_PROFILE_COURSES)
    .refine((values) => new Set(values).size === values.length, "List each course once")
    .default([]),
  /** True when the association refers to every course: `courses` must then be empty. */
  crossProgramme: z.boolean().default(false),
  /** Campus names exactly as in `polimi_courses.campuses`, at most 6, no duplicates. */
  campuses: z
    .array(z.string().min(1).max(64))
    .max(MAX_PROFILE_CAMPUSES)
    .refine((values) => new Set(values).size === values.length, "List each campus once")
    .default([]),
  /** Public contacts, at most 10. */
  contacts: z.array(publicContactSchema).max(MAX_PUBLIC_CONTACTS).default([]),
})
export const roleSchema = z.enum(everyMember<Role>()(["responsible", "collaborator"]))
/**
 * A profile as `save` and `publish` send it. A dashboard tab opened before courses, or contacts, existed leaves
 * them out: they reach the backend left out, which keeps the association's current ones. An empty list clears them.
 */
export const profileInputSchema = profileSchema.extend({
  courses: profileSchema.shape.courses.removeDefault().optional(),
  crossProgramme: profileSchema.shape.crossProgramme.removeDefault().optional(),
  campuses: profileSchema.shape.campuses.removeDefault().optional(),
  contacts: profileSchema.shape.contacts.removeDefault().optional(),
})
const digitCount = (value: string) => value.replace(/\D/g, "").length
/** An international number WhatsApp can open (`wa.me/<digits>`): a leading +, then digits and spaces. */
export const whatsappNumberSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+[0-9 ]+$/)
  .refine((value) => digitCount(value) >= 8 && digitCount(value) <= 15)
/** Where applicants can write to PoliNetwork, set by the Direttivo: none until set. */
export const supportContactsSchema = z.object({
  emails: z
    .array(z.email().max(320))
    .max(5)
    .refine((values) => new Set(values.map((value) => value.toLowerCase())).size === values.length),
  whatsapp: z
    .array(whatsappNumberSchema)
    .max(5)
    .refine((values) => new Set(values.map((value) => value.replace(/\D/g, ""))).size === values.length),
}) satisfies z.ZodType<PortalInput["setSupportContacts"]>
export const accessVerificationSchema = z.discriminatedUnion("method", [
  z.object({ method: z.literal("responsible") }),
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
  // The applicant writes to one of PoliNetwork's support contacts, as they were when the request was sent.
  z.object({ method: z.literal("message"), channel: z.enum(["email", "whatsapp"]), to: z.string().trim().max(320) }),
])
const commandUuid = z.uuid().transform((id) => id.toLowerCase())
export const refSchema = z.object({ id: commandUuid }) satisfies z.ZodType<PortalInput["get"]>
/** The logo upload: the association's id and a PNG or JPEG of at most 1 MiB. */
export const LOGO_MAX_BYTES = 1024 * 1024
export const logoFormSchema = z.instanceof(FormData).transform((form, ctx) => {
  const id = z.uuid().safeParse(form.get("id"))
  const file = form.get("file")
  if (!id.success || !(file instanceof File)) {
    ctx.addIssue({ code: "custom", message: "Richiesta di caricamento non valida" })
    return z.NEVER
  }
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    ctx.addIssue({ code: "custom", message: "Il logo deve essere un PNG o un JPEG" })
    return z.NEVER
  }
  if (file.size === 0) {
    ctx.addIssue({ code: "custom", message: "Il file del logo è vuoto" })
    return z.NEVER
  }
  if (file.size > LOGO_MAX_BYTES) {
    ctx.addIssue({ code: "custom", message: "Il logo non può superare 1 MB" })
    return z.NEVER
  }
  return form
})
/** The type declared by the browser must agree with the file signature. */
async function assertImageBytes(form: FormData, message: string) {
  const file = form.get("file")
  if (!(file instanceof File)) throw new Error("Richiesta di caricamento non valida")
  const signature = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => signature[index] === byte)
  const jpeg = signature[0] === 255 && signature[1] === 216 && signature[2] === 255
  if (!(file.type === "image/png" ? png : file.type === "image/jpeg" && jpeg)) throw new Error(message)
}
export const assertLogoBytes = (form: FormData) => assertImageBytes(form, "Il logo deve essere un PNG o un JPEG")
export const assertPosterBytes = (form: FormData) => assertImageBytes(form, "La locandina deve essere un PNG o un JPEG")
export const createSchema = z.object({
  profile: profileSchema,
  explanation: reason,
  submit: z.boolean(),
  commandId: commandUuid,
}) satisfies z.ZodType<PortalInput["create"]>
const base = { id: commandUuid, revision: z.number().int().nonnegative(), commandId: commandUuid }
export const saveProfileSchema = z.object({
  ...base,
  action: z.literal("save"),
  requestId: commandUuid.nullable(),
  profile: profileInputSchema,
  explanation: text,
})
export const commandSchema = z.discriminatedUnion("action", [
  saveProfileSchema,
  z.object({ ...base, action: z.literal("submit"), requestId: commandUuid }),
  z.object({ ...base, action: z.literal("reply"), requestId: commandUuid, explanation: reason }),
  z.object({ ...base, action: z.literal("withdraw"), requestId: commandUuid }),
  z.object({
    ...base,
    action: z.literal("access"),
    explanation: reason,
    verification: accessVerificationSchema.optional(),
  }),
  z.object({
    ...base,
    action: z.literal("confirmAccess"),
    requestId: commandUuid,
    decision: z.enum(["confirm", "decline"]),
  }),
  z.object({ ...base, action: z.literal("invite"), email: z.email().max(320), role: roleSchema, explanation: reason }),
  z.object({
    ...base,
    action: z.literal("membership"),
    sub: z.string().min(1).max(200),
    role: roleSchema,
    remove: z.boolean(),
    explanation: reason,
  }),
  z.object({ ...base, action: z.literal("redirect"), requestId: commandUuid, destinationId: commandUuid, reason }),
  z.object({
    ...base,
    action: z.literal("review"),
    requestId: commandUuid,
    decision: z.enum(["approve", "changes", "reject"]),
    role: roleSchema.optional(),
    reason,
  }),
  z.object({
    ...base,
    action: z.literal("status"),
    status: z.enum(["active", "suspended", "archived"]),
    hide: z.boolean(),
    reason,
  }),
  z.object({ ...base, action: z.literal("unpublish"), reason }),
  z.object({ ...base, action: z.literal("note"), note: text }),
  z.object({ ...base, action: z.literal("leave"), reason }),
  /**
   * Replaces the association's contacts: non-public ones are saved at once, public ones go into the working profile
   * (creating the profile draft if there is none), to be published once that proposal is approved.
   */
  z.object({
    ...base,
    action: z.literal("contacts"),
    contacts: z.array(contactSchema).max(MAX_PUBLIC_CONTACTS + MAX_OTHER_CONTACTS),
  }),
  /** Open or closed to collaborations, and the contact to write to: saved at once. */
  z.object({ ...base, action: z.literal("collaboration"), open: z.boolean(), contactId: commandUuid.nullable() }),
  z.object({ ...base, action: z.literal("revoke"), sub: z.string().min(1).max(200), reason }),
  // The Direttivo's direct changes, without a request to approve.
  /** Saves and publishes the profile at once. */
  z.object({ ...base, action: z.literal("publish"), profile: profileInputSchema, note: text }),
  /** Changes an active representative's role. */
  z.object({ ...base, action: z.literal("role"), sub: z.string().min(1).max(200), role: roleSchema, reason }),
  /** Adds the account that uses `email` as a representative at once, without an invitation to accept. */
  z.object({ ...base, action: z.literal("add"), email: z.email().max(320), role: roleSchema, reason }),
  /** Merges this association into `destinationId`: representatives and calendar events move there, this one is deleted. */
  z.object({ ...base, action: z.literal("merge"), destinationId: commandUuid, reason }),
  /** Deletes the association, keeping its record and history; its events are hidden with it. */
  z.object({ ...base, action: z.literal("delete"), reason }),
  /** Brings a deleted association back, archived. */
  z.object({ ...base, action: z.literal("restore"), reason }),
  // The handover (backend#281): an active responsible starts it; only they confirm its steps and complete it.
  z.object({ ...base, action: z.literal("handoverStart") }),
  /** `contacts` sends the personal contacts it showed, which must all still be current; `openItems` records the review. */
  z.object({
    ...base,
    action: z.literal("handoverConfirm"),
    step: z.enum(handoverSteps),
    contactIds: z
      .array(commandUuid)
      // A proposal's contacts, those only the website still shows, and the non-public ones.
      .max(2 * MAX_PUBLIC_CONTACTS + MAX_OTHER_CONTACTS)
      .default([]),
  }),
  /** Needs another active responsible and both steps; `leave` then runs the `leave` path in the same change. */
  z.object({ ...base, action: z.literal("handoverComplete"), leave: z.boolean() }),
  /** By the outgoing responsible, or by an operator with a reason (through `reviewPortalAssociation`). */
  z.object({
    ...base,
    action: z.literal("handoverCancel"),
    reason: storedText(z.string().trim().max(4000)).default(""),
  }),
]) satisfies z.ZodType<PortalInput["command"]>
/** Commands only approvers may send (`associations:review`); every other action is an applicant action. */
export const operatorActions = [
  "redirect",
  "review",
  "status",
  "unpublish",
  "note",
  "revoke",
  "publish",
  "role",
  "add",
  "merge",
  "delete",
  "restore",
] as const satisfies readonly Command["action"][]
export const applicantActions = [
  "save",
  "submit",
  "reply",
  "withdraw",
  "access",
  "confirmAccess",
  "invite",
  "membership",
  "leave",
  // The backend lets operators send these too: they go through the same function.
  "contacts",
  "collaboration",
  "handoverStart",
  "handoverConfirm",
  "handoverComplete",
  "handoverCancel",
] as const satisfies readonly Command["action"][]
/**
 * Applicant actions an operator sends too, through `reviewPortalAssociation` (`associations:review`): closing a stuck
 * handover, with a reason.
 */
export const sharedReviewActions = ["handoverCancel"] as const satisfies readonly Command["action"][]
type Uncovered = Exclude<
  PortalInput["command"]["action"],
  (typeof operatorActions)[number] | (typeof applicantActions)[number]
>
// Compile error if the backend gains a command that is in neither list, or that `commandSchema` lacks.
export const actionsCovered: [Uncovered] extends [never] ? true : never = true
const operatorSet = new Set<string>(operatorActions)
const applicantSet = new Set<string>(applicantActions)
export const isOperatorAction = (action: string) => operatorSet.has(action)
export const isApplicantAction = (action: string) => applicantSet.has(action)
const reviewSet = new Set<string>([...operatorActions, ...sharedReviewActions])
/** What `reviewPortalAssociation` accepts: the operator actions, and the applicant actions operators share. */
export const isReviewAction = (action: string) => reviewSet.has(action)
export const invitationFlowSchema = z.object({ invite: z.uuid() })
export const inviteSchema = z.object({ token: z.string().min(32).max(128) }) satisfies z.ZodType<
  PortalInput["invitation"]
>

// Calendar events (`associationEvents`). An association proposes them; they reach the website only once PoliNetwork
// approves them.
/**
 * An event as the viewer sees it. `associationId` is null for PoliNetwork's own event, which `associationName` then names
 * "PoliNetwork". `organizerConsent`: for an event the Direttivo prepared for an association, that association's answer,
 * which publication always needs. `published`: the version on the website's calendar, as PoliNetwork last approved it,
 * with the co-organizers credited there; it stays online while a change is prepared and reviewed. `coOrganizer`: the
 * viewer represents an invited association only, and reads the event once it has been sent. `canPublish`: the Direttivo
 * may put its own event online at once, asking and emailing no one.
 */
export type CalendarEvent = EventsOutput["get"]
export type EventStatus = CalendarEvent["status"]
/** Who prepares and sends an event: the association's representatives, or PoliNetwork's Direttivo. */
export type EventManager = CalendarEvent["managedBy"]
export type EventContent = CalendarEvent["content"]
/**
 * A status change, or a comment that leaves the status as it is. `deleted` records who deleted the event and why.
 * `collaboration` is a co-organizer's answer to its invitation; `restored` is PoliNetwork refusing a change to a
 * published event, whose approved version comes back.
 */
export type EventTransition = CalendarEvent["transitions"][number]
/**
 * A co-organizer's answer for the current submission. `legacy`: added before co-organizers were asked, so it counts as
 * confirmed until the event is sent to PoliNetwork again. `polinetwork`: the Direttivo published its own event without
 * waiting for this association, which is credited all the same.
 */
export type EventCollaborationDecision = NonNullable<CalendarEvent["coOrganizers"][number]["decision"]>
/**
 * The answers that credit an association on the website, as the backend counts them: a confirmation, a co-organizer
 * added before they were asked (`legacy`) or credited by the Direttivo without asking (`polinetwork`). The backend
 * exposes only the answers, so a new one must be placed here.
 */
const creditingDecisions = {
  confirmed: true,
  legacy: true,
  polinetwork: true,
  declined: false,
} satisfies Record<EventCollaborationDecision, boolean>
export const credits = (decision: EventCollaborationDecision | null | undefined) =>
  !!decision && creditingDecisions[decision]

export const EVENT_STATUSES = everyMember<EventStatus>()([
  "draft",
  "submitted",
  "changes_requested",
  "approved",
  "rejected",
  "cancelled",
])
export const eventStatus = z.enum(EVENT_STATUSES)
/** At most milliseconds, as the backend stores them. */
const eventTime = z.iso
  .datetime({ offset: true })
  .refine((s) => !/\.\d{4,}/.test(s), "Give the time to the millisecond at most")
export const eventContentSchema = z.object({
  title: storedText(z.string().trim().max(200)),
  descriptionIt: storedText(z.string().trim().max(5000)),
  descriptionEn: storedText(z.string().trim().max(5000)),
  startsAt: eventTime.nullable(),
  endsAt: eventTime.nullable(),
  online: z.boolean(),
  /** Where it takes place, as the association writes it (a room, an address). */
  venue: storedText(z.string().trim().max(300)),
  link: z.union([z.literal(""), httpUrl]),
  poster: httpUrl.nullable(),
  /** Other registered associations invited to co-organize the event. */
  coOrganizerIds: z.array(commandUuid).max(10),
}) satisfies z.ZodType<EventContent>
export const eventListSchema = z.object({ associationId: commandUuid }) satisfies z.ZodType<EventsInput["list"]>
export const eventQueueSchema = z.object({ status: eventStatus.optional() }) satisfies z.ZodType<EventsInput["queue"]>
/** The client picks the event's ID, so a retried creation finds the event it already made. */
export const eventCreateSchema = z.object({
  id: commandUuid,
  associationId: commandUuid,
  content: eventContentSchema,
}) satisfies z.ZodType<EventsInput["create"]>
/** The Direttivo's own event: organized by PoliNetwork (`associationId: null`) or by an active association. */
export const eventCreateAsPoliNetworkSchema = z.object({
  id: commandUuid,
  associationId: commandUuid.nullable(),
  content: eventContentSchema,
}) satisfies z.ZodType<EventsInput["createAsPoliNetwork"]>
const eventBase = { id: commandUuid, revision: z.number().int().nonnegative() }
const note = storedText(z.string().trim().max(4000))
export const eventCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...eventBase, action: z.literal("save"), content: eventContentSchema }),
  z.object({ ...eventBase, action: z.literal("submit") }),
  z.object({ ...eventBase, action: z.literal("withdraw") }),
  /** The Direttivo's own event, published at once without asking or emailing anyone (`canPublish`). */
  z.object({ ...eventBase, action: z.literal("publish") }),
  z.object({
    ...eventBase,
    action: z.literal("respondCollaboration"),
    associationId: commandUuid,
    accept: z.boolean(),
  }),
  z.object({ ...eventBase, action: z.literal("changes"), note: reason }),
  z.object({
    ...eventBase,
    action: z.literal("approve"),
    note,
    /**
     * Publish although some co-organizers have not confirmed: they are then not credited on the website. A precaution
     * for PoliNetwork, which must explain it in the note.
     */
    overrideConsent: z.boolean().optional(),
  }),
  z.object({ ...eventBase, action: z.literal("reject"), note: reason }),
  z.object({ ...eventBase, action: z.literal("cancel"), note }),
  z.object({ ...eventBase, action: z.literal("delete"), note }),
  z.object({ ...eventBase, action: z.literal("comment"), note: reason, internal: z.boolean() }),
]) satisfies z.ZodType<EventsInput["command"]>
/**
 * Event commands only approvers send (`reviewPortalEvent`). Cancel, delete and comment are open to both sides: an
 * operator sends them through the review function too, the only one that may carry an internal note.
 */
export const eventOperatorActions = [
  "changes",
  "approve",
  "reject",
  "publish",
] as const satisfies readonly EventAction[]
export const eventRepresentativeActions = [
  "save",
  "submit",
  "withdraw",
  "respondCollaboration",
] as const satisfies readonly EventAction[]
export const eventSharedActions = ["cancel", "delete", "comment"] as const satisfies readonly EventAction[]
type EventAction = EventCommand["action"]
type UncoveredEvent = Exclude<
  EventsInput["command"]["action"],
  | (typeof eventOperatorActions)[number]
  | (typeof eventRepresentativeActions)[number]
  | (typeof eventSharedActions)[number]
>
// Compile error if the backend gains an event command that is in no list, or that `eventCommandSchema` lacks.
export const eventActionsCovered: [UncoveredEvent] extends [never] ? true : never = true
const eventOperatorSet = new Set<string>(eventOperatorActions)
const eventRepresentativeSet = new Set<string>([...eventRepresentativeActions, ...eventSharedActions])
export const isEventOperatorAction = (action: string) => eventOperatorSet.has(action)
const eventReviewSet = new Set<string>([...eventOperatorActions, ...eventSharedActions])
/** What an approver may send through `reviewPortalEvent`: decisions and the shared commands, never a representative's. */
export const isEventReviewAction = (action: string) => eventReviewSet.has(action)
/** What a representative may send through `changePortalEvent`: never a decision, never an internal note. */
export const isEventRepresentativeCommand = (command: { action: string; internal?: boolean }) =>
  eventRepresentativeSet.has(command.action) && command.internal !== true
/** The poster upload: the association's id and a PNG or JPEG of at most 5 MiB. */
export const POSTER_MAX_BYTES = 5 * 1024 * 1024
export const posterFormSchema = z.instanceof(FormData).transform((form, ctx) => {
  // Without an association: a poster for one of the Direttivo's events, which the backend allows only to approvers.
  const id = z
    .uuid()
    .nullable()
    .safeParse(form.get("associationId") || null)
  const file = form.get("file")
  if (!id.success || !(file instanceof File)) {
    ctx.addIssue({ code: "custom", message: "Richiesta di caricamento non valida" })
    return z.NEVER
  }
  if (!["image/png", "image/jpeg"].includes(file.type)) {
    ctx.addIssue({ code: "custom", message: "La locandina deve essere un PNG o un JPEG" })
    return z.NEVER
  }
  if (file.size === 0) {
    ctx.addIssue({ code: "custom", message: "Il file della locandina è vuoto" })
    return z.NEVER
  }
  if (file.size > POSTER_MAX_BYTES) {
    ctx.addIssue({ code: "custom", message: "La locandina non può superare 5 MB" })
    return z.NEVER
  }
  return form
})
export type ProfileInput = z.infer<typeof profileInputSchema>
export type Command = z.infer<typeof commandSchema>
export type EventCommand = z.infer<typeof eventCommandSchema>

// Promotion credits (backend#280, the backend's `associationCredits` router): RRI reg. 4 art. 7 c. 4–7 and 10. Every
// amount is an integer in hundredths of a credit (0.25 = 25). Off until the Direttivo turns them on.
type CreditsOutput = ApiOutput["associationCredits"]
type CreditsInput = ApiInput["associationCredits"]
export type CreditRules = CreditsOutput["rules"]
export type CreditAccount = CreditsOutput["account"]
export type CreditEntry = CreditAccount["entries"][number]
export type CreditBucket = CreditEntry["bucket"]
export type CreditEntryKind = CreditEntry["kind"]
export type CreditOverview = CreditsOutput["overview"]
export type CreditOpenPeriodResult = CreditsOutput["openPeriod"]
/** The general credits, and the bonus spendable only in the small courses the rules list (c. 7). */
export const creditBuckets = everyMember<CreditBucket>()(["general", "bonus"])
export const creditBucket = z.enum(creditBuckets)
export const creditEntryKinds = everyMember<CreditEntryKind>()([
  "grant",
  "bonus",
  "expiry",
  "debit",
  "reversal",
  "adjustment",
  "sanction",
])
/** The most any amount in the rules or an adjustment may be: 1000 credits. */
export const CREDIT_MAX = 100_000
const creditAmount = z.number().int().min(0).max(CREDIT_MAX)
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
/** A semester's first day in Europe/Rome, the same every year: never 29 February. */
export const semesterStartSchema = z
  .object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
  .refine((s) => s.day <= DAYS_IN_MONTH[s.month - 1], "Choose a day every year has")
/** The target kinds with a fixed cost (c. 5); "other" is priced by the reviewer at approval. */
export const creditCostKinds = everyMember<keyof CreditRules["costs"]>()([
  "levelGeneral",
  "courseAll",
  "examGroup",
  "courseBroadcast",
  "poliassociazioni",
])
export const creditRulesSchema = z.object({
  enabled: z.boolean(),
  /** What every registered association gets each semester (c. 4): it doesn't accumulate. */
  semesterGrant: creditAmount,
  semesterStarts: z
    .array(semesterStartSchema)
    .min(1)
    .max(4)
    .refine(
      (starts) => new Set(starts.map((s) => `${s.month}-${s.day}`)).size === starts.length,
      "Semester starts must be different"
    ),
  costs: z.object({
    levelGeneral: creditAmount,
    courseAll: creditAmount,
    examGroup: creditAmount,
    courseBroadcast: creditAmount,
    poliassociazioni: creditAmount,
  }),
  /** The cost in a course the association lists, as a percentage (c. 6). */
  ownCourseMultiplierPercent: z.number().int().min(0).max(100),
  /** Associations of small courses (c. 7): this much more a semester, spendable only in those courses. */
  bonus: z.object({
    amount: creditAmount,
    courseCodes: z
      .array(z.number().int())
      .max(500)
      .refine((codes) => new Set(codes).size === codes.length, "List each course once"),
  }),
  /** The grants a sanction skips (c. 10). */
  sanctionSemesters: z.number().int().min(0).max(10),
}) satisfies z.ZodType<CreditRules>
/** `from`: the rules the change was made on, refused when they are no longer the ones in force. */
export const creditSaveRulesSchema = z.object({
  rules: creditRulesSchema,
  from: creditRulesSchema,
}) satisfies z.ZodType<CreditsInput["saveRules"]>
/** A semester, named by its first day: `2027-02-01`. */
export const creditPeriod = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const creditAccountInputSchema = z.object({ associationId: commandUuid }) satisfies z.ZodType<
  CreditsInput["account"]
>
export const creditOpenPeriodSchema = z.object({ period: creditPeriod, dryRun: z.boolean() }) satisfies z.ZodType<
  CreditsInput["openPeriod"]
>
/** The longest reason of an adjustment or a sanction. */
export const CREDIT_REASON_MAX = 1000
const creditReason = storedText(z.string().trim().min(1).max(CREDIT_REASON_MAX))
/** `id`, chosen by the client, names the adjustment or the sanction: sent again, it is recorded once. */
export const creditAdjustSchema = z.object({
  id: commandUuid,
  associationId: commandUuid,
  bucket: creditBucket,
  amount: z
    .number()
    .int()
    .min(-CREDIT_MAX)
    .max(CREDIT_MAX)
    .refine((amount) => amount !== 0, "Give an amount"),
  reason: creditReason,
}) satisfies z.ZodType<CreditsInput["adjust"]>
export const creditSanctionInputSchema = z.object({
  id: commandUuid,
  associationId: commandUuid,
  reason: creditReason,
}) satisfies z.ZodType<CreditsInput["sanction"]>

// Promotion requests (the backend's `associationPromotions` router): RRI reg. 4 art. 7. An association asks
// PoliNetwork to post a message in its channels and groups, choosing the groups if it wants; a reviewer
// (`associations:promotions:review`) confirms them, schedules it, then the bot posts it in its Telegram groups
// (backend#322) or the reviewer posts it by hand, and marks it published.
type PromotionsOutput = ApiOutput["associationPromotions"]
type PromotionsInput = ApiInput["associationPromotions"]
/** `transitions`: internal notes only for reviewers, and the lists leave the history out. */
export type Promotion = PromotionsOutput["get"]
export type PromotionStatus = Promotion["status"]
export type PromotionContent = Promotion["content"]
export type PromotionTarget = PromotionContent["targets"][number]
export type PromotionTargetKind = PromotionTarget["kind"]
export type PromotionLevel = Extract<PromotionTarget, { kind: "levelGeneral" }>["level"]
/** Where a group is: Telegram, or the WhatsApp directory, whose groups PoliNetwork posts in by hand. */
export type PromotionPlatform = PromotionFoundGroup["platform"]
/**
 * A group the association chose for a target (backend#321). `id`: the chat ID on Telegram, the directory's on
 * WhatsApp. `title`: the directory's, which the backend writes again at every save.
 */
export type PromotionTargetGroup = Extract<PromotionTarget, { kind: "courseAll" }>["groups"][number]
/**
 * A confirmed destination: for a group target, a Telegram group the bot knows or a WhatsApp group of the directory
 * (`whatsappId`, with a null `telegramId`); for a channel, a name; for "other", the group if it is one (the 15-day rule
 * then applies), otherwise a name.
 */
export type PromotionGroupChoice = NonNullable<Promotion["resolution"]>["groups"][number]
export type PromotionTransition = Promotion["transitions"][number]
/** Who posts a scheduled promotion: a person, or the bot in the Telegram groups. */
export type PromotionDeliveryMode = Promotion["delivery"]
/** What happened in one of the bot's groups; only reviewers receive them. */
export type PromotionDelivery = Promotion["deliveries"][number]
export type PromotionDeliveryState = PromotionDelivery["state"]
export type PromotionDeliveryReason = NonNullable<PromotionDelivery["reason"]>
/** With credits on (backend#280): the estimate, and the final cost once approved. */
export type PromotionCost = NonNullable<Promotion["cost"]>
export type CreditBreakdown = PromotionCost["breakdown"][number]
/** `at`: when the other promotion is (or was) posted there. `nextFreeAt`: the first free time from the requested one. */
export type PromotionConflict = PromotionsOutput["checkGroups"]["conflicts"][number]
/** The same for a WhatsApp group, by its directory ID. */
export type PromotionWhatsappConflict = PromotionsOutput["checkGroups"]["whatsappConflicts"][number]
export type PromotionGroup = PromotionsOutput["searchGroups"][number]
/** A group a representative may choose: never a hidden one, and without its links. */
export type PromotionFoundGroup = PromotionsOutput["searchTargetGroups"][number]
/** The first date free in every chosen group, and in each: never which association holds one. */
export type PromotionFreeDate = PromotionsOutput["firstFreeDate"]
export type PromotionExam = PromotionsOutput["searchExams"][number]
export type PromotionCommand = z.infer<typeof promotionCommandSchema>
export type PromotionQueueFilter = z.infer<typeof promotionQueueSchema>
export const promotionStatuses = everyMember<PromotionStatus>()([
  "draft",
  "submitted",
  "changes_requested",
  "approved",
  "scheduled",
  "published",
  "rejected",
  "withdrawn",
])
export const promotionStatus = z.enum(promotionStatuses)
/** Telegram's limits: a message, or the caption of a photo (a promotion with a poster). */
export const PROMOTION_TEXT_MAX = 4096
export const PROMOTION_CAPTION_MAX = 1024
export const PROMOTION_TITLE_MAX = 120
/** `PROMOTION_MIN_NOTICE_DAYS` in the backend: at submission, the desired date is at least this far ahead. */
export const PROMOTION_MIN_NOTICE_DAYS = 3
/** RRI c. 8: two promotions in the same group, on Telegram or WhatsApp, at least this far apart, whichever association sent them. */
export const PROMOTION_GROUP_GAP_DAYS = 15
export const MAX_PROMOTION_TARGETS = 10
/** The groups an association may choose in one request, over all its destinations. */
export const MAX_PROMOTION_GROUPS = 100
/** Every chosen group, plus a name for each destination that has none. */
export const MAX_CONFIRMED_GROUPS = MAX_PROMOTION_GROUPS + MAX_PROMOTION_TARGETS
export const PROMOTION_GROUP_TITLE_MAX = 200
export const promotionLevels = everyMember<PromotionLevel>()(["bachelor", "master", "single-cycle", "bachelor-master"])
/** The channel types of c. 5, in the order the form offers them. */
export const promotionTargetKinds = everyMember<PromotionTargetKind>()([
  "poliassociazioni",
  "courseBroadcast",
  "courseAll",
  "levelGeneral",
  "examGroup",
  "other",
])
/**
 * The target kinds that always name a group, on Telegram or WhatsApp. The 15-day rule covers their groups, and the one confirmed for an
 * "other", if any; never channels.
 */
export const PROMOTION_GROUP_KINDS = [
  "courseAll",
  "levelGeneral",
  "examGroup",
] as const satisfies readonly PromotionTargetKind[]
export const promotionPlatforms = everyMember<PromotionPlatform>()(["tg", "wa"])
export const promotionPlatform = z.enum(promotionPlatforms)
const promotionGroupTitle = storedText(z.string().trim().min(1).max(PROMOTION_GROUP_TITLE_MAX))
export const promotionTargetGroupSchema = z.object({
  platform: promotionPlatform,
  id: z.number().int(),
  title: storedText(z.string().trim().max(PROMOTION_GROUP_TITLE_MAX)),
}) satisfies z.ZodType<PromotionTargetGroup>
/** The groups the association chose; empty leaves the choice to PoliNetwork. */
const promotionTargetGroups = z.array(promotionTargetGroupSchema).max(MAX_PROMOTION_GROUPS).default([])
export const promotionTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("poliassociazioni") }),
  z.object({ kind: z.literal("courseBroadcast"), courseCode: z.number().int() }),
  z.object({ kind: z.literal("courseAll"), courseCode: z.number().int(), groups: promotionTargetGroups }),
  z.object({ kind: z.literal("levelGeneral"), level: z.enum(promotionLevels), groups: promotionTargetGroups }),
  /** An exam's code in `polimi_exams` (six digits), optionally narrowed to one course's tracks. */
  z.object({
    kind: z.literal("examGroup"),
    examCode: z.string().regex(/^[0-9]{6}$/),
    courseCode: z.number().int().nullable(),
    groups: promotionTargetGroups,
  }),
  z.object({ kind: z.literal("other"), description: storedText(z.string().trim().min(1).max(300)) }),
]) satisfies z.ZodType<PromotionTarget>
const promotionInstant = z.iso
  .datetime({ offset: true })
  .refine((s) => !/\.\d{4,}/.test(s), "Give the time to the millisecond at most")
export const promotionContentSchema = z
  .object({
    title: storedText(z.string().trim().min(1).max(PROMOTION_TITLE_MAX)),
    /** The message as posted. */
    text: storedText(z.string().trim().min(1).max(PROMOTION_TEXT_MAX)),
    link: httpUrl.nullable(),
    /** Only a poster uploaded through the portal, or the poster of the event the promotion comes from. */
    poster: httpUrl.nullable(),
    targets: z.array(promotionTargetSchema).min(1).max(MAX_PROMOTION_TARGETS),
    desiredAt: promotionInstant,
    deadlineAt: promotionInstant.nullable(),
    noteForReviewers: storedText(z.string().trim().max(1000)).default(""),
  })
  .refine((c) => c.poster === null || c.text.length <= PROMOTION_CAPTION_MAX, {
    message: "A message with a poster is at most 1024 characters",
    path: ["text"],
  }) satisfies z.ZodType<PromotionContent>
export const promotionGroupChoiceSchema = z.object({
  targetIndex: z.number().int().nonnegative(),
  telegramId: z.number().int().nullable(),
  /** A WhatsApp group of the directory; `telegramId` is then null. */
  whatsappId: z.number().int().positive().optional(),
  title: promotionGroupTitle,
}) satisfies z.ZodType<PromotionGroupChoice>
export const promotionListInputSchema = z.object({ associationId: commandUuid }) satisfies z.ZodType<
  PromotionsInput["list"]
>
/** The reviewers' queue: every association, optionally one status and a range of desired dates. */
export const promotionQueueSchema = z.object({
  status: promotionStatus.optional(),
  from: promotionInstant.optional(),
  to: promotionInstant.optional(),
}) satisfies z.ZodType<PromotionsInput["queue"]>
/** The client picks the ID when the form opens, so a retried creation finds the promotion it already made. */
export const promotionCreateSchema = z.object({
  id: commandUuid,
  associationId: commandUuid,
  content: promotionContentSchema,
  eventId: commandUuid.optional(),
}) satisfies z.ZodType<PromotionsInput["create"]>
const promotionBase = { id: commandUuid, revision: z.number().int().nonnegative() }
export const promotionCommandSchema = z.discriminatedUnion("action", [
  z.object({ ...promotionBase, action: z.literal("save"), content: promotionContentSchema }),
  z.object({ ...promotionBase, action: z.literal("submit") }),
  z.object({ ...promotionBase, action: z.literal("withdraw") }),
  z.object({ ...promotionBase, action: z.literal("comment"), body: reason, internal: z.boolean().default(false) }),
  z.object({ ...promotionBase, action: z.literal("requestChanges"), reason }),
  z.object({
    ...promotionBase,
    action: z.literal("approve"),
    groups: z.array(promotionGroupChoiceSchema).min(1).max(MAX_CONFIRMED_GROUPS),
    /** With credits on (backend#280): the reviewer's price for every "other" target, in hundredths. */
    otherPrices: z
      .array(z.object({ targetIndex: z.number().int().nonnegative(), amount: z.number().int().min(0).max(100_000) }))
      .max(MAX_PROMOTION_TARGETS)
      .default([]),
  }),
  z.object({ ...promotionBase, action: z.literal("reject"), reason }),
  z.object({
    ...promotionBase,
    action: z.literal("schedule"),
    at: promotionInstant,
    /** "bot" (backend#322): the bot posts in the Telegram groups at that time. Without it, by hand. */
    delivery: z.enum(everyMember<PromotionDeliveryMode>()(["manual", "bot"])).optional(),
  }),
  /** The bot tries again, now, in groups it did not post in. */
  z.object({
    ...promotionBase,
    action: z.literal("retryDelivery"),
    telegramIds: z.array(z.number().int()).min(1).max(MAX_CONFIRMED_GROUPS),
  }),
  /** The bot never answered: the reviewer looked in the group and says whether the message is there. */
  z.object({
    ...promotionBase,
    action: z.literal("settleDelivery"),
    telegramId: z.number().int(),
    posted: z.boolean(),
    url: httpUrl.nullable().optional(),
  }),
  z.object({
    ...promotionBase,
    action: z.literal("markPublished"),
    at: promotionInstant,
    /** One for each confirmed destination; the groups the bot posted in may be left out. */
    links: z
      .array(z.object({ resolutionIndex: z.number().int().nonnegative(), url: httpUrl.nullable() }))
      .max(MAX_CONFIRMED_GROUPS),
    /** By `resolutionIndex`: groups the bot did not post in, and nobody will. They leave the publication and are free. */
    notPosted: z.array(z.number().int().nonnegative()).max(MAX_CONFIRMED_GROUPS).optional(),
  }),
]) satisfies z.ZodType<PromotionsInput["command"]>
/** Commands a representative sends (`changePortalPromotion`); a comment from them is never internal. */
export const representativePromotionActions = [
  "save",
  "submit",
  "withdraw",
  "comment",
] as const satisfies readonly PromotionAction[]
/** Commands a reviewer sends (`reviewPortalPromotion`), the only ones that may carry an internal note. */
export const reviewerPromotionActions = [
  "comment",
  "requestChanges",
  "approve",
  "reject",
  "schedule",
  "retryDelivery",
  "settleDelivery",
  "markPublished",
] as const satisfies readonly PromotionAction[]
type PromotionAction = PromotionCommand["action"]
type UncoveredPromotion = Exclude<
  PromotionAction,
  (typeof representativePromotionActions)[number] | (typeof reviewerPromotionActions)[number]
>
// Compile error if `promotionCommandSchema` gains an action that is in neither list.
export const promotionActionsCovered: [UncoveredPromotion] extends [never] ? true : never = true
const representativePromotionSet = new Set<string>(representativePromotionActions)
const reviewerPromotionSet = new Set<string>(reviewerPromotionActions)
/** What a representative may send: never a decision, never an internal note. */
export const isRepresentativePromotionCommand = (command: { action: string; internal?: boolean }) =>
  representativePromotionSet.has(command.action) && command.internal !== true
export const isReviewerPromotionAction = (action: string) => reviewerPromotionSet.has(action)
/** Before approving or scheduling: the conflicts the 15-day rule would refuse, changing nothing. */
export const promotionCheckGroupsSchema = z.object({
  promotionId: commandUuid,
  groups: z.array(promotionGroupChoiceSchema).max(MAX_CONFIRMED_GROUPS),
  at: promotionInstant,
}) satisfies z.ZodType<PromotionsInput["checkGroups"]>
export const promotionGroupSearchSchema = z.object({
  query: storedText(z.string().trim().min(2).max(100)),
}) satisfies z.ZodType<PromotionsInput["searchGroups"]>
/** The representatives' search for the groups to ask for, on Telegram and WhatsApp. */
export const promotionTargetGroupSearchSchema = z.object({
  associationId: commandUuid,
  query: storedText(z.string().trim().min(2).max(100)),
}) satisfies z.ZodType<PromotionsInput["searchTargetGroups"]>
/** The first date, from `at` on, that the 15-day rule leaves free in the chosen groups. */
export const promotionFreeDateSchema = z.object({
  associationId: commandUuid,
  groups: z
    .array(z.object({ platform: promotionPlatform, id: z.number().int() }))
    .min(1)
    .max(MAX_PROMOTION_GROUPS),
  at: promotionInstant,
}) satisfies z.ZodType<PromotionsInput["firstFreeDate"]>
export const promotionExamSearchSchema = z.object({
  query: storedText(z.string().trim().min(2).max(100)),
  courseCode: z.number().int().optional(),
}) satisfies z.ZodType<PromotionsInput["searchExams"]>
/** The poster upload's string fields, for the MCP, which sends them with the file as FormData. */
export const promotionPosterFieldsSchema = z.object({ associationId: z.uuid() })
/** The poster upload for a promotion: as an event's, always for an association. */
export const promotionPosterFormSchema = posterFormSchema.refine(
  (form) => !!form.get("associationId"),
  "Richiesta di caricamento non valida"
)
