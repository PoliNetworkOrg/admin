# People area: decisions

Settled decisions on top of [`brief.md`](brief.md). When the brief, the prototype and this file disagree, this file
wins; when this file and [`docs/design.md`](../design.md) disagree on visuals, `docs/design.md` wins.

> [!IMPORTANT]
> **Cleanup (#138).** Soci (the member register), fees and receipts, and the census are now **unconnected UI
> mockups**: their pages render static sample data from `src/features/people/mockup-data.ts`, make no backend call,
> disable every action and show a banner. Soci, fees and receipts will be rebuilt from scratch on Microsoft 365 members
> in Phase 2 (#144), the census in Phase 3 (#145). Record matching (the Linking review queue, merging, My area's "Is
> this you?", Ask to be added) and Telegram group tracking (group columns, join requests) are removed. The permissions
> `people:members:read`, `people:members:write`, `people:fees:write` and `people:receipts:sign` are gone; the mockups
> open with `people:read`. Sections below that describe these features describe the mockup or the removed design.

> [!IMPORTANT]
> **Phase 2 (#144), 9 November 2026.** Soci, fees and the My area Socio card follow [`soci.md`](soci.md), which wins
> over the Member register, Receipts, fee and permission notes below. In short: a register of soci keyed on the
> Microsoft 365 account and the member number, with the Libro Soci's bookkeeping data; automatic lapse out of the Soci
> group and a Deletion pending list; no association receipts; `soci:read`, `soci:write` and `soci:delete` for the
> Direttivo; `people:self` for the Socio role. People's panel groups its sections into Volunteers (Overview, Admins,
> Teams, Census, Linking) and Soci (Register, Fees, Deletion pending).

## Decisions made with the owner

1. **Dashboard only.** `@polinetwork/backend` 1.4.0 has no People procedures (only `auth`, `azure`, `groups`, `me`,
   `test`). This repo implements the whole UI against the typed contract in [`contract.md`](contract.md). Agent mode
   serves in-memory sample data; outside agent mode the server functions call `people.*` on the backend, and the area
   stays hidden until the IdP grants the new permissions. The backend work is a separate project that implements the
   same contract.
2. **Restricted access.** People without `admin:access` can enter the dashboard when they hold `people:self`. They see
   only My area, plus Capo Admin or their team when their record gives them that role. Every other service stays
   behind `admin:access`.

## Prototype is a reference, not a pixel spec

The prototype (`prototype/`, and the canvas at <https://claude.ai/artifact/7rwGssnepqJ2nWuLvGLrjT>, private to the
owner) fixes **structure, content, copy and behaviour**: which pages exist, what each shows, column sets, actions,
dialogs, states and role rules. It was hand-built without the real components and **has visual errors**: wrong or
uneven spacing, paddings off the 4px rhythm, hand-tuned column widths, approximate chip overflow, ad-hoc CSS for things
the repo already has primitives for. Never port `prototype.css` or its markup. Build every screen from
`@/components/shell` and `@/components/primitives` (DataTable, PageBar, PageContent, RecordHeader, SectionCard,
KeyValueList, StatusBadge, Chip, ChipOverflow, SegmentedControl, FormDialog, ConfirmDialog, InlineAlert, EmptyState,
skeletons…) so spacing, radii and motion come out right by construction. Where the prototype and a primitive disagree,
the primitive is right.

Known prototype defects to not reproduce:

- Card headers use 12px/16px uneven padding; use `SectionCard`.
- Filter buttons render "Role:" and the value as separate flex items; use the repo's filter control pattern.
- Chip overflow is estimated from character counts; use `ChipOverflow`.
- Quick filters on Admins are ad-hoc pills; use the repo's toggle/segmented pattern or filter menu (decide in code,
  note it in `docs/design.md` §8).
- Campaign rows reuse a person avatar showing "26"; a campaign row has no avatar.
- Skeletons are hand-drawn; use the template skeletons (`TableSkeleton`, `RecordSkeleton`, `CardsSkeleton`,
  `SettingsListSkeleton`).
- Toolbar, table footer and dialog paddings are hand-set; take them from the primitives.
- Some actions only toast ("Appoint as Capo Admin", "Start campaign", "Open in Telegram/WhatsApp"); in code they get real
  dialogs or links (Telegram `https://t.me/{username}`, or `tg://user?id={id}` without a username; WhatsApp
  `https://wa.me/{digits}`).
- The "/" search shortcut is drawn but not wired; in code it is the shell's existing `/` behaviour.

## Navigation

- **People** is a rail service (`UsersRound`), placed first after Search. Sections: Overview, Member register,
  Receipts, Admins, Teams, Census, Linking. Deep pages: person (`/dashboard/people/$personId`), team (`/dashboard/people/teams/$teamId`),
  campaign (`/dashboard/people/census/$campaignId`).
- **Capo Admin** is a Telegram section (`/dashboard/telegram/capo`, icon `Crown`), visible only to Capo Admins. A Capo
  Admin without other rights sees Telegram with that one section, so no panel (one-section rule).
- **My area** lives under the avatar: Account becomes a two-section service, My area (`/dashboard/account/me`, default)
  and Sign-in & security (today's `/dashboard/account`, unchanged content).
- A **Team Lead** without people rights gets People with only Teams, which opens their team directly.
- People with only `people:self`: the logo links to My area instead of Overview.
- Linking and Receipts showed a pending count in the panel; both went with the review queue and receipt signing (#138).

## Data and display

- Account status always shows a badge, Not linked included (Not linked neutral, Invite sent brand, Linked success,
  Needs review warning). Expired invites show a danger "Expired {date}" badge in Linking and on the record.
- Member numbers are 4-digit DM Mono (`0412`); person IDs are `P-0142` in DM Mono.
- Member status tones: Active success, Suspended danger, Expired warning, Former neutral. Fee: Paid success, Receipt
  uploaded brand, Due warning, Unpaid danger.
- Census answers: Continues success, Leaving warning, No answer neutral. Source text: "Imported from Forms" /
  "Dashboard".
- **Telegram comes only from the linked account** (#195, owner's decision; PoliNetworkOrg/backend#172). People shows
  the Telegram account the person linked in PoliNetwork Auth, verified by Telegram's sign-in and kept current by the
  bot; the typed username was only ever for reference and is gone, unmigrated, and no form or MCP operation asks for
  it. Everywhere a Telegram value appears (the person page's contacts and Accounts tab, My area's record, contacts and roster, Overview
  and Admins columns and their Open in Telegram row actions, Teams' roster, Telegram › Capo Admin) it is `@username`,
  or "ID {id}" when the account has no username, and a muted "Not linked" when there is none, never an empty cell (in My area's People to contact, which has no
  column header, "Telegram not linked"). On
  one's own My area, "Not linked" is a Link Telegram link through PoliNetwork Auth's `/link`, as in the checklist below.
- **One person, one account** (#193, owner's decision 18 in #146; PoliNetworkOrg/backend#173). The dashboard models the
  association's people as one person with one PoliNetwork Auth account, which holds their volunteer roles (People),
  their socio record if any (Soci) and their verified Telegram. People and Soci share no key and the dashboard stores
  none: the backend joins them at read time, record → linked account → its PoliNetwork APS (Microsoft 365) account →
  Libro Soci entry, never by name. Overview and Admins add a Socio column (member number) for `soci:read`. A record
  whose account has no PoliNetwork APS linked says the person might still be a socio, and that linking their association
  account would show it: "no socio" from the join is never proof. Each piece needs its permission; the backend leaves
  out what the viewer may not read, so its absence says nothing.
- **One page per person** (owner's decision, 25 December 2026). Someone with more than one role is in more than one
  list, and every list opens the same page: `/dashboard/people/$personId`, `/dashboard/people/soci/$number` and
  `/dashboard/azure/members/$memberId` render `PersonPage` (`src/features/person/`), which puts the People record, the
  Libro Soci entry and the Microsoft 365 account side by side, one tab each, with both histories in one. The address
  says where the page was opened from: it picks the first tab (`?tab=` keeps the one in view) and where Back leads.
  There is no address "of the person", because nothing identifies one across the three: the joins above do, at read
  time. A Microsoft 365 account finds its People record only through its register entry, since the backend tells
  which Microsoft 365 account is behind a record's sign-in only there. For one that isn't a socio's, `people:link` gets
  the record with the same address as a suggestion to open and check: an address can pass from one person to another,
  so it is never shown as theirs. A record that can't be read fails in its own tab, never the page.
- **My area's setup checklist** (#194, owner's decision: the choices live in the backend, per account). "Set up your
  account" opens My area, above everything else, for a linked record ("Account linked", done), a socio without a
  record and an account with neither. Telegram is done when `me.access` has a Telegram ID; PoliNetwork APS ("If you're
  a socio…") when `me.get`'s `identity.microsoft365Linked`, or hidden for good by "Not a socio"; the passkey item has no
  status (the dashboard can't see passkeys) and ends when dismissed. Link buttons go to PoliNetwork Auth's
  `/link?method=…&client_id=…&return_to=…` (PoliNetworkOrg/auth#99) in the same tab; Add a passkey opens Auth's
  account page in a new one. Coming back with `linked=<method>` drops the session's cached access, reloads the page
  and toasts "{Method} linked."; `link_error=<code>` toasts Auth's matching message, naming the method from the `link=<method>` the dashboard put in
  `return_to` (nothing for `cancelled`). Once
  everything that applies is done, the card is a single "Account set up" line, gone three days after the backend's
  `checklist.doneSince`. The choices are `me.updateChecklist` (`people:self`), kept per account, so they follow the
  person across devices and survive an account merge. Sign-in & security's Link Telegram uses the same `/link`, coming
  back there.
- People with no active role stay in Overview as muted rows; the Role filter has "No roles". Their page
  says "No current roles", with the past ones one click away: the record stays for history and future census campaigns.

## Per page

- **Overview**: personal email is the secondary line. Admin is a state badge (Active / Former); Capo Admin a scope chip.
  Last census reads "year · answer" and falls back to the last answered year. Row actions: Send invite (only while not
  linked; linked rows keep an empty slot so icons align) and Link account (while not linked). The row itself opens the record, so no menu repeats it. Columns hide
  by priority: Capo Admin, then Last census, then Teams.
- **Person page**: the identity card over one tab per record (`docs/design.md` §3). Discrepancies are warning
  `InlineAlert`s above the tab's cards. Account actions, in the Accounts tab, follow the state: Not linked → Send invite
  - Link account; Invite sent → Resend invite + Link account; Linked → Unlink. "Add role" is the Roles card's action.
    Capo Admins and Team Leads do not open full records.
- **Member register**: status is the scope control (All / Active / Suspended / Expired / Former), fee a filter. Number
  is the first, sortable column; on mobile the name leads the card. Change member number is a confirmation with the
  field and the consequence (the Microsoft 365 account's member ID changes too). Export confirms first. HR sees no
  Actions column and no header actions.
- **Admins**: course is the name's secondary line. Groups, Capo Admin of reference, Member and Census always show;
  Year, Campus, Active since, then Requested, Representative, Other associations and Available as Capo Admin appear as
  the table widens. Active / Former is the scope control. Row icon: Open in Telegram; the role actions follow it.
- **Teams**: index = one `NavCard` per team (lead, member count, missing census answers) then all team members in one
  table with a Team column. Team page columns follow the team's fields (IT: GitHub, Areas; Design & Social: Tools,
  Portfolio; HR and Events: Focus). Team Leads see phone and Telegram for their team. Lead
  option in Add to team only for `people:appoint`. End membership needs a reason and keeps history.
- **Census**: campaign list is a table with a stacked progress meter and counts. Campaign page: Import responses
  (primary), Send reminders (outline, an icon on phones) and Close campaign (icon). Segments: Expected (all), Answered, Continuing, Leaving, No
  answer. Reminders skip people reminded in the last 3 days, and the confirmation says how many. No "New campaign"
  while one is open.
- **Import wizard**: lg dialog (bottom sheet on mobile), five steps Upload → Review → Duplicates → Telegram → Confirm;
  steps without work are skipped. Review: counts then tabs (New people, Updates, Possible duplicates, Invalid rows,
  Discrepancies, plus Already imported on a re-import). Invalid rows are skipped with a reason. Duplicates one pair at a
  time, side by side, differences highlighted. Confirm states that nothing is deleted and that "No" answers end the role
  with its reason. The file is parsed by the backend; the dashboard uploads it and renders the preview it returns.
- **Linking**: segmented scope Needs review (queue, Dismiss ghost / Resolve outline) and Pending invites (table, Resend /
  Revoke). Link account dialog: search, suggested matches with reason badge, required reason, inline conflict error that
  keeps the dialog open.
- **Capo Admin**: context line names the scope ("Ingegneria Informatica · 3 groups"). Cards My groups (warning badge on
  groups without admins) and Requests to join (Decline ghost / Approve outline) above the Admins of my groups table
  (phone, Telegram, Open in Telegram / Open in WhatsApp; no personal email).
- **My area**: open census first while unanswered, pre-filled from last year (year advanced by one). My roles, People to
  contact (Capo Admin, Team Lead, HR), My profile with Request a correction (no direct edits: HR owns records), My
  consents with Revoke on photo/video. Team roster: name, role, Telegram, PoliNetwork email only. First sign-in: "Is
  this you?" card with the matched record and the match reason. No record: empty state with Ask to be added, then a
  "Waiting for HR" state.

- **Fees and receipts**: see [`fees.md`](fees.md). The register's Fee column keeps its badge and gains the fee's own
  row action; Send reminders becomes the register's outline action and Export register a boxed icon next to Add
  member. People › Receipts is the signing queue. The record gets a Fees and receipts card, My area a Membership fee
  card. Receipts are never deleted, only voided.

## Roles to permissions

| Viewer      | Permissions (IdP)                                                              | Sees                                              |
| ----------- | ------------------------------------------------------------------------------ | ------------------------------------------------- |
| Direttivo   | `admin:access`, `people:read`, `people:write`, `people:appoint`, `people:self` | Everything                                        |
| HR          | `admin:access`, `people:read`, `people:write`, `people:self`                   | All People sections                               |
| Capo Admin  | `people:self` (+ Capo Admin scope on their record)                             | Telegram › Capo Admin, My area                    |
| Team Lead   | `people:self` (+ Lead role on their record)                                    | People › Teams (their team, full fields), My area |
| Team member | `people:self`                                                                  | My area with their team roster                    |
| Admin only  | `people:self`                                                                  | My area                                           |

The fee permissions (`people:fees:write`, `people:receipts:sign`) and the eSign receipt bridge were removed in #138;
the Member register, Receipts and Census mockups open with `people:read`.

Contacts (phone, personal email) need `people:read`, or Capo Admin scope / Team Lead role over that person. HR notes
need `people:read`. The backend enforces all of this again; the dashboard only hides.
