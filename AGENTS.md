# Agent instructions

Start with [CONTRIBUTING.md](CONTRIBUTING.md) to choose a local development mode. See [README.md](README.md) for runtime
settings and [docs/design.md](docs/design.md) for UI rules.

## Architecture

- **Routes** (`src/routes/`): `/dashboard` loads a fresh `me.access` via the BFF. Authenticated applicants can open Associazioni; internal areas retain their exact permissions. The route context
  carries display user data and permissions, never tokens. Navigation and mutation controls use exact permissions.
- **Auth**: `/auth/login`, `/auth/callback` and POST `/auth/logout` implement OIDC with PKCE/state/nonce through
  `openid-client`. ID tokens are signature-checked. Tokens remain in the dedicated Redis server session store.
  `src/start.ts` validates the configured Origin on all state-changing requests. There is no Better Auth proxy.
  Before the framework reads a POST server function's body, `src/start.ts` sends a caller without a session to
  sign-in and refuses a body over its limit (`src/server/server-function-gate.ts`): 1 MiB, or the function's entry in
  `server-function-limits.server.ts`, which every function taking `FormData` needs (test).
  The page a sign-in returns to is kept for an hour in its own sealed cookie (`returnCookie`): a sign-in that fails in
  a way a retry fixes (expired, interrupted, Auth's `login_required`) restarts once towards it, and `/login?error=`
  explains the rest with Try again towards it (a fresh attempt, which may restart once again) (`afterFailedLogin` in `src/server/oidc-login.ts`).
- **Server functions** attach `adminMiddleware` for reads, and their exact permission middleware for mutations:
  grants, Telegram groups, WhatsApp groups, labels, group suggestions, website content, reports, People (write, appoint, link, delete, team), and
  Soci (`soci:write`: admit, register, edit, change number), and Regolamenti (`regulations:write`, `:manage`,
  `:rectify`). Soci reads use `sociReadMiddleware` (`soci:read`).
  The backend independently checks every procedure. `context.backend` forwards a bearer token, never cookies.
- **Features** (`src/features/<area>/`): pages, dialogs, validation and `*.functions.ts` server functions.
- **Telegram moderation** (`src/features/telegram/moderation/`, Telegram › Moderation): the cards the bot posts for
  moderators (user reports, campaign spam reviews, messages sent with a grant), through `moderationApi(context)`, which
  calls the backend's `tg.moderation.*` and `tg.auditLog.list` through the typed client (types in `moderation.types.ts`,
  inputs in `moderation.validation.ts`) and serves `moderation.fake.server.ts` in agent mode (`AGENT_BACKEND_TOKEN`
  calls a local backend instead). Any of `MODERATION_PERMISSIONS` opens the cards; `tg:audit:read` opens the log. A
  button is pressed in the bot, as the caller's linked Telegram account and with its checks: the page shows
  `item.actions` and never decides who may act. An action the dashboard doesn't know has no button and an unknown
  outcome reads as Handled, until the package is bumped. `act` answers with an `error` when nothing was done, or returns
  a `refusal` when the backend refused before asking the bot; after a `timeout`, or anything it throws (a lost answer),
  the bot may still do it, so never retry it automatically. A reported message, or one under spam review,
  in another language comes with `message.translation`, made by the backend when the bot posts the card: the dashboard
  only shows it.
- **Live updates** (`src/features/live/`): what the bot or the website changes reaches an open page at once. The browser
  opens a WebSocket on `/api/live` while its tab is visible (`LiveProvider`, `admin:access`); the route checks the Origin
  and the session, then `live.server.ts` opens one to the backend's `/dashboard` namespace with the user's token. Only
  the topic that changed travels (`LIVE_TOPICS`, the backend's `LiveTopic`), never data: `useLiveReload(topics, hold)`
  reloads the page through its loader, at most every 2 s, and waits while `hold` is true (an open dialog, an action
  running, older pages loaded). A page showing something the bot changes calls it, with `topics` in a constant. The
  shell's counts read again only the one that changed (`useLivePending`, `LIVE_COUNTS`). The backend cuts the connection
  when the access token expires, so the browser connects again every few minutes, reads everything again, and the open
  tab counts as activity for the session. Nitro would accept a WebSocket on every path:
  `src/server/websocket-upgrades.ts` refuses all but this one. Agent mode connects but hears nothing without
  `AGENT_BACKEND_TOKEN`.
- **Microsoft 365**: read the member directory with `azure:members:read`, and list groups and their members with
  `azure:groups:read`, both read-only. Group membership is never edited from the dashboard: admitting a socio (People ›
  Soci) adds only that socio's account to Soci, new or existing, from which the IdP derives the Socio role, so adding or
  removing anyone in a group would grant or revoke IdP roles. Nothing else about users or groups can be edited from
  Microsoft 365's pages.
- **People** (`src/features/people/`): every page reads and writes through `peopleApi(context)`, which calls the
  backend's `people.*` through the typed client (types in `types.ts`, inputs in `people.validation.ts`) and, in agent mode, uses the
  in-memory fake (`AGENT_PERMISSIONS`, `AGENT_PERSON` pick the viewer). A person's roles are assignments (Admin, Capo
  Admin, team member or Lead, nothing else): `pending` until the record is linked to an account, then held by
  PoliNetwork Auth, which may refuse a change; pages show each assignment's status and Auth's refusal word for word.
  A record's profile is its course (from the backend's Politecnico course list, `people.courses.list`), campus, other
  associations and student representative seats; associations and seats need `people:read`. The person page reads as
  one person: the linked account's `identity` from Auth (name, self-declared or not, email, Telegram, PoliNetwork APS),
  then for `soci:read` the `socio` the backend joins through that account's PoliNetwork APS (never stored, never by
  name), then People's sections; the socio page links back with `person` for `people:read`, and Overview and Admins add
  `socioNumber` for `soci:read` (agent mode joins the two fakes the same way, `SOCI_ACCOUNTS` in the People fixtures).
  `people:write` edits records, admins and invites, and merges duplicates (`MergeRecordsDialog`; `people:link` too when
  a link moves), `people:appoint` Capo Admins and Leads, `people:link` links and unlinks by hand, `people:delete`
  deletes a record that never became real (`DeletePersonDialog`, offered from `persons.get`'s `deletion`); both run the
  backend's `dryRun` first and the person page's Manage record card holds them. Overview and Admins select rows for bulk invites and roles, and Overview's Add people takes pasted
  rows or a CSV: each confirmed by the backend's `dryRun` and answered row by row (`people-bulk.ts`,
  `BulkActionDialog`, `AddPeopleDialog`; the MCP has the same bulk operations). Invite links open `/people/invite`, outside the dashboard shell and its gate, so an account with no
  permissions yet can accept one (`peopleInviteMiddleware`: signed in, the token is the proof); the old
  `/dashboard/account/me?peopleInvite=` links redirect there. `/dashboard` admits `people:self` without
  `admin:access`; Capo Admin and Team Lead come from the person's own record (`peopleRoles` in the route context) and
  only open their sections. Census is an unconnected mockup (#138): static sample data from `mockup-data.ts`, no server
  functions, disabled actions and a `MockupBanner`, gated by `people:read`, to be rebuilt in Phase 3 (#145). Handoff
  notes, decisions and the plan: `docs/people/`.
- **Soci** (`src/features/soci/`, People's Soci group): the Libro Soci, through `sociApi(context)`, which calls the
  backend's `soci.*` through the typed client (types in `types.ts`, inputs in `soci.validation.ts`) and serves `soci.fake.server.ts` in agent
  mode. `soci:read` opens Register and the socio pages, `soci:write` admits (a new Microsoft 365 account in Soci, or an
  existing PoliNetwork account found by address and added to Soci, then the record), registers an account already in
  Soci, edits and changes member numbers, which moved here from Microsoft 365 › Members. Soci › Fees reviews uploaded transfer receipts (Confirm, Reject) and marks fees as paid, also from the socio
  page. My area's Socio card (`soci.me.*`, `people:self`, `soci-self.functions.ts`) shows the signed-in socio's fee, bank
  details, Upload transfer receipt and Complete your details; a socio without a People record sees only that card.
  `AGENT_SOCIO` picks the socio My area shows in agent mode. Design: `docs/people/soci.md`.
- **Setup checklist** (`setup-checklist.tsx`, top of My area): Telegram (from `me.access`), PoliNetwork APS for soci
  and a passkey, each through PoliNetwork Auth's `/link` and back (`linkMethodUrl`, `src/lib/idp-links.ts`); the page
  it returns to runs `useLinkReturn`, which drops the session's cached access (`refreshMyAccess`) and reloads. The
  account's choices ("Not a socio", passkey dismissed, `doneSince`) are the backend's `me.updateChecklist`.
  `AGENT_TELEGRAM_ID=none` previews an account without Telegram.
- **Regolamenti** (`src/features/regulations/`): every PoliNetwork document, through `regulationsApi(context)`, which
  calls the backend's `regulations.*` through the typed client (`regulations.types.ts`, inputs in
  `regulations.validation.ts`) and, in agent
  mode, serves `regulations.fake.server.ts` with a local Hocuspocus and `xelatex` (`AGENT_BACKEND_TOKEN` calls a local
  backend instead; `AGENT_REGULATIONS_ASSIGNMENTS=true` makes an account without `regulations:read` a member of the
  sample drafts). Documenti groups documents by `kind`: regolamenti (the RRI's procedure `rri`), documenti generali
  and private ones from a template (procedure `documento`: bozza → pubblicata, "Pubblica"), uploaded PDFs (private,
  read-only, a new version is a new upload) and sola consultazione (Statuto, Elettorale: only the PDF, no drafts).
  `regulations:read` opens Documenti and every draft as a viewer, `regulations:write` creates drafts, assigns members,
  merges and sends to approval, `regulations:manage` records the approval, emanates or publishes, regenerates the
  differences, creates documents (repository: a pull request, "In creazione" until it merges; or private) and uploads
  PDFs, `regulations:rectify` rettifiche and Deleghe. Per-draft access (viewer, commenter, editor) and deleghe are
  backend data: `regulations.me.get` admits an account without `admin:access` to Regolamenti › Bozze only, draft-scoped
  server functions use `regulationsAssigneeMiddleware`, and pages act on the document's `editable` and the draft's `can`
  from the backend. A secret draft (`secret`) is seen only by its creator and the members they add, permissions
  notwithstanding, and its procedure stays closed until the creator makes it visible (`drafts.reveal`, for good). Every PDF opens in `PdfDialog`. The editor connects to the collab service with a single-use ticket
  from a server function, never a token. UI copy is Italian. Details: `docs/regulations/README.md`.
- **Email signature** (`src/features/signature/`, Account › Email signature, `admin:access` or `people:self`): a signature to
  paste into Gmail, Outlook, Apple Mail or Thunderbird, for PoliNetwork, a project or oneself (`scope`, which sets
  organization, logo, layout and color). Roles come from the template library (`ROLE_PRESETS`: offices of the
  Direttivo, Lead or member of each team, Admin and Capo Admin, Socio, delega, and project and personal starting
  points), which combine up to `MAX_ROLES` lines ordered by `rank`, presets of one `exclusive` set replacing each
  other; the important offices carry their reference mailbox (`MAILBOXES`: direttivo@, it@, hr@, events@, social@…),
  shown once beside its role. Titles switch between masculine and feminine forms (`applyForm`). Every line stays
  editable and nothing is checked against the person's roles. A project or personal signature takes initials
  (`monogram`, a table cell of the accent color) or the person's own logo (a public HTTPS PNG/JPG address: mail
  clients block uploads, `data:` URIs and SVG). Name and email start from the account; the browser remembers the rest
  (`localStorage`, per account, with separate settings for each scope). Preview and layout thumbnails
  carry `data-private`. No server functions. The contacts' icons (`signature/icons`) are drawn by `scripts/build-signature-icons.mjs` and linked at `ICONS_COMMIT`;
  signatures in use keep pointing there, so never rewrite or delete that commit. `signature.ts` builds the email-safe HTML (tables, inline styles, sized
  images; the look in `docs/design.md`, Email signatures) and is unit-tested.
- **Group suggestions and exam links** (`src/features/group-suggestions/`, Web › Suggestions and Course exams): through
  `groupSuggestionsApi(context)`, which calls the backend's `groups.suggestions.*` and `groups.exams.*` through the typed
  client and serves `group-suggestions.fake.server.ts` in agent mode (`AGENT_BACKEND_TOKEN` calls the backend instead, so
  decisions change its data). The backend's matchers and AI propose, a person
  decides: `SUGGESTION_PERMISSIONS` open the queue (`groupSuggestionsReviewMiddleware`), the backend lists only the kinds
  the account may accept and checks each row. One call decides up to `DECISION_MAX` ids and answers row by row:
  `decideInChunks` sends a longer selection one call at a time, stops at a lost answer and never sends an id twice, and the
  dialogs name every row that failed with its reason. An exam's row says which courses list it (`ExamProgrammes`, from the
  backend's `exam.courses`), since many exams share a name; the search finds them by course too. Labelling a group that has a pending suggestion goes through `accept`
  (`useLabelGroupsCall`), since `tagGroup` leaves the suggestion in the queue; `linkExam` and `unlinkExam` settle theirs.
  Course exams shows `exams.byCourse` by track (one with `sameAs` shows the other's exams; an exam can have several
  placements in a section), and a group for another course's edition doesn't count as this course's. A group's own exams are
  edited in "Edit labels". `GroupPicker` (`src/features/groups/`) is the one picker of groups in dialogs.
- **Groups and short links** (`src/features/groups/`): Telegram and WhatsApp groups, their labels (reading and tagging)
  and link reports go through `groupsApi(context)`, which calls the typed client and serves `groups.fake.server.ts` in
  agent mode (`AGENT_SHORT_LINKS`: `on`, `off` or `stuck`). A group's `joinUrl` is the link to share and its `link` the
  private invite: copy and show `joinUrl` first, and never build or hardcode the shortener's address. `joinUrl` is null
  until the shortener has the current invite: `isLinkPending` marks those groups "Link pending", and `ShortLinksNotice`
  reloads the page once they arrive and warns when two checks in a row find that none has for an hour.
  `getShortLinksStatus` answers null instead of failing: the pages then show no codes and mark nothing pending, but
  still share a `joinUrl` they have. With short links off there is none, and the pages show only the invite link. Loaded
  groups carry the codes that work now, so `useJoinCodeSearch` asks the backend (`getByJoinCode`) for any other.
  `ShortLinkDialog` follows a saved WhatsApp invite link with the short link to copy.
- **Audit log** (`src/features/audit-log/`, `audit:read`): the backend's `audit.list`, every change made through it.
  `audit-labels.ts` names each recorded action and target type; a new backend mutation without a name reads from its
  path, so add its label there.
- **Switches** (`src/features/switches/`, `/dashboard/switches`): the backend's switches (`switches.*`, declared in its
  code), through `switchesApi(context)`, which calls the typed client and serves `switches.fake.server.ts` in agent
  mode. `audit:read` opens the page; `switches:manage`, which no role grants (only the Master Admin, so agent mode
  leaves it out unless `AGENT_PERMISSIONS` lists it), changes a switch (`switchesManageMiddleware` asks for both). Every
  change goes through `SwitchDialog` with a reason; turning on one that deletes data also needs the backend's count
  (`previewSwitch`) and the switch's name typed. A `CONFLICT` reloads the list and is never retried. The MCP only reads
  them (`switches.list`): never give it `setSwitch` or `previewSwitch` (test). No card on Overview: the backend has no
  procedure that counts them.
- **Blog** (`src/features/blog/`, Web › Blog): the website's posts, written in Italian and English, through
  `blogApi(context)`, which calls the backend's `web.posts.*` through the typed client (inputs in `blog.validation.ts`)
  and serves `blog.fake.server.ts` in agent mode (`AGENT_PERMISSIONS` picks the viewer). `POSTS_PERMISSIONS` open it:
  `web:posts:write` one's own posts, `web:posts:publish` everyone's without editing their text, `web:posts:manage`
  everyone's; `web:content:write` gives nothing here. Pages act on the post's `can`. `autosave.ts` saves the draft one
  save at a time, naming its revision; on `STALE_REVISION` it stops and never overwrites. Any action on the saved post
  that names its revision (address, publication) goes through its `withSaved`, never beside it. A refusal travels as an
  answer (`PostAnswer`), since only an error's message reaches the browser. Reviews, publication, preview links and
  deletion are in `publication.functions.ts` and `post-actions.tsx`: a decision opens on the post read again and sends
  the revision that was shown. Share `shortUrlIt`/`shortUrlEn`, or the full address while null (`post-links.ts`); as for
  `joinUrl`, never build the shortener's address. `AGENT_SHORT_LINKS` covers them too. Dates are Rome's (`portal-dates.ts`). `MarkdownEditor` takes more `extensions`
  and `actions`, `MarkdownPreview` an `image`. `live-preview.ts` formats the text while it is written with decorations
  alone: never let one change the text, or the line of a running composition (accents, phone keyboards). What a body can
  contain is the backend's `docs/blog.md`, which `markdown-rules.ts` follows for the preview. Images go through
  `post-images.ts`, one upload at a time; an upload under way lives in the editor's state (`image-field.ts`), never in
  the text, so the draft can't save a piece of one. UI copy is Italian. Writers' guide: `docs/blog/README.md`.
- **MCP** (`src/mcp/`, `docs/mcp.md`): `POST /api/mcp` serves the dashboard's server functions to AI agents as the
  caller (bearer access token plus the MCP client's ID token), each operation in `src/mcp/operations/<area>.ts` behind
  its own middleware. `src/mcp/client/` is the downloadable stdio bridge (`pnpm mcp:build`): Node only, nothing from
  the admin's server code; Account › Sign-in & security links it.
- **Backend types**: every procedure goes through the typed client (`context.backend`, or `createBackendClient` in a
  feature's `*.api.server.ts`), with types from `AppRouter` (`ApiInput`/`ApiOutput` in `src/lib/api/types.ts`); never
  copy the backend's shapes. Zod schemas validate the dashboard's own inputs, `satisfies z.ZodType<ApiInput[…]>`, and a
  list the UI iterates uses `everyMember` (`src/lib/api/every-member.ts`), so a backend change fails the build.
- **Overview** (`src/features/dashboard/`): key figures, what waits for the user, and a card per area. `getOverviewArea`
  aggregates one area on the server (`overview-areas.server.ts` calls the backend's count procedures, never its lists;
  `overview-areas.ts` turns them into a card) and returns only totals. What waits comes from `loadPendingCounts`, which
  the shell's badges and To do share.
- **Search** (`src/features/search/`, `⌘K`): an overlay searching the records the user may read. Opening it loads
  each kind (`SEARCH_KINDS` in `search-kinds.ts`) once through `getSearchSource`, as a compact list kept only in memory,
  and the browser searches those lists as the user types (`search-engine.ts`, no request per keystroke). A kind is
  allowed exactly when `nav.ts` shows its `section`, checked in the server function before it reads. A new kind of
  record needs an entry in `KINDS`, a builder in `search-docs.ts` (only what a row shows or is found by; personal
  text goes in `contact` or in a fact without `open`) and a source in `search-sources.server.ts`. Whatever
  reloads the `/dashboard` route marks the lists stale, so a change shows at the next opening.
- **Favorites** (`src/features/favorites/`): the pages each account stars, listed by a one-level sidebar in place of
  rail and panel. The backend keeps them per account (`me.favorites`, `favoritesSelfMiddleware`: any dashboard user, own
  list only) as `service/section` keys from `nav.ts`, so never rename a service's or a section's `id`. The `/dashboard`
  loader reads them (a failure hides the stars and shows Retry), `favorites-store.ts` saves each change in the
  background, one at a time, and which sidebar shows is a cookie of the browser. A new section needs nothing else.
- **Telegram users**: `loadTelegramUsers` (`src/features/telegram/users-cache.server.ts`) keeps the whole list in the
  server's memory for five minutes, shared by Telegram › Users, the search and the MCP, since the backend decrypts every
  user for each `tg.users.getAll`: never call that procedure directly. A kept list doesn't reach the backend's check, so
  the function checks `tg:users:read` itself.
- **Privacy mode** (`src/components/primitives/sensitive.tsx`, `src/lib/privacy.ts`): personal data is
  replaced and blurred, counts stay readable. Every new name, contact or identifier goes through `Sensitive` or its
  helpers; what counts as sensitive is in `docs/design.md`. It changes no permission.
- **Shared UI**: `src/components/shell`, `src/components/primitives`, `src/components/ui`.

- **Associazioni** (`src/features/association-portal/`): register, representatives and review; see `docs/associations/README.md`. The shell admits every signed-in account with a fresh `me.access`, so any function using `dashboardUserMiddleware` must add its own permission check; `associationSelfMiddleware` grants none. Approver commands (`operatorActions` in `portal.contract.ts`) go through `reviewPortalAssociation` (`associationReviewMiddleware`: `admin:access` + `associations:review`, given to the Direttivo); `changePortalAssociation` accepts only `applicantActions`; `reviewPortalAssociation` also accepts `sharedReviewActions` (`handoverCancel`: the Direttivo closing a stuck handover, with a reason). The Direttivo's direct changes (`publish`, `role`, `add`, `merge`, `delete`, `restore`) are operator actions, offered from the association page's Gestione menu; deletion is logical (`deletedAt`, the index's Eliminate view). A representative acts on an association by their approved representation alone, which the backend checks on every call: PoliNetwork Auth holds no representative role, so access starts as soon as the representation is approved. Calendar events (`portal-calendar.tsx`, `event.functions.ts`, the backend's `associationEvents`) follow the backend's `can*` flags; approvers' decisions and internal notes go through `reviewPortalEvent`, and the queue (`/dashboard/associations/events`) through `getPortalEventQueue`, both behind `associationReviewMiddleware`, as is `createPoliNetworkEvent`: the Direttivo's own events (`managedBy: "polinetwork"`, organized by PoliNetwork or by an association; `submit` asks the associations involved and the last confirmation publishes it, `publish` puts it online at once, emailing no one, once every association has answered, without crediting those that declined). No association is named on the website without its answer: publishing before then is the Master Admin's bypass (`associations:override`, which no role grants; the backend exposes it only through `canPublish`, and agent mode leaves it out unless `AGENT_PERMISSIONS` lists it). "Da fare" (`getPortalHome`, the backend's `associationPortal.home`) is the one source for the index's panel and counters, each association's Home and Eventi "Da seguire", and My area's «Le tue associazioni»: `portal-home.ts` gives every `kind` a sentence and a destination (a test checks each), an unknown kind a generic one. Promotion requests (`promotion.functions.ts`, `representativePromotionActions`; the backend's `associationPromotions`) are the representatives'; reviewers' decisions, internal notes, the queue (`/dashboard/associations/promotions`) and the 15-day group check go through `promotion-review.functions.ts` behind `associationPromotionReviewMiddleware` (`admin:access` + `associations:promotions:review`, which `associations:review` alone does not give). A representative may choose a target's Telegram and WhatsApp groups (`portal-promotion-groups.tsx`): the search never returns a hidden group, the first free date never says which association holds one, and `unlinkedGroups` reaches only reviewers. Left to the bot (`delivery: "bot"`, while the switch `association-promotions-bot` is on: follow the backend's `canUseBot`), a promotion has a state per Telegram group (`portal-promotion-delivery.tsx`): `deliveries` and `deliveryIssues` reach only reviewers, representatives get `posts`, and an `unknown` group is settled (`settleDelivery`) before anything can be tried again, or the message could go out twice. Promotion credits (`credit.functions.ts`, the backend's `associationCredits`, amounts in hundredths) show only while the backend's rules are `enabled`, which reports the switch `association-credits` (changed in Switches, never from Crediti; agent mode's samples follow the sample switch): `promotionCost` in `portal-credits.ts` is the one cost function, for the request form's estimate and the agent-mode fake (`portal.fake-credits.server.ts`; `AGENT_CREDITS=off` starts them off); rules, semesters, adjustments and sanctions are Associazioni › Crediti, behind `associationCreditsManageMiddleware` (`admin:access` + `associations:credits:manage`). UI copy is Italian.
- **Progetti** (`src/features/project-portal/`): the community projects' portal, through `projectPortalApi(context)`, which calls the backend's `web.projectPortal.*` through the typed client (types in `project-portal.types.ts`, inputs in `project-portal.validation.ts`) and serves `project-portal.fake.server.ts` in agent mode (`AGENT_PROJECT_ROLE`). Every signed-in account opens Portale progetti (`projectSelfMiddleware`, which grants nothing: the backend checks ownership on every call), asks to manage a project (a claim, verified through a Recapito or by being contacted), proposes a new one (`/dashboard/projects/new`, its request id in the URL from the moment the form opens) and follows its requests; owners propose changes (`/dashboard/projects/$projectId/edit`, one open proposal per project, shared by its owners). Both use `project-editor.tsx` (no category: the IT Lead keeps it), the logo a PNG/JPEG upload (`uploadProjectLogo`, guarded in `src/start.ts`). Only the IT Lead decides, from Richieste: approve (a creation's slug may change), reject with a reason (a change returns to draft), mark a creation as a duplicate (it becomes a claim); `project-comparison.tsx` shows a change against its base and warns when the project changed after it was sent. Richieste, the owners of every project and the projects' Recapiti use `projectReviewMiddleware` (`admin:access` + `projects:review`); `web:content:write` decides nothing here. The Home (`web.projectPortal.home`, `getProjectHome`) is the account's own: «I tuoi progetti» (`MyProjectsCard`) in My area, or on Account for an account without `people:self`, shown only when it has projects, items or the IT Lead's counters (each linking to Richieste filtered); «Da fare» at the top of `/dashboard/projects`; and each project's Home tab (tabs Home, Scheda, Owner, Richieste via `?tab=`, for owners and the IT Lead). `project-home.ts` gives every item `kind` a sentence and a destination, and an unknown kind (from a newer backend) a generic one: add new kinds there. A failed load shows an `InlineAlert`, never «tutto in ordine». Owners, and the IT Lead from any project's Owner card, invite owners by email and revoke pending invites (`project-invites.tsx`); open invites take an owner's place. The email links to `/projects/invite`, outside the dashboard shell like `/people/invite`: `src/start.ts` exchanges `?token=` for a sealed one-hour cookie (`project-invitation.server.ts`, its own sealing purpose) before sign-in, and the page shows the signed-in account before accepting (`project-invitation.functions.ts`, `projectSelfMiddleware`, excluded from MCP because the token lives in the browser's cookie). The invited address becomes an owner at once; another account answers a verification and opens a claim, which Richieste shows with the invite (`ProjectReviewDetail`'s `invite`). Web › Projects (`src/features/projects/`) stays the website's content editor. UI copy is Italian; user-facing guide: `docs/projects/README.md`.

## Conventions

`pnpm test` enforces the items marked (test); its failure messages name what to add.

- **Mutations** are called from event handlers through `useServerFn(fn)`; each new POST server function is listed with
  its consumer file in `tests/server-security.test.mjs` (test). Afterwards `await router.invalidate({ sync: true })`, so
  every loader (including the shell's pending counts) has reloaded before the dialog closes or the toast shows. A
  failed reload after a successful mutation is not a failed mutation: do not offer to repeat it. Optimistic updates
  revert on failure and toast the error.
- **Write scope**: each file calling `useCan` is listed with its permission in the same test (test). The middleware
  checks cover only the `*.functions.ts` files listed in that test: add a new one there.
- **Errors**: every `catch` block and `.catch(handler)` logs `console.error(error)` (test). A backend read whose input is
  a secret, such as an invitation's token, logs `withoutResponse(error)` instead: a tRPC query carries its input in the
  address, which the plain error keeps (`tests/invitation-logs.test.mjs` lists these handlers: add new ones). Route errors and not-found
  states come from the router defaults (`RouteError`, `RouteNotFound`), so routes declare no `errorComponent`, and
  `notFoundComponent` only for a specific state (Telegram user detail).
- **MCP operations**: every new server function in a `*.functions.ts` file gets an operation in
  `src/mcp/operations/<area>.ts` naming its middleware, or an `MCP_EXCLUDED` entry with the reason (test).
- **New dashboard page**: add its section to `src/components/shell/nav.ts` (`PageMatch` and `matchPath`): rail, panel,
  menu, the search's Pages and Overview follow. The `/dashboard` route derives `document.title` from it, so pages set no
  title. A new area also gets its card (`OVERVIEW_AREAS`), and a count of what waits there goes in `pendingItems`.

## Previewing

Set `PORT` to a free port of 10000 or more and run `pnpm dev` with `AGENT_MODE=true`. In this mode the dashboard
skips the Auth redirect. With `AGENT_BACKEND_TOKEN`, the session uses backend identity and permissions and
Regolamenti can use the backend. People and Soci still use fixtures. Use [the signed-in flow](CONTRIBUTING.md#signed-in-through-auth)
to verify changes to Auth, redirects, sessions, or People and Soci persistence. The
[preview smoke checks](CONTRIBUTING.md#set-up-the-dashboard) cover all three modes.

> [!IMPORTANT]
> Never run a destructive action on more than one row unless the prompt explicitly asks for it; otherwise ask the user
> first.

## Before handing back

Run `pnpm check`, `pnpm typecheck`, `pnpm test` and `pnpm build`.

Commit with [Conventional Commits](https://www.conventionalcommits.org): `<type>[scope][!]: <description>`, using an
accurate type (`feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`), a body when the change needs context,
and `!` or a `BREAKING CHANGE:` footer for breaking changes.

## Pull requests

- Never make a PR unless the developer explicitly asks you to do so.
- Conventional commit titles, plain language: `fix(web): new threads no longer spike CPU`.
- Body: the problem in a sentence or two, then how you fixed it. In Verification, list your proof (including ephemeral repro output or captures); End with the model and harness that did the work.
- UI changes need before/after images; motion or timing needs a short video. Upload PR evidence to GitHub—never commit PR-only screenshots or assets.
- One request is one PR. Split only when asked.
- When babysitting: in T3code, call `watch_pull_request` and end your turn. Do not poll or sleep. Verify each bot finding against the source, fix real ones, dismiss false positives with a written reason. Stay quiet when nothing is new; stop when bots are green on the latest commit.

## Docs

- [docs/people/README.md](docs/people/README.md): People and Soci handoff, with the plan and decisions next to it
- [docs/esign/TRACKER.md](docs/esign/TRACKER.md): e-signing status, with contracts and research next to it
- [docs/idp-phase4c-handoff.md](docs/idp-phase4c-handoff.md): Phase 4c handoff of the move to the PoliNetwork IdP
