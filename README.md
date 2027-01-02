# PoliNetwork Admin

The dashboard manages Telegram and WhatsApp groups, labels, Telegram users and grants, website content and reports.
Microsoft 365 has a read-only member directory (`azure:members:read`) and a read-only list of groups
(`azure:groups:read`). Group membership is never edited from Microsoft 365's pages: admitting a socio in People › Soci
adds only that new user to Soci, which gives them the Socio role.

**People** keeps one record per volunteer (Overview, Admins, Teams, Linking), plus Telegram › Capo Admin and Account ›
My area for volunteers themselves, and the Libro Soci (Soci › Register and Fees, and the Socio card in My area). The dashboard calls the backend's `people.*` and
`soci.*` procedures with the types of `@polinetwork/backend` (documented in `docs/people/contract.md`); agent mode serves sample data from `people.fake.server.ts` and
`soci.fake.server.ts`. Census is an unconnected UI mockup with static sample data, to be rebuilt in Phase 3 (#145).
Permissions: `people:read` (which also opens the mockup), `people:write`, `people:appoint`, `people:link`,
`people:delete` (deletes records that never became real), `people:self`, which alone
admits non-admins (soci included) to My area and, by the role on their record, Capo Admin or their team, and
`soci:read` and `soci:write` for the register and fees. See `docs/people/README.md` and `docs/people/soci.md`.

**Regolamenti** edits, approves, publishes and notifies the governance documents (v1: the Raccolta dei Regolamenti
Interni): a collaborative LaTeX editor (CodeMirror and Yjs over the collab service) with a live PDF preview, comments,
history, merges between drafts, the approval procedure with "Emana e notifica", the differences view and the
Segretario's deleghe. It calls the backend's `regulations.*` procedures with the types of `@polinetwork/backend`;
agent mode serves a fake with a local collab server and `xelatex`. Permissions: `regulations:read`, `regulations:write`,
`regulations:manage`, `regulations:rectify`; a draft assignment or a delega alone admits anyone to Bozze. See
[`docs/regulations/README.md`](docs/regulations/README.md).

**Blog** (Web › Blog) writes the website's posts in Italian and English, with autosave and a Markdown preview, through
the backend's `web.posts.*`. Permissions: `web:posts:write` (one's own posts), `web:posts:publish` (opens everyone's),
`web:posts:manage`. Who publishes reviews the posts, puts them online now or at a time, and compares changes with what
is online. Writers' guide: [`docs/blog/README.md`](docs/blog/README.md).

AI agents (Claude Code, Codex, Antigravity) can use the dashboard as the signed-in person, with their permissions,
through the downloadable MCP bridge linked from Account; see [`docs/mcp.md`](docs/mcp.md).

Built with TanStack Start (React 19), Vite+, Nitro, Tailwind CSS v4 and shadcn/Base UI. The server is an OIDC BFF:
only it holds the IdP access/refresh/ID tokens. Browsers hold an opaque, HttpOnly session cookie; sessions live in a
**dedicated Redis**, separate from the shared backend Redis. Backend requests carry a user bearer token, and permissions
come from `me.access`. Identity, Telegram linking, passkeys and session management live in PoliNetwork Auth.

## Development

Follow [CONTRIBUTING.md](CONTRIBUTING.md) to install dependencies, configure `.env`, and choose between fixture previews,
token-backed previews, and signed-in testing through local PoliNetwork Auth.

Set the following runtime variables (the build does not need secrets):

| Variable                        | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                       | Dashboard's public origin. Required outside development; HTTPS in production. Development defaults to `http://localhost:$PORT` (3001). Used for exact Origin CSRF validation and callback/logout URLs.                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `BACKEND_URL`                   | tRPC backend origin; use the in-cluster service address in production. Defaults to `http://localhost:3000` in development.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `IDP_URL`                       | Public IdP origin; defaults to `https://auth.polinetwork.org`. Issuer is `$IDP_URL/api/auth`. Browser redirects retain this public origin.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `IDP_INTERNAL_URL`              | Optional internal IdP origin, e.g. `http://auth-service.auth.svc.cluster.local:3000`. Rewrites discovery, token, JWKS and revocation transport only; issuer, JWT assertion audiences (public token/revoke endpoints) and browser URLs remain public.                                                                                                                                                                                                                                                                                                                                                                                                  |
| `OIDC_CLIENT_ID`                | Registered confidential dashboard client, with authorization code and refresh grants, scopes `openid profile email offline_access backend:admin`, and backend resource link.                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `OIDC_CLIENT_PRIVATE_JWK`       | Private signing JWK JSON with `kid` and `alg` (`EdDSA`/Ed25519 or `ES256`/P-256); inject from this service's Key Vault. Register only its public JWKS in the IdP.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `OIDC_CLIENT_SECRET`            | Alternative `client_secret_basic` credential; set exactly one client credential mode.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `BACKEND_RESOURCE`              | Backend OAuth resource/audience; defaults to `https://backend.internal.polinetwork.org`. Sent on every authorize, code exchange and refresh request.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `REDIS_URL`                     | Dedicated dashboard Redis connection. Required outside development; development defaults to `redis://localhost:6379`. Never point to shared backend Redis.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `SESSION_SECRET`                | Independent random secret of at least 32 characters, encrypting the 10-minute state/nonce/PKCE cookie. Rotation invalidates pending login attempts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `ADMIN_MCP_CLIENT_ID`           | The admin MCP's public native client in PoliNetwork Auth ([`docs/mcp.md`](docs/mcp.md)). Unset, the MCP endpoint and its config answer 503.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `AGENT_PERMISSIONS`             | Development only. Comma-separated permissions for the agent-mode user (default: every one a role can grant, so not what only the Master Admin holds: `associations:override`, the bypass for the Direttivo's events, and `switches:manage`, which turns the backend's switches on and off; list them to preview that). `people:self` alone previews the restricted People view.                                                                                                                                                                                                                                                                       |
| `AGENT_PERSON`                  | Development only. The agent-mode user's People record (default `P-0007`, Direttivo). `P-0098` is a Capo Admin, `P-0034` the IT Team Lead, `P-0115` an IT member; `none` previews a sign-in without a record. Sending an invite prints its link in the dev server's console.                                                                                                                                                                                                                                                                                                                                                                           |
| `AGENT_SOCIO`                   | Development only. The member number of the socio My area shows (default `7`: Due after a rejected receipt); `4` has a receipt to review, `1` has paid, `23` is Due with details to complete, `34` is exempt, `41`'s fee isn't open yet; `none` is not a socio. With `AGENT_PERSON=none`, a socio without a People record.                                                                                                                                                                                                                                                                                                                             |
| `AGENT_TELEGRAM_ID`             | Development only. The agent-mode user's linked Telegram ID (default `1`); `none` previews an account without Telegram, as My area's setup checklist and Sign-in & security show it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `AGENT_BACKEND_TOKEN`           | Development only. A bearer token from the backend's dev IdP shim supplies identity and permissions via `me.access`. Regolamenti uses the backend with the token. People and Soci still use fixtures in agent mode. Two dev servers with two tokens are two people.                                                                                                                                                                                                                                                                                                                                                                                    |
| `AGENT_ASSOCIATION_ROLE`        | Development only. The agent-mode user's role in the Associazioni sample register: `operator` (default), `responsible`, `collaborator` or `none`. Pair the last three with `AGENT_PERMISSIONS=none`.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `AGENT_CREDITS`                 | Development only. How the sample switch `association-credits` starts: `on` (default) or `off`, its default in the backend, to preview the Associazioni portal without credits. Switches changes it while the server runs, with `switches:manage` in `AGENT_PERMISSIONS`.                                                                                                                                                                                                                                                                                                                                                                              |
| `AGENT_PROMOTIONS_BOT`          | Development only. How the sample switch `association-promotions-bot` starts: `on` (default) or `off`, its default in the backend, to preview Programma without the bot. There is no bot in agent mode: nothing is posted.                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `AGENT_SHORT_LINKS`             | Development only. The short links of the sample groups and posts: `on` (default, with two groups and one post still pending), `off` as in a backend without the shortener, or `stuck`, with nothing synced for hours.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `AGENT_PROJECT_ROLE`            | Development only. The agent-mode user's place in the Progetti sample portal: `reviewer` (default, the IT Lead with `projects:review`, a new project and a change in the queue), `owner` (owns PoliNetwork Bot: a rejected change in draft and an unsent new project) or `none` (a claim for Polimappe). Pair the last two with `AGENT_PERMISSIONS=none`. Every role has sample invitations: `/projects/invite?token=agent-preview-project-invite-same-address` (Polimappe, to the agent's own address) and `…-other-address` (Appunti condivisi, another address: accepting opens a claim); new invitations log their link (`[agent] Mail progetti`). |
| `AGENT_REGULATIONS_ASSIGNMENTS` | Development only. `true` makes the agent-mode user a member of the sample Regolamenti drafts even without `regulations:read`, to preview an invited Socio. Off by default, so other restricted previews (Associazioni) don't show Bozze.                                                                                                                                                                                                                                                                                                                                                                                                              |
| `REGULATIONS_DEV_LEGAL_DIR`     | Development only. A checkout of PoliNetworkOrg/legal: agent mode's Regolamenti fake serves the real RRI and compiles it with the real class.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `REGULATIONS_DEV_COLLAB_PORT`   | Development only. Port of agent mode's local collab server (default `PORT + 1`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `AGENT_MODE`                    | Fake all-permission user in development only. It has no access token, so the backend refuses its calls; People serves sample data. Production ignores this mode.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `PORT`                          | Local listening port (3001 by default); use a port ≥10000 for agent previews.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `TEST_REDIS_URL`                | Opt-in disposable Redis for integration tests. Tests create/delete only UUID session keys.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

## Validation

Before review run `pnpm check`, `pnpm typecheck`, `pnpm test` and `pnpm build`. Run real Redis tests with
`TEST_REDIS_URL=redis://127.0.0.1:<test-port> pnpm test`. The OIDC integration test uses a local fake provider with
signed ID tokens, checks private-key assertions, PKCE, nonce, signature failure, issuer failure, internal transport,
refresh and revocation. It requires no production credentials. The optional compiled HTTP tests are documented in
[`docs/idp-phase4c-handoff.md`](docs/idp-phase4c-handoff.md).

## Freshman content

Web › Freshman contains Resources, Telegram Hub, FAQs and Guide tabs. Resources and Telegram Hub read the
fixed website slots through `web.freshman.getContent`; FAQs select five questions from the existing FAQ catalog.
Edits and adjacent moves use authenticated server functions with `web:content:write`, forwarding the signed-in
user's token through the existing BFF. After mutations the dashboard reloads its loaders before closing dialogs.
A reload failure after a successful write reports that the change was saved, without offering to repeat it.
There is no browser storage, demo catalog or local restore action.

The Guide tab keeps the existing PDF edition management and loads editions only when selected. The former
`/dashboard/web/guides` URL redirects to `/dashboard/web/freshman?tab=guide`. The selected tab stays in the URL;
the full FAQ catalog loads only on the FAQs tab, and the Telegram groups only on the Telegram Hub tab.

Each Telegram Hub slot links a group of the bot's database (`tg_groups`, only groups with an invite link) by its
Telegram ID, so the website always shows the group's current invite link. The optional display name replaces the
group's title; left empty, the slot follows the group's renames. Slots still holding a link typed before this, or
whose group was deleted, read "No group linked" until an editor picks one. Page titles, introductory text and slot counts remain fixed.

The locked `@polinetwork/backend` package supplies the `web.freshman` types. Run a backend that includes the
Freshman router and has applied migration `0026_freshman_content` to use this page.

## Website documents

Web › Documents manages the categories and documents shown at `/documents` on the website. Create a category,
add a document, then upload a dated PDF version (up to 10 MB). Documents without versions stay in the dashboard
until their first upload. Each document keeps its version history; the greatest date is current, with the most
recent upload breaking ties. Deleting the current version restores the next one, and deleting the only version
hides the document from the website. Only empty categories can be deleted.

Categories and documents can be dragged into their public order. An outdated list is rejected without overwriting
other edits. Reads require `admin:access`; every mutation and its controls require `web:content:write`.

The locked `@polinetwork/backend` package supplies the `web.documents` types. Run a backend with the Documents
router and applied migrations. See [Everyday commands](CONTRIBUTING.md#everyday-commands) for how backend contract
changes reach the dashboard.

## Website thanks (Ringraziamenti)

Web › Ringraziamenti manages the projects shown at `/ringraziamenti` on the website. A project has a name, an optional
English name and an optional link (a page of the site such as `/progetti/poliaule`, or an `https://` address), which
makes its name clickable. Its people sit directly under it, or in sections (Design, IT…, each with an icon). The site
shows projects with a populated section at full width and projects with only direct credits as narrower cards. Each
person has an optional tag shown under the name. A person's name is the text typed in; with `people:read` the name field suggests
People's names, and picking one only fills in the text: the credit isn't linked to the record. Projects and people are
dragged into their public order, sections moved with arrows; a person can move to another section or project from its
dialog. Reads require `admin:access`; every mutation and its controls require `web:content:write`.

The locked `@polinetwork/backend` package supplies the `web.acknowledgements` types. In agent mode without
`AGENT_BACKEND_TOKEN` the page serves an in-memory sample (`acknowledgements.fake.server.ts`).

## Production and cutover

`pnpm build` writes `.output/`; `pnpm start` runs it. Main-branch CI publishes `ghcr.io/polinetworkorg/admin:latest`.

Provision Redis in the `admin` namespace, one replica, `maxmemory-policy volatile-ttl`, access restricted to the
dashboard. Every session and refresh-lock key has a TTL. Configure memory limits, readiness and authentication or TLS
appropriate to the cluster. Redis failure returns 503; there is no memory/session or legacy-auth fallback.

Register the **exact** callback `$APP_URL/auth/callback` and logout redirect `$APP_URL/login` on the IdP client.
Enable end-session support, backend resource scopes, and five-minute user access tokens. Verify the backend supports
`me.access`, the IdP grant shape and dedicated `azure.members.create` enforcement before dashboard cutover. Existing
Better Auth sessions do not migrate; users sign in again. Rollback requires the previous dashboard image/config and
legacy backend path; do not remove that path until all callers have migrated.

The proxy in front must forward WebSockets on `/api/live`, which bring what the Telegram bot changes to the open pages;
the server pings every 25 seconds, so an idle timeout above that is enough. Without it the dashboard still works, and
Moderation reloads every 30 seconds.

Sessions expire after seven days absolutely or 24 hours idle. A per-session Redis lock serializes refresh across
replicas, and writes are fenced by lock ownership. A durable refresh marker prevents reuse after a process crashes
between sending a refresh request and storing its rotated token. Such an ambiguous attempt serves an existing valid
access token until it expires, then requires a fresh login: recovery cannot safely replay the old token outside the
IdP's ten-second reuse interval. An expired access token with an unavailable IdP returns 503. This conservative crash
behavior intentionally favors avoiding refresh-token family invalidation over transparent recovery.

Logout deletes the server session, attempts refresh revocation, and redirects to IdP end-session. All state-changing
requests require an `Origin` exactly equal to `APP_URL`'s configured origin. Sessions and identity responses are not
cacheable. Production cookies are host-only, `Secure`, `HttpOnly`, `SameSite=Lax`; tokens and client keys never appear
in browser storage or route loader output.

## Associazioni

Registro, accesso dei referenti e pubblicazione moderata: [flussi e rilascio](docs/associations/README.md).
