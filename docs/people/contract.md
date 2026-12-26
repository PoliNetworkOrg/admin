# People area: backend contract

The dashboard calls these procedures under `people.*` on the tRPC backend, served by the backend's
`src/people/router.ts` (Phase 1: PoliNetworkOrg/backend#105 and #106). Their types come from `@polinetwork/backend`'s
`AppRouter`: `people.api.server.ts` calls them through the typed client, `src/features/people/types.ts` names the
shapes the pages use and writes out the unions they iterate (checked against the backend's at compile time), and
`people.validation.ts` holds the inputs the dashboard's server functions validate before calling them. This page
describes the model; the package is the source of truth for every shape. In agent mode the dashboard serves the same
types from `people.fake.server.ts` over `people.fixtures.server.ts`.

Every procedure checks permissions server-side, and every role change is checked again by PoliNetwork Auth. Dates are
ISO `YYYY-MM-DD` strings; timestamps ISO 8601. Actors (`assignedBy`, `sentBy`, `linkedBy`, activity `actor`) are
account IDs, or `auth` / `system`; the dashboard shows the name of the record linked to the account when it has it.

The census, record matching and Telegram group tracking are not part of People (#138); the census page is an
unconnected mockup with its own sample data (`mockup-data.ts`). Soci has its own `soci.*` procedures
([`soci.md`](soci.md)); People reads a record's socio from it at read time (Identity and socio, below).

## Model

- **Person:** a record with a name, an optional contact email (only for invites, never to match accounts), phone, the
  Telegram account linked to its login account, HR notes and history, and a profile:
  - `course` (a `Course` from `courses.list`, or `null`) and `campus` (`leonardo`, `bovisa`, `lecco`, `cremona`,
    `mantova`, `piacenza`, or `external` for someone who isn't a Politecnico student), on every row;
  - `otherAssociations` (names), `representativeRoles` (`ccs`, `school`, `senate`, `board`, `other`) and
    `representativeOther` (the Other seat's name), on the record only and empty without `people:read`. A CCS seat is
    on the council of the person's own course and a school seat in its school, so neither is stored.
- **Course:** Polimi's own `code` (`k_corso_la`), `name`, `level` (`bachelor`, `master`, `single-cycle`), `school`
  (`auic`, `icat`, `3i`, `design`), `regulation` (`96/23` for the current courses, `270` for the older ones Polimi keeps
  until their students finish: the same degree can appear under both, with different codes), `campuses`, `languages`,
  and `active` (`false` once a yearly update no longer lists it; kept, since records may point to it).
- **Telegram:** `telegram: { id, username } | null` on records, rows, `capo.get`'s admins and `me.get`'s contacts and
  roster (PoliNetworkOrg/backend#172). It is the account the person linked to their PoliNetwork Auth account through
  Telegram's own sign-in: `id` from Auth, `username` (without `@`) from the bot's `tg_users`, which it keeps current,
  falling back to the one Auth saw at linking, `null` when the user has none. `null` for a record not linked to an
  account and for an account without Telegram. Nobody types it: the username HR used to type is gone (#195). The
  dashboard opens `https://t.me/<username>`, or `tg://user?id=<id>` labelled with the ID when there is no username, and
  shows a muted "Not linked" otherwise. `persons.list` and `admins.list` take an optional
  `{ telegram: "linked" | "not_linked" }` filter (records not linked to an account count as `not_linked`); the
  dashboard loads the whole list and filters it the same way itself (Overview's and Admins' Telegram filter). Auth's Telegram reaches the backend only for accounts holding a bound role or a permission, so an
  account whose roles Auth hasn't applied yet may show `null` though Telegram is linked.
- **Account:** `none`, `invite` (an open invite: address, sent on, expiry, sender) or `linked` (account ID, `method`
  `invite` / `manual` / `auth`, when and by whom). `auth` is a record People created for someone given a bound role by
  hand in PoliNetwork Auth.
- **Identity and socio** (PoliNetworkOrg/backend#173), joined at read time and never stored:
  - `persons.get` adds `identity`, the linked PoliNetwork Auth account (`null` while not linked): `name` and `email`
    from Auth (`null` when Auth doesn't list the account or can't be reached), `nameVerified` (true for a PoliNetwork
    APS name, false for a self-declared one, absent when Auth doesn't say), `telegram` (as the record's) and
    `microsoft365Linked` (PoliNetwork APS is linked to the account).
  - For `soci:read` only, `persons.get` adds `socio`: the Libro Soci entry of that PoliNetwork APS account (`number`,
    `status` `active` / `ended`, `endReason`, `admittedOn`, `endedOn`, `currentFee` `{ year, label, status }` or
    `null`), or `null` when there is none. Without `soci:read` the key is absent, and also while the register can't be
    read. `persons.list` and `admins.list` rows add `socioNumber` the same way.
  - `soci.members.get` adds `person` for `people:read` only: `{ id, name, roles }` of the record linked to the socio's
    account (current roles, Auth's answer or not), or `null`.
  - `me.get` adds `identity: { telegramLinked, microsoft365Linked, socio }` in both states (`socio` `null` while the
    register can't be read), for My area's setup checklist (#194).

  The join goes record → linked account → its Microsoft 365 object ID in Auth's access snapshot → `soci_members`, so it
  finds a socio only when the linked account is the one with PoliNetwork APS linked: a socio who accepted the invite
  with Google shows `microsoft365Linked: false` and no socio until they link PoliNetwork APS to that account. The
  snapshot lists only accounts that hold a backend permission, so an account whose roles Auth hasn't applied yet shows
  as not linked too.

- **Assignment:** `admin`, `capo` (with its `capoScope`) or `team` (with `team`, `teamRole` `member` / `lead` and the
  team's fields). An admin assignment has a `capoOfReference`. Each has `since`, `endedOn` / `endReason` once ended,
  `assignedBy`, and where it stands with Auth:

  | `status`  | Meaning                                                                   | Dashboard label           |
  | --------- | ------------------------------------------------------------------------- | ------------------------- |
  | `pending` | The record isn't linked, so Auth knows nothing of it                      | Pending until linked      |
  | `sent`    | Sent to Auth, not confirmed yet (`change` says whether it starts or ends) | Waiting for Auth / Ending |
  | `applied` | Auth holds it (or, for an end, no longer does)                            | Applied                   |
  | `refused` | Auth refused; `refusal` is its reason, shown word for word                | Refused by Auth           |

  A refused start ends the assignment (it never took effect); a refused end leaves it current. While any change of a
  linked record is `sent`, the backend refuses another role change for it.

- **Teams:** `it`, `hr`, `design` (Design & Marketing), `events`. `teams.list` reports per team whether Auth
  binds a member and a Lead role (`assignable`); a role that isn't bound can't be assigned, and the dashboard doesn't
  offer it. Only these kinds exist: Admin, Capo Admin, team member, team Lead.

## Procedures

| Procedure                               | Kind             | Input                                                | Needs                                                          |
| --------------------------------------- | ---------------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| `persons.list` / `persons.get`          | query            | `{ telegram? }` / `{ id }`                           | `admin:access` + `people:read`                                 |
| `persons.create`                        | mutation         | name, `contactEmail`, `phone` (empty when unknown)   | `people:write`                                                 |
| `persons.update` / `setNote`            | mutation         | `{ id, … }` / `{ id, note }`                         | `people:write`                                                 |
| `courses.list`                          | query            | —                                                    | as `persons.list`                                              |
| `associations.suggest`                  | query            | —                                                    | `people:read`                                                  |
| `admins.list`                           | query            | `{ telegram? }`                                      | `people:read`                                                  |
| `admins.assign`                         | mutation         | `{ personId, since, capoId }`                        | `people:write`                                                 |
| `admins.end`                            | mutation         | `{ personId, reason }` (Capo Admin role ended first) | `people:write`                                                 |
| `admins.setCapoOfReference`             | mutation         | `{ personId, capoId }`                               | `people:write`                                                 |
| `capos.list`                            | query            | —                                                    | `people:read`                                                  |
| `capos.appoint`                         | mutation         | `{ personId, since, scope }` (a current admin)       | `people:appoint`                                               |
| `capos.setScope` / `capos.end`          | mutation         | `{ personId, scope }` / `{ personId, reason }`       | `people:appoint`                                               |
| `teams.list` / `teams.candidates`       | query            | — / `{ teamId }`                                     | `people:read`, or a Lead for their own team                    |
| `teams.addMember`                       | mutation         | `{ teamId, personId, role, since, fields }`          | `people:write` or the team's Lead; `people:appoint` for a Lead |
| `teams.updateFields`                    | mutation         | `{ teamId, personId, fields }`                       | `people:write` or the team's Lead                              |
| `teams.endMembership`                   | mutation         | `{ teamId, personId, reason }`                       | as `addMember`, by the membership's role                       |
| `linking.invites` / `recent`            | query            | —                                                    | `people:read`                                                  |
| `linking.sendInvite` / `revokeInvite`   | mutation         | `{ personId }`                                       | `people:write`, or Lead of one of the person's teams           |
| `linking.searchAccounts`                | query            | `{ query }`                                          | `people:link`                                                  |
| `linking.link`                          | mutation         | `{ personId, accountId, reason }`                    | `people:link`                                                  |
| `linking.unlink`                        | mutation         | `{ personId, reason }`                               | `people:link`                                                  |
| `capo.get`                              | query            | —                                                    | `people:self`, as a current Capo Admin                         |
| `me.roles` / `me.get`                   | query            | —                                                    | `people:self`                                                  |
| `me.invite` / `me.acceptInvite`         | query / mutation | `{ token }`                                          | any signed-in account                                          |
| `persons.createMany`                    | mutation         | `{ people, allowDuplicates?, dryRun? }`              | `people:write`                                                 |
| `admins.assignMany`                     | mutation         | `{ personIds, since, capoId?, dryRun? }`             | `people:write`                                                 |
| `teams.addMembers`                      | mutation         | `{ teamId, since, members, dryRun? }`                | as `addMember`, row by row                                     |
| `linking.sendInvites` / `revokeInvites` | mutation         | `{ personIds, dryRun? }`                             | as `sendInvite`, row by row                                    |
| `batches.get`                           | query            | `{ batchId }`                                        | whoever made the bulk call, or `admin:access` + `people:read`  |
| `persons.delete`                        | mutation         | `{ personId, dryRun? }`                              | `people:delete`                                                |
| `persons.merge`                         | mutation         | `{ keepId, removeId, dryRun? }`                      | `people:write`; `people:link` too when a link moves            |

Nobody gives themselves a role (giving one up is always allowed), and nobody hands out a role granting permissions they
don't hold; the backend applies the same rules as Auth (`src/people/rules.ts`) to pending assignments, and Auth checks
linked ones again. A Capo Admin of reference must be in effect: not an appointment still waiting for Auth. Start dates
can't be later than today in Europe/Rome.

**Profile fields.** `persons.create` and `persons.update` take five optional fields: `courseCode`, `campus`,
`otherAssociations` (trimmed, 1–100 characters each, at most 10, no case-insensitive duplicates), `representativeRoles`
(no duplicates) and `representativeOther` (at most 100 characters). On create an omitted field is empty; on update it
is unchanged, so a client that predates them never erases them. The backend checks the record as it will be saved: the
Other seat has its name exactly when `other` is chosen (removing `other` clears it), `ccs` and `school` need a course,
and a course being set must be an active one (a record keeps a course that has since become inactive). Each change is
written to the record's activity ("Course set to Ingegneria Informatica (358)", "Campus changed to Bovisa"). `courses.list`
returns every course, active and inactive, sorted by school, level and name; `associations.suggest` the names stored on
records, most used first, then alphabetical.

**Invites** link to `/people/invite?token=<token>` (PoliNetworkOrg/backend#109), a dashboard page outside the gated
shell: it calls `me.invite` to ask "Link this account to <name>?", then `me.acceptInvite`. Older emails link to
`/dashboard/account/me?peopleInvite=<token>`, which redirects there before the dashboard's gate.

**Invite emails** (PoliNetworkOrg/backend#169): `linking.invites` lists each unlinked record's last invite, `open` or
`expired`, with its email's `mail` status (`pending`, also while a transient failure waits to be retried, `sending`,
`sent`, `failed` with the error). An expired invite isn't open: the record's `account` is `none`. Sending the invite
again replaces an expired one or one whose email failed with a new link.

**Bulk procedures** (PoliNetworkOrg/backend#167): at most 500 rows, each passing or failing on its own with the checks of
its single-row procedure, answered as one `{ index, personId, status: done | skipped | failed, reason?, message }` per
input row. `dryRun: true` runs every check and writes nothing. `createMany` skips a row that looks like an existing
record or an earlier row (same contact email, or same first and last name) as `possible_duplicate`, with the existing
record's ID for callers with `people:read`, unless `allowDuplicates` lists its index. `sendInvites` skips linked records and open invites whose email hasn't failed (an expired invite, or an open one whose email failed, gets a new link),
and says how many emails it queued and about how long the outbox (20 a minute) takes (`estimatedSeconds`).
`assignMany` and `addMembers` return a `batchId` when they sent changes to Auth; `batches.get` shows Auth's answer to
each, `waiting`, `done` or `failed`.

**Deleting and merging records** (PoliNetworkOrg/backend#171). `persons.delete` deletes only a record that never became
real: never linked to an account (not now, not in its history, not created for a role held in Auth) and none of whose
roles was ever sent to Auth. Its open invites are withdrawn, then it goes with its assignments, note and history; the
audit log keeps a summary, and admins who had it as Capo Admin of reference have none. Anything else is refused with `record_was_linked` or `role_was_sent` and the way out (end the
roles, or merge), or `mail_sending` while an email to it is being sent. `persons.get` returns `deletion: { allowed,
reason, message }` so the page can offer or explain the action without a call. `persons.merge` folds `removeId` into
`keepId`: assignments move (where both hold the same role one stays, the one Auth holds or else `keepId`'s, from the
earlier start date, and the other is dropped), the note is appended under `--- From P-xxxx (Name) ---`, contact and
profile fields fill only gaps (other associations are combined), history and the link move; `removeId`'s open invites
are withdrawn, and `keepId`'s too when the link moves to it. It is refused for two records linked to different
accounts (`records_both_linked`: merge the accounts in Auth first), for the caller's own record (`self_link`) and while a
role change waits for Auth (`auth_pending`). Both take `dryRun`, which answers the same (the merge's preview, or what the
delete removes) and changes nothing.

**Linking** sends every pending assignment to Auth: by hand, acting as whoever links; by invite, acting as each
assignment's `assignedBy`. **Unlinking** asks Auth to take the record's roles back first; once it confirms, the account
is detached and the assignments wait as `pending` again.

## Dashboard composition

Add person creates the record, then calls `admins.assign`, `capos.appoint` and `teams.addMember` for the roles it starts
with (`createPerson` in `people-write.functions.ts`). A refused role doesn't undo the record: the page reports which
roles weren't given, in the backend's words.

**Bulk actions** (#190). Overview and Admins have a selection column (`DataTable`'s `selection`) and "Select all n
matching" the search and filters; a new search, filter or tab clears the selection. The selection bar offers what
applies to some of the rows, with counts (`bulkTargets` in `people-bulk.ts`): Send invites (no account and no
invite), Resend invites (expired, or the email failed), Revoke invites (open or expired), Make admin, Add to team. Each opens `BulkActionDialog`: options where it has some, then the dry run's
rows ("112 invites will be sent. 1 skipped: …"), then the real call for the rows the dry run passed, and the results
row by row. Invites say how long the outbox takes and link to Linking › Invites, which shows each email's status; Make
admin and Add to team follow `batches.get` while the results are open.

**Delete record and Merge records** (#196). The person page's Volunteer tab ends with a Manage record card. With `people:write`, Merge
with another record… opens `MergeRecordsDialog`: pick the other record (likely duplicates suggested: the same name or
contact email, and records Auth created), choose which one stays (by default the one HR made over the one Auth created),
then the dry run's preview side by side, then Merge records. A pair linked to different accounts, or a link that would
move without `people:link`, is explained before the preview. With `people:delete`, Delete record shows when `deletion`
allows it, otherwise the backend's reason and what to do instead; Overview's row menu offers it on rows that look
deletable (`mayBeDeleted`). `DeletePersonDialog` runs the dry run when it opens and lists what goes.

**Add people** (Overview) takes pasted spreadsheet rows or a CSV (tab, comma or semicolon), guesses the columns from
the header (English or Italian) or their order, and lets HR map them (first and last name, contact email, phone,
course by code or exact name, campus). Rows the dashboard's own checks refuse are listed with their line; the rest go to
`createMany`'s dry run, whose likely duplicates are highlighted with Add anyway. HR can then make the new records
admins (`assignMany`, from today) and send their invites (`sendInvites`) in the same step; a failure there doesn't undo
the records and isn't offered again.
