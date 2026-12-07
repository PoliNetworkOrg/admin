# CIE e-signing — work tracker

Single source of truth for the CIE PDF signing feature across repos. Update it at every checkpoint.

## Goal

Sign PDFs with the Italian CIE (NFC reader + PIN) from the admin dashboard, with:

- a custom in-dashboard PDF viewer (pdf.js), 1–2 clicks to place the signature and type the PIN;
- multi-signer coordination (e.g. a verbale signed by the secretary, then the president);
- source PDFs picked from the association's OneDrive (or uploaded), signed versions saved back to OneDrive;
- optional email of the fully signed PDF;
- Windows, macOS and Linux.

## Architecture (deferred / remote signing, like EU DSS + NexU)

> Revised after research: the dashboard does **not** fetch the agent (Safari blocks HTTPS→loopback, Chrome/Firefox
> prompt). It opens the agent's own page in a popup; the agent talks to the backend with a single-use ticket and the
> PIN is typed on the local page. See [`contracts.md`](contracts.md). The diagram below is the original sketch.

```
 Browser (admin dashboard)                 Admin BFF (TanStack Start)        Backend (Bun, tRPC)
 ┌──────────────────────────┐  server fns  ┌───────────────────────┐  tRPC  ┌──────────────────────────────┐
 │ pdf.js viewer, placement ├─────────────►│ esign.functions.ts    ├───────►│ esign router                 │
 │ PIN field                │              └───────────────────────┘ bearer │  prepare: PAdES placeholder, │
 │        │ fetch (loopback)                                               │   signed attrs → digest      │
 │        ▼                                                                 │  finalize: CMS → embed       │
 │ ┌──────────────────────┐                                                 │  requests / signers / versions│
 │ │ esign (Go)           │ 127.0.0.1:47321                                 │  OneDrive (Graph) + email    │
 │ │ cert + sign(digest)  │                                                 └──────────────────────────────┘
 │ │ PKCS#11 (CIE MW) or  │
 │ │ direct PC/SC (CIE)   │
 │ └──────────────────────┘
 └──────────────────────────┘
```

1. The browser asks the agent for the CIE certificate (`GET /v1/certificate`).
2. The BFF calls `esign.prepare` with the request, the signature placement and the certificate: the backend adds an
   incremental update (signature field + visible appearance + `/Contents` placeholder), computes the ByteRange
   SHA-256, builds the CAdES signed attributes and returns `SHA-256(DER(signedAttrs))` with a short-lived session id.
   The document is locked to that signer for the session.
3. The browser sends the digest and the PIN **only to the local agent** (`POST /v1/sign`); the agent returns the RSA
   signature. The PIN never reaches the BFF or the backend.
4. The BFF calls `esign.finalize` with the signature: the backend builds the CMS SignedData, embeds it, validates the
   result, stores the new version and advances the request. On completion it uploads to OneDrive and emails.

## Repos and branches

| Layer    | Repo                                               | Branch / location                                                   |
| -------- | -------------------------------------------------- | ------------------------------------------------------------------- |
| Native   | `PoliNetworkOrg/esign` (new, Go; was `sign-agent`) | `main` + PRs; local checkout `~/dev/polinetwork/sign-agent`         |
| Backend  | `PoliNetworkOrg/backend`                           | `feat/esign`, worktree `~/dev/polinetwork/.esign-worktrees/backend` |
| Frontend | `PoliNetworkOrg/admin`                             | `feat/esign` in `~/dev/polinetwork/admin`                           |

The main backend checkout (`~/dev/polinetwork/backend`) is on another branch with uncommitted work: never touch it.

## Research

- [`research/cie.md`](research/cie.md): CIE middleware, PKCS#11, card protocol, alternatives.
- [`research/web-and-pades.md`](research/web-and-pades.md): browser ↔ localhost agent, PAdES in TypeScript.

## Status

Legend: ☐ todo · ◐ in progress · ☑ done

### Phase 0 — research and design

- ☑ Survey repos (admin, backend), permissions model (IdP data, no auth-repo code change).
- ☑ Deep research (CIE, browser connectivity, PAdES) — Sol 6.1 subagents.
- ☑ Freeze the API contracts (agent HTTP API, backend tRPC) in [`contracts.md`](contracts.md).

### Phase 1 — sign agent (Go)

- ☑ Repo `PoliNetworkOrg/esign` (public, MIT; renamed from `sign-agent`), Go module.
- ☑ Popup page + same-origin API (Host check, no cross-site), ticket-based backend client.
- ☑ Session-based providers: `cie-mw` (official PKCS#11, last-4 PIN), `opencie`, `soft`; ordered fallback before PIN.
- ☑ SoftHSM2 PKCS#11 tests in Linux Docker (`scripts/test-softhsm.sh`).
- ☑ Direct PC/SC `cie` provider + card simulator + interop harness (`scripts/interop/run.sh`): the official middleware,
  built unmodified, pairs and signs against the simulator; `cie`, `cie-mw` (also in the worker) and `opencie` sign too.
  Auto-pairing (`AbilitaCIE`/`AbbinaCIE`/`cie_enable`); `PINSent` stops provider fallback. esign PR #2 (merged).
- ☑ Worker subprocess (Rosetta for the x86_64 macOS module, HOME for its pairing cache), install + `polinetwork-esign://`
  scheme, macOS universal .app/.dmg, Windows GUI exe, Linux tar/.deb, CI on 3 OSes, `doctor`. esign PR #1 (merged).
- ☑ Release v0.1.0 (Windows zip, macOS universal .app/.dmg, Linux tar.gz/.deb amd64+arm64). Verified on this Mac:
  loads the installed Software CIE module through the x86_64 worker and sees the BIT4ID reader.
- ☑ Review round 2 agent findings (esign PR #3, merged): EF.SOD validated against pinned Italian CSCA00–05
  before the PIN (`card_untrusted`, no fallback); VERIFY never repeated on 6Cxx. Released v0.1.1.
- ☐ Confirm on a physical CIE that its SOD/EF.DH verify (the direct `cie` provider is tried last, after the official
  middleware and OpenCIE).

### Phase 2 — backend

- ☑ PAdES engine: incremental update (classic xref + xref stream), visible appearance, CMS (PAdES B-B).
- ☑ Validation: poppler `pdfsig` in tests; pyHanko (Docker) judges both signatures VALID with permitted changes.
- ☑ Data model: profiles, requests, signers, documents (versions), jobs, events — migration `0022_esign`.
- ☑ OneDrive drive abstraction (Graph + in-memory mock), browse/download/upload, root containment.
- ☑ Email with attachment (Graph sendMail / dev mailer), signer "your turn" notifications.
- ☑ tRPC router `esign` + ticket-authenticated `/esign/agent/*`; CIE CA trust bundle; cron sweep.
- ☑ Draft PR: PoliNetworkOrg/backend#73. Types package built locally; admin uses it via `file:` until released.

### Phase 3 — admin

- ☑ Permissions `esign:sign`, `esign:requests:manage`; nav service "Signatures"; middlewares; security tests.
- ☑ Agent popup flow (`SignWithCie`): ticket → popup → status polling + postMessage, agent-not-running help.
- ☑ PDF viewer (pdf.js) with zoom, lazy pages, draggable/resizable/keyboard signature boxes.
- ☑ Pages: To sign, Requests, request detail (signers, delivery, activity), New request composer, Setup guide.
- ☑ Agent proxy `/api/esign/agent/*` (CSRF-exempt, ticket paths only).
- ☑ Draft PR: PoliNetworkOrg/admin#102.

### Phase 4 — integration and hardening

- ☑ End-to-end test: dashboard (agent mode) → backend (dev, throwaway Postgres `esign-pg`) → agent (soft token) →
  PDF validated by pdfsig + pyHanko. How to run it: see "Local end-to-end" below.
- ☑ Review round 1 (Sol 6.1): 15 findings (4 high), all fixed with regression tests; Postgres smoke script
  (`backend/scripts/esign-store-smoke.ts`) caught a jsonb double-encoding issue in the new queries.
- ☑ Fallback: upload a PDF signed with the official app (verified as current version + one CIE signature).
  Removed from the dashboard on 2026-10-21: CIE ID rewrites a PDF that has no signature yet, so it never worked for
  the first signer. The backend's `esign.requests.uploadSigned` is no longer called and can be removed.
- ☑ Smart placement (box under "Il Presidente"/role label), navigation badge for documents to sign.
- ☑ Review round 2 (Sol 6.1, Personal account; its safety filter cut the final report, partial notes in
  `/tmp/esign-review-r2b/`): round-1 fixes confirmed; new findings fixed — ByteRange gap must be exactly /Contents,
  change policy for uploaded signatures (`pdf/diff.ts`, checked against a pyHanko signature), retry lease, per-signer
  email size budget, bounded OCSP read, fresh popup per signature, delivery polling, scope switch.
- ☑ Several OneDrive/SharePoint drives (`ESIGN_DRIVES`, backend#74, admin#104).
- ☑ Several places per signer: each place a full signature (one PDF signature each) or a mark (the first signature's
  mark, covered by it); the person appears once in the dashboard (backend#75, admin PR, sign-agent#6).
- ☑ Placement UX (admin only): "Add spot" under each signer adds a box at once on the page in view, in clear space
  on screen, a mark by default (one PDF signature, one PIN for every spot; full signatures still share the agent's one
  card session); boxes drag across pages (re-measured for the page they land on, red with "Drop it on a page" between
  pages, snapping back when dropped there); the backend's placement rules (`placement.ts`) mirrored, so a box it would
  refuse blocks Send / Sign with the reason; "‹ Spot 2 of 5 ›" (`[` / `]`) steps through the boxes in New request,
  on the request page and in Sign together.
- ☑ Sign several documents with one PIN: "Sign N together" in To sign opens a document strip to check each, then one
  agent window signs them all (agent protocol 2; older agents are asked to update).
- ☑ Drive access by role or permission (Signatures › Drives): who may request with each drive and who may be asked to
  sign its documents; default unchanged (auth#62 roles + catalog in the snapshot, auth-kit#2, backend, admin).
- ☑ Signer picker lists every registered IdP user with `esign:sign` (filtered by the drives' sign rules), not only
  people who opened Signatures; their profile is created with the request (auth#63, backend#79, admin#113).
- ☑ Sign it yourself, inside New request: "Me" adds the creator in one click, and when the creator signs first (or is
  the only signer) the primary, "Sign and send" / "Sign with CIE", creates the request and opens the agent in the same
  click ("Send request" on a phone or tablet). The backend doesn't email the creator about a turn that starts as the
  request is created. To sign's "Sign a document" and the composer's `?self=true` are gone (admin only).
- ☑ Signature spots in New request: the labels in the PDF's text become rows to fill, each with a box near its label
  in clear space (on the signature line when there is one, else under the label or above it), covering no text, no
  label and no signature already on the page. Labels match whole and keep qualifiers apart, also wrapped over two
  lines ("Vice Presidente" is never "Presidente"); several labels on a line, rotated pages, the first 40 and last 10
  pages, and labels at the page bottom are handled. Field captions ("Presidente: Mario Rossi"), sentences ending on a
  line of their own, labels without room to sign and labels already signed are not spots. Contracts without labels
  keep the free picker, whose boxes share the foot of the last page in signing order (admin only, `places.ts`
  tested).
- ☑ Send again: New request takes `?from=<request id>` (any status, so "Duplicate" is one link) and fills in the
  title, the signers in order with their roles, the order, the folder, the file name and the email. The PDF is the same
  OneDrive item read again, so a corrected file saved over the original is picked up, and its spots are found again
  (people keep the spot their role names, the others their places). An uploaded PDF, or a OneDrive file that can no
  longer be opened (the composer says so), is the request's first version, before anyone signed, fetched and uploaded
  again as a new document. A declined request whose PDF has the same sha256 as that version says "Same PDF as before.",
  with "Check again" for a OneDrive file (admin only).
- ☑ Several documents in New request: PDFs dropped or chosen together (sorted by name; files that aren't PDFs or are
  too large are named and skipped) are set up one at a time, with a strip of the documents above the composer. Each is
  confirmed with its own click ("Send and next" / "Confirm and next"); the next document keeps the signers (filling the
  spots its labels name), their manual boxes, the order, the folder and the email, and takes its own title and signed
  file name. The next PDF uploads while the current one is set up. Requests the creator signs first wait, and the last
  document's primary ("Sign N with CIE") signs them all in one agent window, ten at a time (the backend's limit per
  signature): after each group the same window moves on to the next, where a PIN remembered by the agent (30 minutes)
  needs only Sign; a window closed between groups opens again from "Sign the next N". Up to 100 documents at a time.
  Requests opens after it, or To sign if the signature stops, saying how many were signed. A queued document can be
  left out, the current one skipped (admin only).
- ☑ Signed files (Signatures › Signed files, `/dashboard/esign/files`): every completed request's PDF with where it was
  saved (drive › folder/file), whether it was saved, who signed and when, filtered by period and drive, Mine/Everyone
  for managers. Download for everyone who sees it; for managers allowed on the drive, Show in folder and Open in
  OneDrive (the folder's and the file's `webUrl`, read from the drive at the click, so a moved or renamed file is
  still found) and Delete, which says what it deletes: the OneDrive/SharePoint copy (recycle bin, 93 days), the
  request (for good) or both. SharePoint has no documented address that opens a folder with one file selected
  (`AllItems.aspx?id=<file>&parent=<folder>` opens the file's preview over the folder, undocumented), so Show in
  folder opens the folder. A section of its own rather than Requests' Signed filter: it is about the files, their
  place in OneDrive and what happens to them there (backend `feat/esign-signed-files`, admin
  `feat/esign-signed-files`).
- ☐ After a backend release, optional: reuse a version as a new request's document, so Send again of an uploaded PDF
  doesn't take the bytes through the browser and opening it leaves no staged document behind.
- ☐ Create the IdP permission `esign:drives:manage` and grant it to whoever sets drive access (master admins get it).
- ☐ Real-card check that one PIN can make several signatures in a session (`cie-mw`, `opencie`, built-in `cie`).
- ☐ Docs: user guide (install agent, pair CIE), ops (Graph permissions, IdP permissions, env).
- ☐ Setup step 4 (`src/features/esign/setup-page.tsx`) says the status page "should show that PoliNetwork eSign is
  running and ready to sign", which fits both v0.3.0 ("The agent is running") and the readiness status page of the next
  agent release ("Ready to sign" once reader, card and software check out). Once that release is out, the step can
  quote "Ready to sign".
- ☑ Setup page: its inline links (the ArchWiki guide, OpenCIE) are underlined at rest with `inlineLink`, like the
  request and batch pages.
- ◐ Save folder browser: "New folder" while choosing where to save, a clickable breadcrumb from the drive's root and
  better loading and error states (backend `feat/esign-drive-folders`: `esign.drive.createFolder`, listing
  `ancestors`; admin `feat/esign-drive-folders`, merged after the backend release it needs).

## Manual steps for the maintainer (cannot be automated here)

- ☑ Create IdP permissions `esign:sign` and `esign:requests:manage` and grant them. They only reach the backend once
  auth#61 adds `esign:` to the backend projection.
- ☐ Azure app registration: Graph application permission `Files.ReadWrite.All` (or `Sites.Selected`) + admin consent;
  `Mail.Send` already used.
- ☐ Set `ESIGN_DRIVES` on the backend: one `{id, label, driveId, rootId?}` per OneDrive/SharePoint library the
  dashboard may use (backend README). Several drives are supported (backend#74).
- ☐ Test with a real CIE + reader on macOS/Windows/Linux. This Mac already has Software CIE and a BIT4ID miniLector AIR
  NFC v3 reader: run the local end-to-end below without `--soft`, place the CIE on the reader and sign (expect a macOS
  "access data from other apps" prompt the first time, and Rosetta for the official module).
- ☐ Code signing (pipeline ready, esign PR #4; steps in esign `docs/code-signing.md`):
  - macOS: upload `~/dev/polinetwork/.signing/esign/developer-id.csr` as a Developer ID Application certificate on
    the PoliNetwork APS Apple account (team 842636PS9J), create an App Store Connect API key, run
    `scripts/setup-macos-signing.sh secrets …`, tag a release, then drop the Open Anyway sentence from
    AGENT_STEPS.macos in src/features/esign/setup-page.tsx.
  - Windows: apply to SignPath Foundation (free for open source), then set the SIGNPATH_* variables and token, then
    drop the Run anyway sentence from AGENT_STEPS.windows.
- ☑ Backend released as @polinetwork/backend 1.7.0 (backend#73 merged); admin uses it (vendored copy removed).
- ☐ Before deploying Setup's "Download for macOS" / "Download for Windows" and the signing dialog's "Update
  PoliNetwork eSign" state (agents too old to sign): make `releases/latest` carry `PoliNetwork-eSign-macos.dmg`,
  `PoliNetwork-eSign-macos.zip` and `PoliNetwork-eSign-windows-amd64.zip`. Either publish the agent release built from
  `feat/sign-page-decisions` (esign "publish the macOS and Windows downloads under fixed names"), tagged `vX.Y.Z` with
  no suffix so it is not a pre-release, or, to deploy the dashboard first, upload copies of v0.3.0's
  `PoliNetwork-eSign-v0.3.0-macos.dmg`, `-macos.zip` and `-windows-amd64.zip` under those names to the v0.3.0 release
  and regenerate its SHA256SUMS. Then check that each name answers 200:
  `curl -sL -o /dev/null -w '%{http_code}\n' https://github.com/PoliNetworkOrg/esign/releases/latest/download/<name>`.
  Until then they answer 404, and these links, which open in the same tab (a real download leaves the page in place),
  replace the dashboard, and the signing dialog with it, with GitHub's 404 page.
- ☐ Deploy order of the decisions round (admin `feat/esign-ux-decisions`, backend `feat/esign-ux-decisions`, agent
  `feat/sign-page-decisions`): release and deploy the backend before the dashboard. The dashboard's decline dialog
  says "{creator} gets an email with your reason", which only the new backend sends ("Request update" emails); the
  version gate works in any order (the backend lets an unknown User-Agent through, the old dashboard doesn't forward
  it). The agent release (above) goes out before or with the dashboard; its `ready` and fatal messages need no
  dashboard change to be safe, and older agents keep working through `seen`.

## Local end-to-end

```sh
docker start esign-pg esign-redis   # throwaway Postgres (127.0.0.1:55433) and Redis (56379)
cd ~/dev/polinetwork/.esign-worktrees/backend && bun ./src/server.ts      # .env.local: PORT=13000, DB on 55433
cd ~/dev/polinetwork/admin && PORT=10431 AGENT_MODE=true BACKEND_URL=http://localhost:13000 pnpm exec vp dev --port 10431
cd ~/dev/polinetwork/sign-agent && go run ./cmd/esign --dev --soft    # PIN 12345678 (on this Mac: SDKROOT=…/MacOSX26.sdk)
```

Open `http://localhost:10431/dashboard/esign/requests` (use `localhost`, not `127.0.0.1`: the dev CSRF origin).

## Log

- 2026-10-22: decisions round integrated (admin `feat/esign-ux-decisions`, backend `feat/esign-ux-decisions`, agent
  `feat/sign-page-decisions`; not pushed). The 17 product decisions of the UX pass are decided and built:
  - Admin: the signing chain below, plus New request rebuilt as a viewer and one column with the PDF's signature spots
    as rows to fill (boxes beside a stack of labels too close for one between them), signing your own PDF inside New
    request (`?self` and To sign's "Sign a document" gone), Send again (`?from=`), Setup per system with a direct
    download and CIE ID pairing as the check, phones and tablets review only (no flash for an iPad, whose User-Agent is
    a Mac's). The New request and batch hand-offs keep their dialog above the routes (`EsignSigningHost`), so the page
    they land on loads under it: New request closes it once the new request's page has drawn the signed spot. The
    proxy forwards the agent's User-Agent, also the pre-rename `PoliNetwork-Sign-Agent/…`.
  - Backend: the version gate (426 `agent_outdated` when the job loads, below 0.2.0, the job failed and seen),
    "Request update" emails to the creator (declined, completed by someone else, delivery failed, also to who can
    retry), the signed document emailed to externals in Italian with Reply-To set to the requester.
  - Agent: fixed asset names for the macOS and Windows downloads, CIE ID named everywhere, the version in the pages'
    footer, `ready` and fatal messages to the dashboard, the update screen instead of the PIN form, the card before the
    PIN (held while no card is detected, never when presence is unknown), the wrong-PIN count with a warning before the
    last attempt and "show PIN", no text on where the PIN comes from.
  - Kept on purpose, against the option's wording: the action card's batch link reads "Sign N together", N counting
    this document and the others the batch opens with (at most ten, as To sign's button), because that is what one PIN
    signs; "Sign the other N together" would undercount it.
  - Release order: see the maintainer steps (backend before the dashboard; agent release or renamed v0.3.0 copies
    before Setup's downloads).

- 2026-10-21: decisions round, request and batch pages (admin `feat/esign-dec-signing`; not pushed): one action card
  holds the title, the status, one sentence and the request's actions, and on desktop the right column stays put while
  the cards under it scroll; "Move box" moved into the viewer's toolbar; phones and tablets only review; declined and
  cancelled requests offer "Send again" (`/dashboard/esign/new?from=`, which the composer branch fills in); the upload
  fallback is gone; the agent proxy forwards PoliNetwork eSign's User-Agent, so the backend can refuse versions too old
  to sign. The signing dialog listens for the agent's `ready` and fatal errors (older agents through the job's `seen`),
  says within 2.5 s when PoliNetwork eSign isn't running (Start for a browser that has run it, Install otherwise), asks
  for an update with a direct download when the agent is too old, and hands off after signing: the page updates
  behind it, then the agent window and the dialog close and the box dissolves into the stamp. The `ready` and fatal
  messages need the next agent release; until then the dashboard follows `seen`. Copy kept on purpose: a missing
  CIE ID module reads "CIE ID isn't set up on this computer" / "Follow the setup guide, then sign again.", as the
  agent window says it, not "isn't installed" (CIE ID can be installed with its module out of reach, e.g. without
  Rosetta); the lock line is one line ("Mario Rossi is signing right now."), so the card keeps its height; the To sign
  and requests lists keep "Requested by {name}", the only place a row says who asks (removed from the request and
  batch pages only).

- 2026-10-21: UX pass (admin `feat/esign-ux-pass`, backend `fix/esign-ux`, agent `fix/sign-page-ux`; not pushed): the
  signing dialog says how an attempt ended and notices a closed or silent eSign window, jobs and agent windows end on
  errors a retry can't fix, plus composer, request, batch, setup and Overview polish. Admin follow-ups after the backend
  release: the lock alert's "by HH:MM" from `signingNow.until`; `lostAccess` on the signer card and the drive-access
  impact confirmation before saving a sign rule. The open product decisions it listed
  (`~/dev/polinetwork/esign-ux-decisions-2026-10-21.html`, outside the repo) were decided on 2026-10-21 and built in
  the decisions round above.

- 2026-10-17: merged backend#75 (released @polinetwork/backend 1.9.0), sign-agent#6 (released PoliNetwork eSign
  v0.2.0) and admin#105; the upload fallback warns signers with several places. Flux rolls out the new images.

- 2026-10-17: several places per signer and batch signing with one PIN (backend#75, sign-agent#6, admin PR); merge
  order: backend → bump admin → agent release v0.2.0 together with the backend deploy (protocol 2).

- 2026-10-17: backend#73 merged (released @polinetwork/backend 1.7.0), admin#102 merged; agent v0.1.1; code-signing
  pipeline merged (esign #4).

- 2026-10-17: kickoff; branches created; research started.
- 2026-10-17: PAdES engine done and validated; agent refactored to popup + ticket flow; agent repo published;
  subagents A (direct CIE) and B (packaging) started.
- 2026-10-17: backend orchestration + admin UI done; first full E2E sign succeeded; draft PRs backend#73, admin#102;
  Sol 6.1 review round 1 started.
