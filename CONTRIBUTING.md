# Contributing to PoliNetwork Admin

This guide gets a development environment ready for the admin dashboard. The [README](README.md) explains what the
dashboard does and lists every setting; [`docs/design.md`](docs/design.md) holds the UI rules.

There are three ways to run it, with no sign-in in the first two:

- **[Agent mode](#agent-mode)**: a fake administrator for UI work. People, Soci, Regolamenti and the Telegram
  and WhatsApp groups serve fixtures. The dashboard can start with just `pnpm dev`. Pages that need the backend show an
  error without a token.
- **[Agent mode with backend data](#agent-mode-with-backend-data)**: a token from the backend's stand-in for Auth
  supplies identity and permissions. Backend-backed pages, including Regolamenti when the account can open it,
  can use the local backend. People and Soci still serve fixtures.
- **[Signed in through PoliNetwork Auth](#signed-in-through-auth)**: the full local sign-in and session flow,
  with backend data for People and Soci. Run [Auth](https://github.com/PoliNetworkOrg/auth), the
  [backend](https://github.com/PoliNetworkOrg/backend) and Admin's dedicated Redis.

## Prerequisites

- **Git**.
- **Node** 22 and **pnpm** 10.8.1, the version pinned in `package.json`. With Corepack, `corepack enable` provides it.
- **Docker** with Compose, for the dashboard's Redis (signed-in mode only).
- **OpenSSL**, to generate the session secret for signed-in mode.

## Set up the dashboard

```sh
git clone git@github.com:PoliNetworkOrg/admin.git
cd admin
pnpm install
cp .env.example .env
```

### Agent mode

Set `AGENT_MODE="true"` in `.env`, then:

```sh
pnpm dev
```

Open http://localhost:3001/dashboard/people. Expect the People overview to load sample records without an Auth redirect.
Agent mode only works with `pnpm dev`. Production ignores it.
`AGENT_PERMISSIONS` (comma-separated) limits the fake user's permissions, and `AGENT_PERSON` picks its People record:
see the [README](README.md#development).
The [Regolamenti preview](docs/regulations/README.md#agent-mode) runs local collaboration and needs `xelatex` for PDFs.

### Agent mode with backend data

To exercise a backend-backed page with a local account:

1. Run the backend locally with its stand-in for Auth, following
   [Or use the stand-in for Auth](https://github.com/PoliNetworkOrg/backend/blob/main/CONTRIBUTING.md#or-use-the-stand-in-for-auth)
   in the backend's guide.
2. In the backend's folder, get a token for one of the stand-in's accounts: `bun run regulations:token dev-admin`.
3. Put it in the dashboard's `.env`, keep `AGENT_MODE="true"` and restart `pnpm dev`:

   ```sh
   AGENT_BACKEND_TOKEN="<the token>"
   ```

The dashboard gets permissions from the backend's `me.access`. With `dev-admin`, open
http://localhost:3001/dashboard/telegram/users. The Telegram user list should load, and it will contain sample users
if you seeded the backend. `dev-admin` has `admin:access`, `people:read` and `tg:users:read`. For Regolamenti, use
an account with the appropriate [regulations permissions](https://github.com/PoliNetworkOrg/backend/blob/main/docs/regulations-dev.md#accounts-and-tokens).
Use the [signed-in flow](#signed-in-through-auth) to test whether changes to People or Soci persist in the backend.
The token lasts two hours. Replace it in `.env` and restart the dashboard when it expires.

### Signed in through Auth

Follow [Connect the local stack](https://github.com/PoliNetworkOrg/auth/blob/main/CONTRIBUTING.md#connect-the-local-stack)
to run Auth and Backend and register this dashboard. Bring its client ID and secret to the next section.

## Connect it to Auth

After registration, start the dedicated session Redis on `localhost:56380`. Keep it separate from Backend's Redis.

```sh
docker compose up -d --wait
```

Fill in `.env` using the client credentials and a generated session secret:

```sh
AGENT_MODE="false"
BACKEND_URL="http://localhost:3000"
APP_URL="http://localhost:3001"
IDP_URL="http://localhost:3003"
# The dashboard application registered in Auth.
OIDC_CLIENT_ID=""
OIDC_CLIENT_SECRET=""
# Encrypts the short-lived sign-in cookie. Generate with: openssl rand -base64 48
SESSION_SECRET=""
REDIS_URL="redis://localhost:56380"
```

Run `pnpm dev` and open http://localhost:3001/dashboard/telegram/groups. Sign in as **Ada Admin** and verify that the
Telegram groups list loads. It shows sample groups if the backend was seeded. Follow the
[stack smoke check](https://github.com/PoliNetworkOrg/auth/blob/main/CONTRIBUTING.md#5-check-it-works) to verify that
logout also closes the Auth session.

The dashboard's `BACKEND_RESOURCE` defaults to `https://backend.internal.polinetwork.org`. Keep it identical to
`OAUTH_BACKEND_RESOURCE_URI` in Auth and the backend.

## Everyday commands

| Command               | What it does                                                    |
| --------------------- | --------------------------------------------------------------- |
| `pnpm dev`            | Development server on http://localhost:3001                     |
| `pnpm check`          | Formatting and lint (Vite+); `pnpm check:fix` applies the fixes |
| `pnpm typecheck`      | TypeScript checks                                               |
| `pnpm test`           | Tests, including the security conventions below                 |
| `pnpm build`          | Production build                                                |
| `docker compose down` | Stops the dashboard's Redis                                     |

To preview with an agent, set `PORT` to a free port of 10000 or more before running `pnpm dev` with `AGENT_MODE=true`.

The backend's types come from the published `@polinetwork/backend` package. A procedure added to the backend reaches
the dashboard's types only after a backend release and an update of that dependency here. Call every procedure through
the typed client (`context.backend`, or `createBackendClient` in a feature's `*.api.server.ts`) and derive types from
`AppRouter` (`ApiInput`/`ApiOutput` in `src/lib/api/types.ts`) instead of copying the backend's shapes. The package
publishes types only: a list the UI iterates over, such as a picker's options, uses `everyMember`
(`src/lib/api/every-member.ts`), so the build fails when the backend changes it.

## Parallel checkouts

For signed-in mode, use a unique Compose project name per checkout. On Naydra, let Docker allocate the Redis port:

```sh
export COMPOSE_PROJECT_NAME=admin-my-worktree ADMIN_REDIS_HOST_PORT=0
docker compose up -d --wait
docker compose port redis 6379
```

Use the mapped port in `REDIS_URL` in `.env` and keep the exports for `docker compose down -v`. For a different
dashboard port, set `PORT` in the shell and update `APP_URL` and both registered redirect URLs. See
[Run multiple local stacks](https://github.com/PoliNetworkOrg/auth/blob/main/CONTRIBUTING.md#run-multiple-local-stacks)
for the other origins to update.

## Pull requests

- Run `pnpm check`, `pnpm typecheck`, `pnpm test` and `pnpm build` before pushing.
- For session changes, run the disposable Redis tests with `TEST_REDIS_URL` as described in [Validation](README.md#validation).
- `pnpm test` enforces some conventions, and its failure messages name what to add. Each new POST server function and
  each file calling `useCan` must be listed in `tests/server-security.test.mjs`, and every `catch` logs
  `console.error(error)`. [`CLAUDE.md`](CLAUDE.md) describes the architecture and the rest of the conventions.
- Use [Conventional Commits](https://www.conventionalcommits.org): `<type>[scope][!]: <description>`, with an accurate
  type (`feat`, `fix`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`), a body when the change needs context, and
  `!` or a `BREAKING CHANGE:` footer for breaking changes.
