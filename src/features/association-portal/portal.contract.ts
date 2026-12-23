import { z } from "zod"

const storedText = (schema: z.ZodType<string, string>) =>
  schema.refine(
    (value) => !value.includes("\u0000") && !/[\uD800-\uDFFF]/u.test(value),
    "Il testo contiene un carattere non valido"
  )
const text = storedText(z.string().trim().max(20000))
const reason = storedText(z.string().trim().min(1).max(4000))
export const httpUrl = storedText(z.url().max(2048)).refine((s) => /^https?:\/\//i.test(s), "Usa un link HTTP o HTTPS")
export const linkSchema = z.object({
  platform: z.enum([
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
  ]),
  label: storedText(z.string().trim().min(1).max(100)),
  url: httpUrl,
})
export const MAX_PROFILE_COURSES = 20
export const MAX_PROFILE_CAMPUSES = 6
// Association contacts by function (backend#241), each with a visibility. Not to be confused with Recapiti
// (`supportContactsSchema`), PoliNetwork's own contacts for applicants.
export const contactFunction = z.enum(["presidency", "events", "collaborations", "communication", "other"])
/**
 * `public`: on the website, in the profile, reviewed with it. `associations`: also the representatives of every active
 * association, in the portal directory. `polinetwork`: only the association's own representatives and the Direttivo.
 */
export const contactVisibility = z.enum(["public", "associations", "polinetwork"])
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
})
/** A contact in the profile: the public ones, published with it. */
export const publicContactSchema = contactSchema.extend({ visibility: z.literal("public") })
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
  // Courses and campuses (backend#240): defaults, so that a backend that predates them still parses.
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
  /** Public contacts (backend#241), at most 10: none from a backend that predates them. */
  contacts: z.array(publicContactSchema).max(MAX_PUBLIC_CONTACTS).default([]),
})
/**
 * A profile as `save` and `publish` send it. A dashboard tab opened before courses, or contacts, existed leaves them out: they reach
 * the backend left out, which keeps the association's current ones. An empty list clears them.
 */
export const profileInputSchema = profileSchema.extend({
  courses: profileSchema.shape.courses.removeDefault().optional(),
  crossProgramme: profileSchema.shape.crossProgramme.removeDefault().optional(),
  campuses: profileSchema.shape.campuses.removeDefault().optional(),
  contacts: profileSchema.shape.contacts.removeDefault().optional(),
})
export const COURSE_LEVELS = ["bachelor", "master", "single-cycle"] as const
export const SCHOOL_IDS = ["auic", "icat", "3i", "design"] as const
/** A Politecnico course, as the profile editor offers it (`associationPortal.courses`). */
export const catalogueCourseSchema = z.object({
  code: z.number().int(),
  name: z.string(),
  level: z.enum(COURSE_LEVELS),
  school: z.enum(SCHOOL_IDS),
  /**
   * As in People: "96/23" for the current courses, "270" for the older ones, kept until their students finish. A profile
   * refers to the degree: codes with the same name, level and school are one degree. Empty from a backend without it.
   */
  regulation: z.string().default(""),
  campuses: z.array(z.string()),
  /** False for a course no longer offered: it stays on the profiles that list it, but cannot be chosen again. */
  active: z.boolean(),
})
/**
 * `associationPortal.courses`: the courses still offered and those no longer offered that a profile the viewer can see
 * lists, by school, level and name; the campuses are those of the courses still offered.
 */
export const courseCatalogueSchema = z.object({
  courses: z.array(catalogueCourseSchema),
  campuses: z.array(z.string()),
})
export type CatalogueCourse = z.infer<typeof catalogueCourseSchema>
export type CourseCatalogue = z.infer<typeof courseCatalogueSchema>
export const requestStatus = z.enum(["draft", "submitted", "changes", "approved", "rejected", "withdrawn"])
export const roleSchema = z.enum(["responsible", "collaborator"])
export const memberSchema = z.object({ sub: z.string(), name: z.string(), role: roleSchema, active: z.boolean() })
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
})
export type SupportContacts = z.infer<typeof supportContactsSchema>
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
export const requesterIdentitySchema = z.object({
  givenName: z.string().optional(),
  familyName: z.string().optional(),
  nameVerified: z.boolean().optional(),
})
export type AccessVerification = z.infer<typeof accessVerificationSchema>
export type RequesterIdentity = z.infer<typeof requesterIdentitySchema>
export const requestSchema = z.object({
  id: z.uuid(),
  redirectId: z.uuid().nullable().default(null),
  kind: z.enum(["registration", "access", "membership", "content"]),
  status: requestStatus,
  by: z.string(),
  byName: z.string(),
  requesterIdentity: requesterIdentitySchema.optional(),
  verification: accessVerificationSchema.optional(),
  responsibleResponse: z.enum(["confirmed", "declined"]).optional(),
  /** Still waiting for a responsible's answer, and some responsible can still give it; otherwise it is PoliNetwork's. */
  awaitingResponsible: z.boolean().optional(),
  /** Approved by accepting a responsible's invitation with the invited account, without PoliNetwork. */
  activatedByInvite: z.boolean().optional(),
  canConfirmAccess: z.boolean().optional(),
  explanation: z.string(),
  response: z.string(),
  reply: z.string().optional(),
  membershipSource: z.enum(["invite", "member"]).optional(),
  staffProposal: z.boolean().optional(),
  profile: profileSchema.nullable(),
  targetSub: z.string().nullable(),
  targetName: z.string().nullable(),
  targetEmail: z.string().default(""),
  role: roleSchema,
  email: z.string(),
  remove: z.boolean(),
  accepted: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  decidedBy: z.string().nullable(),
})
export const eventSchema = z.object({
  requestId: z.uuid().optional(),
  id: z.uuid(),
  at: z.string(),
  actor: z.string(),
  action: z.string(),
  detail: z.string(),
})
export const summarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  status: z.enum(["pending", "active", "suspended", "archived"]),
  registered: z.boolean(),
  published: z.boolean(),
  /** The published profile's logo; null from a backend that predates it. */
  logo: z.string().nullable().default(null),
  role: roleSchema.nullable(),
  pending: z.number(),
  unrepresented: z.boolean(),
  /** Deleted by the Direttivo: only approvers still see it, and may restore it. Null from an older backend. */
  deletedAt: z.string().nullable().default(null),
  /** The association it was merged into, for one deleted that way. */
  mergedInto: z.uuid().nullable().default(null),
  /** For approvers (backend#246): a handover is in progress. False from a backend that predates it. */
  handoverOngoing: z.boolean().default(false),
})
/**
 * Whether the association is open to collaborations, and the contact other associations write to (any visibility). A
 * backend that predates it answers closed.
 */
export const collaborationSchema = z.object({
  open: z.boolean(),
  contactId: z.uuid().nullable(),
  updatedAt: z.string().nullable().default(null),
})
export const CLOSED_COLLABORATION = { open: false, contactId: null, updatedAt: null }
// The guided handover (backend#246): an outgoing responsible hands the association over in three steps, a successor, the
// personal contacts reviewed and the open work checked. It never changes a representation by itself.
/** The steps `handoverConfirm` records. */
export const handoverSteps = ["contacts", "openItems"] as const
export const handoverSchema = z.object({
  id: z.uuid(),
  /** The responsible who started it, the only one who confirms, completes or cancels it (besides the Direttivo). */
  outgoingSub: z.string(),
  startedAt: z.string(),
  contactsConfirmedAt: z.string().nullable(),
  openItemsReviewedAt: z.string().nullable(),
})
/** A contact the checklist names: its ID, or the contact sent whole, which `detail.contacts` describes anyway. */
const checklistContact = z.union([z.uuid(), z.object({ id: z.uuid() }).transform((c) => c.id)])
const openItem = <S extends z.ZodType>(status: S) => z.object({ id: z.uuid(), title: z.string().default(""), status })
/**
 * For the outgoing responsible only, computed on read. `pendingSuccessors`: the open invitations, access requests and
 * role changes that would make someone responsible. `personalContacts`: those linked to them or with a name or phone.
 * `openItems`: the association's open profile requests, events not over (draft, submitted, changes) and promotions not
 * published.
 */
export const handoverChecklistSchema = z.object({
  successorReady: z.boolean(),
  pendingSuccessors: z
    .array(
      z.object({
        requestId: z.uuid(),
        kind: z.enum(["invitation", "access", "role"]),
        name: z.string(),
        status: requestStatus,
        /** An invitation the invitee accepted, waiting for PoliNetwork. */
        accepted: z.boolean().default(false),
      })
    )
    .default([]),
  personalContacts: z.array(checklistContact).default([]),
  openItems: z
    .object({
      profileRequests: z.array(openItem(requestStatus)).default([]),
      events: z.array(openItem(z.string())).default([]),
      promotions: z.array(openItem(z.string())).default([]),
    })
    .default({ profileRequests: [], events: [], promotions: [] }),
})
export const detailSchema = summarySchema.extend({
  revision: z.number().int(),
  profile: profileSchema,
  publishedProfile: profileSchema.nullable(),
  /**
   * For the association's representatives and the Direttivo, empty for anyone else: its contacts, public ones as in the
   * working profile, each `stale` once its linked representative stopped representing the association.
   */
  contacts: z.array(contactSchema.extend({ stale: z.boolean().default(false) })).default([]),
  collaboration: collaborationSchema.default(CLOSED_COLLABORATION),
  /** The handover in progress, for the association's representatives and the Direttivo; null otherwise. */
  handover: handoverSchema.nullable().default(null),
  /** Only for the outgoing responsible, while their handover is in progress. */
  handoverChecklist: handoverChecklistSchema.nullable().default(null),
  members: z.array(memberSchema),
  requests: z.array(requestSchema),
  events: z.array(eventSchema),
  notes: z.string().nullable(),
  canEdit: z.boolean(),
  canSubmit: z.boolean(),
  canManage: z.boolean(),
  operator: z.boolean(),
})
export const dashboardSchema = z.object({
  operator: z.boolean(),
  associations: z.array(summarySchema),
  requests: z.array(requestSchema.extend({ associationId: z.uuid(), associationName: z.string() })),
})
/** A contact as the directory lists it: what the viewer may see, the visibility when the backend names it. */
const directoryContactSchema = contactSchema
  .omit({ linkedSub: true })
  .extend({ visibility: contactVisibility.optional() })
export const directorySchema = z.array(
  // `logo`: null from a backend that predates it.
  z.object({
    id: z.uuid(),
    name: z.string(),
    logo: z.string().nullable().default(null),
    revision: z.number(),
    // The published profile's courses and campuses; none from a backend that predates them.
    courses: z.array(z.number()).default([]),
    crossProgramme: z.boolean().default(false),
    campuses: z.array(z.string()).default([]),
    canAskResponsible: z.boolean().optional(),
    /**
     * Only the contacts this viewer may see, as the backend filters them: public ones of the published profile for
     * everyone, `associations` ones too for a representative of an active association, all of them for its own
     * representatives and the Direttivo. None from a backend that predates them.
     */
    contacts: z.array(directoryContactSchema).default([]),
    /** `contactId` only when that contact is among `contacts`; also read from a `contact` the backend may send whole. */
    collaboration: z
      .object({
        open: z.boolean(),
        contactId: z.uuid().nullable().optional(),
        contact: z.object({ id: z.uuid() }).nullable().optional(),
      })
      .transform(({ open, contactId, contact }) => ({ open, contactId: contactId ?? contact?.id ?? null }))
      .default({ open: false, contactId: null }),
  })
)
const commandUuid = z.uuid().transform((id) => id.toLowerCase())
export const refSchema = z.object({ id: commandUuid })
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
})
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
  // The handover (backend#246): an active responsible starts it; only they confirm its steps and complete it.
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
])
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
] as const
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
] as const
/**
 * Applicant actions an operator sends too, through `reviewPortalAssociation` (`associations:review`): closing a stuck
 * handover, with a reason.
 */
export const sharedReviewActions = ["handoverCancel"] as const
type Uncovered = Exclude<Command["action"], (typeof operatorActions)[number] | (typeof applicantActions)[number]>
// Compile error if `commandSchema` gains an action that is in neither list.
export const actionsCovered: [Uncovered] extends [never] ? true : never = true
const operatorSet = new Set<string>(operatorActions)
const applicantSet = new Set<string>(applicantActions)
export const isOperatorAction = (action: string) => operatorSet.has(action)
export const isApplicantAction = (action: string) => applicantSet.has(action)
const reviewSet = new Set<string>([...operatorActions, ...sharedReviewActions])
/** What `reviewPortalAssociation` accepts: the operator actions, and the applicant actions operators share. */
export const isReviewAction = (action: string) => reviewSet.has(action)
export const invitationFlowSchema = z.object({ invite: z.uuid() })
export const inviteSchema = z.object({ token: z.string().min(32).max(128) })
export const invitationSchema = z.object({ associationName: z.string(), role: roleSchema, expiresAt: z.string() })
// Calendar events, as the backend's `associationEvents` router defines them (`src/associations/contract.ts`). An
// association proposes them; they reach the website only once PoliNetwork approves them.
export const eventStatus = z.enum(["draft", "submitted", "changes_requested", "approved", "rejected", "cancelled"])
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
})
export const eventTransitionSchema = z.object({
  id: z.uuid(),
  /**
   * A status change, or a comment that leaves the status as it is. `deleted` records who deleted the event and why.
   * `collaboration` is a co-organizer's answer to its invitation; `restored` is PoliNetwork refusing a change to a
   * published event, whose approved version comes back.
   */
  kind: z.enum(["transition", "comment", "deleted", "collaboration", "restored"]),
  from: eventStatus.nullable(),
  to: eventStatus.nullable(),
  at: z.string(),
  actorName: z.string(),
  note: z.string(),
  /** Only operators see internal notes. */
  internal: z.boolean(),
})
/**
 * A co-organizer's answer for the current submission. `legacy`: added before co-organizers were asked, so it counts as
 * confirmed until the event is sent to PoliNetwork again. `polinetwork`: the Direttivo published its own event without
 * waiting for this association, which is credited all the same.
 */
export const eventCollaborationDecision = z.enum(["confirmed", "declined", "legacy", "polinetwork"])
export type EventCollaborationDecision = z.infer<typeof eventCollaborationDecision>

/** Who prepares and sends an event: the association's representatives, or PoliNetwork's Direttivo. */
export const eventManager = z.enum(["association", "polinetwork"])
export const calendarEventSchema = z.object({
  id: z.uuid(),
  /** Null for PoliNetwork's own event, which `associationName` then names "PoliNetwork". */
  associationId: z.uuid().nullable(),
  associationName: z.string(),
  managedBy: eventManager.default("association"),
  /**
   * For an event the Direttivo prepared for an association: that association's answer, which publication always needs.
   * Null otherwise.
   */
  organizerConsent: z
    .object({ decision: eventCollaborationDecision.nullable(), canRespond: z.boolean() })
    .nullable()
    .default(null),
  coOrganizers: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      decision: eventCollaborationDecision.nullable().default(null),
      canRespond: z.boolean().default(false),
    })
  ),
  status: eventStatus,
  revision: z.number().int(),
  content: eventContentSchema,
  createdByName: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  transitions: z.array(eventTransitionSchema),
  /**
   * The version on the website's calendar, as PoliNetwork last approved it, with the co-organizers credited there (those
   * that confirmed). It stays online while a change is prepared and reviewed, until it is approved, cancelled or
   * deleted. Null when the event was never approved.
   */
  published: z
    .object({
      content: eventContentSchema,
      approvedAt: z.string(),
      coOrganizers: z.array(z.object({ id: z.uuid(), name: z.string() })),
    })
    .nullable()
    .default(null),
  /**
   * The viewer represents an invited association only (a co-organizer, or the organizer of an event the Direttivo
   * prepared). Invited associations see an event, read-only, once it has been sent for the first time.
   */
  coOrganizer: z.boolean(),
  canEdit: z.boolean(),
  canSubmit: z.boolean(),
  canWithdraw: z.boolean(),
  /**
   * The Direttivo publishes its own event at once: no association is asked or emailed, and those that have not answered
   * are credited (`polinetwork`).
   */
  canPublish: z.boolean().default(false),
  canCancel: z.boolean(),
  canDelete: z.boolean(),
  canComment: z.boolean(),
  operator: z.boolean(),
})
export const calendarEventListSchema = z.array(calendarEventSchema)
export const eventListSchema = z.object({ associationId: commandUuid })
export const eventQueueSchema = z.object({ status: eventStatus.optional() })
/** The client picks the event's ID, so a retried creation finds the event it already made. */
export const eventCreateSchema = z.object({ id: commandUuid, associationId: commandUuid, content: eventContentSchema })
/** The Direttivo's own event: organized by PoliNetwork (`associationId: null`) or by an active association. */
export const eventCreateAsPoliNetworkSchema = z.object({
  id: commandUuid,
  associationId: commandUuid.nullable(),
  content: eventContentSchema,
})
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
])
/**
 * Event commands only approvers send (`reviewPortalEvent`). Cancel, delete and comment are open to both sides: an
 * operator sends them through the review function too, the only one that may carry an internal note.
 */
export const eventOperatorActions = ["changes", "approve", "reject", "publish"] as const
export const eventRepresentativeActions = ["save", "submit", "withdraw", "respondCollaboration"] as const
export const eventSharedActions = ["cancel", "delete", "comment"] as const
type UncoveredEvent = Exclude<
  EventCommand["action"],
  | (typeof eventOperatorActions)[number]
  | (typeof eventRepresentativeActions)[number]
  | (typeof eventSharedActions)[number]
>
// Compile error if `eventCommandSchema` gains an action that is in no list.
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

// Promotion credits (backend#245, the backend's `associationCredits` router): RRI reg. 4 art. 7 c. 4–7 and 10. Every
// amount is an integer in hundredths of a credit (0.25 = 25). Off until the Direttivo turns them on.
/** The general credits, and the bonus spendable only in the small courses the rules list (c. 7). */
export const creditBuckets = ["general", "bonus"] as const
export const creditBucket = z.enum(creditBuckets)
export const creditEntryKinds = ["grant", "bonus", "expiry", "debit", "reversal", "adjustment", "sanction"] as const
export const creditEntryKind = z.enum(creditEntryKinds)
/** The most any amount in the rules or an adjustment may be: 1000 credits. */
export const CREDIT_MAX = 100_000
const credits = z.number().int().min(0).max(CREDIT_MAX)
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
/** A semester's first day in Europe/Rome, the same every year: never 29 February. */
export const semesterStartSchema = z
  .object({ month: z.number().int().min(1).max(12), day: z.number().int().min(1).max(31) })
  .refine((s) => s.day <= DAYS_IN_MONTH[s.month - 1], "Choose a day every year has")
/** The target kinds with a fixed cost (c. 5); "other" is priced by the reviewer at approval. */
export const creditCostKinds = [
  "levelGeneral",
  "courseAll",
  "examGroup",
  "courseBroadcast",
  "poliassociazioni",
] as const
export const creditRulesSchema = z.object({
  enabled: z.boolean(),
  /** What every registered association gets each semester (c. 4): it doesn't accumulate. */
  semesterGrant: credits,
  semesterStarts: z
    .array(semesterStartSchema)
    .min(1)
    .max(4)
    .refine(
      (starts) => new Set(starts.map((s) => `${s.month}-${s.day}`)).size === starts.length,
      "Semester starts must be different"
    ),
  costs: z.object({
    levelGeneral: credits,
    courseAll: credits,
    examGroup: credits,
    courseBroadcast: credits,
    poliassociazioni: credits,
  }),
  /** The cost in a course the association lists, as a percentage (c. 6). */
  ownCourseMultiplierPercent: z.number().int().min(0).max(100),
  /** Associations of small courses (c. 7): this much more a semester, spendable only in those courses. */
  bonus: z.object({
    amount: credits,
    courseCodes: z
      .array(z.number().int())
      .max(500)
      .refine((codes) => new Set(codes).size === codes.length, "List each course once"),
  }),
  /** The grants a sanction skips (c. 10). */
  sanctionSemesters: z.number().int().min(0).max(10),
})
/** `from`: the rules the change was made on, refused when they are no longer the ones in force. */
export const creditSaveRulesSchema = z.object({ rules: creditRulesSchema, from: creditRulesSchema })
/** A semester, named by its first day: `2027-02-01`. */
export const creditPeriod = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
export const creditBreakdownSchema = z.object({
  targetIndex: z.number().int().nonnegative(),
  /** Null for an "other" target the reviewer hasn't priced yet. */
  amount: z.number().int().nullable(),
  /** The course discount applied. */
  multiplied: z.boolean(),
  bucket: creditBucket,
})
export const promotionCostSchema = z.object({
  /** The priced targets' total. */
  estimate: z.number().int(),
  /** Some "other" target waits for the reviewer's price. */
  unpriced: z.boolean(),
  breakdown: z.array(creditBreakdownSchema),
  /** What approval debited, from the confirmed groups, and in which semester. */
  final: z
    .object({ amount: z.number().int(), period: creditPeriod, breakdown: z.array(creditBreakdownSchema) })
    .nullable()
    .default(null),
})
export const creditEntrySchema = z.object({
  id: z.string(),
  period: creditPeriod,
  kind: creditEntryKind,
  bucket: creditBucket,
  /** Signed: a debit is negative. */
  amount: z.number().int(),
  promotionId: z.uuid().nullable().default(null),
  promotionTitle: z.string().nullable().default(null),
  reversesId: z.string().nullable().default(null),
  reason: z.string().nullable().default(null),
  at: z.string(),
})
export const creditSanctionSchema = z.object({
  /** The first semester without a grant, and how many. */
  fromPeriod: creditPeriod,
  periods: z.number().int(),
  reason: z.string(),
  at: z.string(),
})
export const creditAccountSchema = z.object({
  associationId: z.uuid(),
  /** The last semester the Direttivo opened, null before the first. */
  period: creditPeriod.nullable(),
  balance: z.object({ general: z.number().int(), bonus: z.number().int() }),
  /**
   * What the association's submitted requests are expected to take from each bucket, by their estimates: they share one
   * bonus, and what they leave of each is what another request can count on.
   */
  expected: z.object({ general: z.number().int(), bonus: z.number().int() }),
  /** The association's published courses, which the course discount and the bonus read. */
  courses: z.array(z.number().int()).default([]),
  /** A sanction still skipping grants, if any. */
  sanction: creditSanctionSchema.nullable().default(null),
  /** Newest first. */
  entries: z.array(creditEntrySchema),
})
export const creditAccountInputSchema = z.object({ associationId: commandUuid })
export const creditOverviewSchema = z.object({
  /**
   * The semester running today (Europe/Rome), and whether its grant has run: the last one opened keeps its first day
   * when the rules move their starts, until another begins.
   */
  current: creditPeriod,
  open: z.boolean(),
  /** Every semester opened, newest first. */
  periods: z.array(z.object({ period: creditPeriod, openedAt: z.string(), openedByName: z.string() })),
  associations: z.array(
    z.object({
      associationId: z.uuid(),
      name: z.string(),
      general: z.number().int(),
      bonus: z.number().int(),
      lastGrant: creditPeriod.nullable(),
      /** The last semester a sanction skips, while one does. */
      sanctionedUntil: creditPeriod.nullable().default(null),
    })
  ),
})
export const creditOpenPeriodSchema = z.object({ period: creditPeriod, dryRun: z.boolean() })
export const creditOpenPeriodResultSchema = z.object({
  period: creditPeriod,
  dryRun: z.boolean(),
  /** The semester had already been opened: only associations still without its grant get one. */
  alreadyOpen: z.boolean(),
  /** Associations granted, those also given the bonus, and those excluded by a sanction. */
  granted: z.number().int(),
  bonus: z.number().int(),
  sanctioned: z.number().int(),
})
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
})
export const creditSanctionInputSchema = z.object({ id: commandUuid, associationId: commandUuid, reason: creditReason })

// Promotion requests (backend#243, the backend's `associationPromotions` router): RRI reg. 4 art. 7. An association asks
// PoliNetwork to post a message in its channels and groups; a reviewer (`associations:promotions:review`) confirms the
// Telegram groups, schedules it and marks it published once posted by hand.
export const promotionStatuses = [
  "draft",
  "submitted",
  "changes_requested",
  "approved",
  "scheduled",
  "published",
  "rejected",
  "withdrawn",
] as const
export const promotionStatus = z.enum(promotionStatuses)
/** Telegram's limits: a message, or the caption of a photo (a promotion with a poster). */
export const PROMOTION_TEXT_MAX = 4096
export const PROMOTION_CAPTION_MAX = 1024
export const PROMOTION_TITLE_MAX = 120
/** `PROMOTION_MIN_NOTICE_DAYS` in the backend: at submission, the desired date is at least this far ahead. */
export const PROMOTION_MIN_NOTICE_DAYS = 3
/** RRI c. 8: two promotions in the same Telegram group at least this far apart, whichever association sent them. */
export const PROMOTION_GROUP_GAP_DAYS = 15
export const MAX_PROMOTION_TARGETS = 10
export const promotionLevels = ["bachelor", "master", "single-cycle", "bachelor-master"] as const
/** The channel types of c. 5, in the order the form offers them. */
export const promotionTargetKinds = [
  "poliassociazioni",
  "courseBroadcast",
  "courseAll",
  "levelGeneral",
  "examGroup",
  "other",
] as const
/** The target kinds that name Telegram groups: the 15-day rule covers only these, never channels or "other". */
export const PROMOTION_GROUP_KINDS = ["courseAll", "levelGeneral", "examGroup"] as const
export const promotionTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("poliassociazioni") }),
  z.object({ kind: z.literal("courseBroadcast"), courseCode: z.number().int() }),
  z.object({ kind: z.literal("courseAll"), courseCode: z.number().int() }),
  z.object({ kind: z.literal("levelGeneral"), level: z.enum(promotionLevels) }),
  /** An exam's code in `polimi_exams` (six digits), optionally narrowed to one course's tracks. */
  z.object({
    kind: z.literal("examGroup"),
    examCode: z.string().regex(/^[0-9]{6}$/),
    courseCode: z.number().int().nullable(),
  }),
  z.object({ kind: z.literal("other"), description: storedText(z.string().trim().min(1).max(300)) }),
])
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
  })
/** A confirmed destination: for a group target, a Telegram group the bot knows; for a channel or "other", a name. */
export const promotionGroupChoiceSchema = z.object({
  targetIndex: z.number().int().nonnegative(),
  telegramId: z.number().int().nullable(),
  title: storedText(z.string().trim().min(1).max(200)),
})
export const promotionTransitionSchema = z.object({
  id: z.string(),
  /** A status change, or a comment that leaves the status as it is. */
  kind: z.enum(["transition", "comment"]),
  from: promotionStatus.nullable(),
  to: promotionStatus.nullable(),
  at: z.string(),
  actorName: z.string(),
  /** The reason, the comment, or empty. */
  body: z.string(),
  /** Only reviewers see internal notes: the backend never sends them to anyone else. */
  internal: z.boolean(),
  /**
   * What the command set: the scheduled time (`at`); for a rejection or withdrawal after approval with credits on
   * (backend#245), whether the debited credits were returned or not, because the semester had ended.
   */
  data: z
    .object({ at: z.string().optional(), credits: z.enum(["returned", "notReturned"]).optional() })
    .nullable()
    .default(null),
})
export const promotionPublishedSchema = z.object({
  at: z.string(),
  /** One per confirmed group: the message's link (`t.me/...`), or null when the group has none. */
  links: z.array(z.object({ telegramId: z.number().int().nullable(), title: z.string(), url: httpUrl.nullable() })),
})
export const promotionSchema = z.object({
  id: z.uuid(),
  associationId: z.uuid(),
  associationName: z.string(),
  /** The calendar event it promotes, when it was created from one. */
  eventId: z.uuid().nullable().default(null),
  status: promotionStatus,
  revision: z.number().int(),
  content: promotionContentSchema,
  authorName: z.string(),
  /** The groups the reviewer confirmed at approval, rewritten by later commands; null before. */
  resolution: z
    .object({ groups: z.array(promotionGroupChoiceSchema) })
    .nullable()
    .default(null),
  scheduledAt: z.string().nullable().default(null),
  published: promotionPublishedSchema.nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
  /** Internal notes only for reviewers. The lists leave the history out. */
  transitions: z.array(promotionTransitionSchema).default([]),
  /** The association's published courses, for the course discount of phase 6. */
  associationCourses: z.array(z.number()).default([]),
  /** With credits on (backend#245): the estimate, and the final cost once approved; null with credits off. */
  cost: promotionCostSchema.nullable().default(null),
  /** The viewer reviews promotions (`admin:access` and `associations:promotions:review`). */
  reviewer: z.boolean().default(false),
  /** The viewer's own commands as a representative, as the backend allows them now. */
  canEdit: z.boolean().default(false),
  canSubmit: z.boolean().default(false),
  canWithdraw: z.boolean().default(false),
  canComment: z.boolean().default(false),
})
export const promotionListSchema = z.array(promotionSchema)
export const promotionListInputSchema = z.object({ associationId: commandUuid })
/** The reviewers' queue: every association, optionally one status and a range of desired dates. */
export const promotionQueueSchema = z.object({
  status: promotionStatus.optional(),
  from: promotionInstant.optional(),
  to: promotionInstant.optional(),
})
/** The client picks the ID when the form opens, so a retried creation finds the promotion it already made. */
export const promotionCreateSchema = z.object({
  id: commandUuid,
  associationId: commandUuid,
  content: promotionContentSchema,
  eventId: commandUuid.optional(),
})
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
    groups: z.array(promotionGroupChoiceSchema).min(1).max(100),
    /** With credits on (backend#245): the reviewer's price for every "other" target, in hundredths. */
    otherPrices: z
      .array(z.object({ targetIndex: z.number().int().nonnegative(), amount: z.number().int().min(0).max(100_000) }))
      .max(MAX_PROMOTION_TARGETS)
      .default([]),
  }),
  z.object({ ...promotionBase, action: z.literal("reject"), reason }),
  z.object({ ...promotionBase, action: z.literal("schedule"), at: promotionInstant }),
  z.object({
    ...promotionBase,
    action: z.literal("markPublished"),
    at: promotionInstant,
    links: z.array(z.object({ resolutionIndex: z.number().int().nonnegative(), url: httpUrl.nullable() })).max(100),
  }),
])
/** Commands a representative sends (`changePortalPromotion`); a comment from them is never internal. */
export const representativePromotionActions = ["save", "submit", "withdraw", "comment"] as const
/** Commands a reviewer sends (`reviewPortalPromotion`), the only ones that may carry an internal note. */
export const reviewerPromotionActions = [
  "comment",
  "requestChanges",
  "approve",
  "reject",
  "schedule",
  "markPublished",
] as const
type UncoveredPromotion = Exclude<
  PromotionCommand["action"],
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
  groups: z.array(promotionGroupChoiceSchema).max(100),
  at: promotionInstant,
})
export const promotionConflictSchema = z.object({
  telegramId: z.number().int(),
  title: z.string(),
  promotionId: z.uuid(),
  associationName: z.string(),
  /** When the other promotion is (or was) posted there. */
  at: z.string(),
  /** The first time at or after the requested one with no promotion in that group within 15 days. */
  nextFreeAt: z.string(),
})
export const promotionCheckResultSchema = z.object({ conflicts: z.array(promotionConflictSchema) })
export const promotionGroupSearchSchema = z.object({ query: storedText(z.string().trim().min(2).max(100)) })
export const promotionGroupSchema = z.object({
  telegramId: z.number().int(),
  title: z.string(),
  tag: z.string().nullable().default(null),
  labels: z.array(z.string()).default([]),
})
export const promotionGroupListSchema = z.array(promotionGroupSchema)
export const promotionExamSearchSchema = z.object({
  query: storedText(z.string().trim().min(2).max(100)),
  courseCode: z.number().int().optional(),
})
export const promotionExamSchema = z.object({
  examCode: z.string(),
  nameIt: z.string(),
  nameEn: z.string(),
  /** The courses whose tracks list the exam this year (`polimi_track_exams`), for the course discount's estimate. */
  courses: z.array(z.number().int()).default([]),
})
export const promotionExamListSchema = z.array(promotionExamSchema)
/** The poster upload for a promotion: as an event's, always for an association. */
/** The poster upload's string fields, for the MCP, which sends them with the file as FormData. */
export const promotionPosterFieldsSchema = z.object({ associationId: z.uuid() })
export const promotionPosterFormSchema = posterFormSchema.refine(
  (form) => !!form.get("associationId"),
  "Richiesta di caricamento non valida"
)

/**
 * What "Da fare" can say (backend#242, `associationPortal.home`; promotions from backend#243). Later phases add their
 * own kinds (handover) backend-first: `homeItemSchema` keeps a kind this version doesn't know, which the page shows generically.
 */
export const homeItemKinds = [
  "profile.changes",
  "profile.draft",
  "profile.toSubmit",
  "profile.unpublished",
  "access.toConfirm",
  "request.changes",
  "contact.stale",
  "event.toAnswer",
  "event.changes",
  "event.draft",
  "event.upcoming",
  "promotion.changes",
  "promotion.draft",
  "promotion.scheduled",
  "promotion.published",
  "handover.ongoing",
] as const
export const homeItemKind = z.enum(homeItemKinds)
export type HomeItemKind = z.infer<typeof homeItemKind>
/** "action": someone waits on this account. "todo": unfinished work. "info": no action needed. */
export const homeUrgencies = ["action", "todo", "info"] as const
export type HomeUrgency = (typeof homeUrgencies)[number]
const isHomeUrgency = (value: string): value is HomeUrgency => homeUrgencies.some((urgency) => urgency === value)
const homeCount = z.number().int().nonnegative()
export const homeItemSchema = z.object({
  // A known kind, or any other from a newer backend: kept, never dropped, never a parse error.
  kind: z.union([homeItemKind, z.string().min(1).max(100)]),
  associationId: z.uuid(),
  associationName: z.string(),
  /** The request, event, promotion or contact the item is about, when there is one. */
  targetId: z.string().nullable().default(null),
  // An urgency a newer backend adds reads as a reminder, the least pressing.
  urgency: z.string().transform((urgency): HomeUrgency => (isHomeUrgency(urgency) ? urgency : "info")),
  /** When it matters: an event's start, a promotion's desired date, a request's submission. */
  at: z.string().nullable().default(null),
})
/**
 * `associationPortal.home`: what needs the viewer's attention across every association they deal with, computed from
 * current state on every call (never stored), sorted by urgency, then `at`, then name. `counters` only for approvers,
 * each only with the permission that reviews its queue: a counter that is absent has no tile.
 */
export const homeSchema = z.object({
  items: z.array(homeItemSchema),
  counters: z
    .object({
      /** Submitted profile proposals (`associations:review`). */
      profiles: homeCount.optional(),
      /** Submitted registrations (`associations:review`). */
      registrations: homeCount.optional(),
      /** Access and representative requests waiting for the Direttivo (`associations:review`). */
      access: homeCount.optional(),
      /** Events submitted for review (`associations:review`). */
      events: homeCount.optional(),
      /** Ongoing handovers, from phase 7 (`associations:review`). */
      handovers: homeCount.optional(),
      /** Submitted promotions, from phase 5 (`associations:promotions:review`). */
      promotions: homeCount.optional(),
      /** Approved promotions not scheduled yet (`associations:promotions:review`). */
      promotionsToSchedule: homeCount.optional(),
      /** Scheduled promotions whose time passed without being marked published (`associations:promotions:review`). */
      promotionsOverdue: homeCount.optional(),
    })
    .nullable()
    .default(null),
})
export type HomeItem = z.infer<typeof homeItemSchema>
export type Home = z.infer<typeof homeSchema>
export type HomeCounters = NonNullable<Home["counters"]>
export type Profile = z.infer<typeof profileSchema>
export type Contact = z.infer<typeof contactSchema>
export type PublicContact = z.infer<typeof publicContactSchema>
export type ContactFunction = z.infer<typeof contactFunction>
export type ContactVisibility = z.infer<typeof contactVisibility>
export type Collaboration = z.infer<typeof collaborationSchema>
export type Handover = z.infer<typeof handoverSchema>
export type HandoverChecklist = z.infer<typeof handoverChecklistSchema>
export type HandoverStep = (typeof handoverSteps)[number]
export type DirectoryEntry = z.infer<typeof directorySchema>[number]
export type Dashboard = z.infer<typeof dashboardSchema>
export type Request = z.infer<typeof requestSchema>
export type Detail = z.infer<typeof detailSchema>
export type ProfileInput = z.infer<typeof profileInputSchema>
export type Command = z.infer<typeof commandSchema>
export type Member = z.infer<typeof memberSchema>
export type Event = z.infer<typeof eventSchema>
export type EventStatus = z.infer<typeof eventStatus>
export type EventManager = z.infer<typeof eventManager>
export type EventContent = z.infer<typeof eventContentSchema>
export type EventTransition = z.infer<typeof eventTransitionSchema>
export type EventCommand = z.infer<typeof eventCommandSchema>
export type CalendarEvent = z.infer<typeof calendarEventSchema>
export type PromotionStatus = z.infer<typeof promotionStatus>
export type PromotionTarget = z.infer<typeof promotionTargetSchema>
export type PromotionTargetKind = PromotionTarget["kind"]
export type PromotionLevel = (typeof promotionLevels)[number]
export type PromotionContent = z.infer<typeof promotionContentSchema>
export type PromotionGroupChoice = z.infer<typeof promotionGroupChoiceSchema>
export type PromotionTransition = z.infer<typeof promotionTransitionSchema>
export type Promotion = z.infer<typeof promotionSchema>
export type PromotionCommand = z.infer<typeof promotionCommandSchema>
export type PromotionConflict = z.infer<typeof promotionConflictSchema>
export type PromotionGroup = z.infer<typeof promotionGroupSchema>
export type PromotionExam = z.infer<typeof promotionExamSchema>
export type PromotionQueueFilter = z.infer<typeof promotionQueueSchema>
export type CreditBucket = z.infer<typeof creditBucket>
export type CreditEntryKind = z.infer<typeof creditEntryKind>
export type CreditRules = z.infer<typeof creditRulesSchema>
export type CreditBreakdown = z.infer<typeof creditBreakdownSchema>
export type PromotionCost = z.infer<typeof promotionCostSchema>
export type CreditEntry = z.infer<typeof creditEntrySchema>
export type CreditAccount = z.infer<typeof creditAccountSchema>
export type CreditOverview = z.infer<typeof creditOverviewSchema>
export type CreditOpenPeriodResult = z.infer<typeof creditOpenPeriodResultSchema>
