# Deploying from the Cloudflare dashboard

Toneflix Ballot runs as two Workers built straight from this repository by Workers Builds:

| Worker       | Folder     | What it does                                                                          |
| ------------ | ---------- | ------------------------------------------------------------------------------------- |
| `ballot-api` | `apps/api` | The API, its D1 database, R2 bucket, queues, crons and the ballot box Durable Object. |
| `ballot-web` | `apps/web` | The app. Serves the static SPA (or SSR) and hands `/api/*` to `ballot-api`.           |

Every push to `main` rebuilds and deploys both. Resources are provisioned and D1 migrations are applied by the
deploy commands, so after the one-time setup below nothing needs to be run by hand.

## 1. Create the API token (once)

The token Workers Builds generates by default cannot create D1 databases or queues, so the first API build would
fail. Create one that can, before connecting the repository:

1. **My Profile > API Tokens > Create Token**, start from the **Edit Cloudflare Workers** template.
2. Add **Account > D1 > Edit** and **Account > Queues > Edit**. The template already has Workers Scripts, R2,
   KV, Routes, Account Settings, User Details and Memberships.
3. Limit it to your account and save.

Pick this token in the **API token** field of both Workers' build settings.

## 2. Create `ballot-api` first

**Workers & Pages > Create > Import a repository**, choose `toneflix/ballot`, then fill in:

| Field                              | Value                      |
| ---------------------------------- | -------------------------- |
| Project name (Worker name)         | `ballot-api`               |
| Production branch                  | `main`                     |
| Root directory (advanced)          | `apps/api`                 |
| Build command                      | _(leave empty)_            |
| Deploy command                     | `pnpm run deploy`          |
| Builds for non-production branches | Off                        |
| API token                          | The token from step 1      |
| Build watch paths: include         | `apps/api/*`, `packages/*` |

The Worker name must match `name` in `apps/api/wrangler.jsonc` (`ballot-api`). Use `pnpm run deploy`, not
`pnpm deploy`, which is a different pnpm command. Non-production builds stay off because previews share the
production database.

`pnpm run deploy` runs [`apps/api/scripts/deploy.sh`](../apps/api/scripts/deploy.sh):

- On the first build the `ballot` database does not exist yet, so it runs `wrangler deploy` first. Wrangler
  creates the D1 database `ballot`, the R2 bucket `ballot-files` and the queues `ballot-imports`,
  `ballot-notifications` and `ballot-dead-letters` from the bindings in `wrangler.jsonc` (no ids are committed),
  registers the queue consumers and crons, and creates the `BallotBox` Durable Object class. It then applies every
  migration in `apps/api/migrations`.
- On every later build it applies pending migrations first, then deploys, so new code never meets an old schema.
  Applied migrations are tracked in the database's `d1_migrations` table, so each runs once.

If a build fails partway, **Retry build** is safe: existing resources are reused and applied migrations are
skipped.

Then set the API's variables and secrets (section 4). Saving them deploys the Worker again; no rebuild is needed.

## 3. Create `ballot-web`

Same import, with:

| Field                              | Value                       |
| ---------------------------------- | --------------------------- |
| Project name (Worker name)         | `ballot-web`                |
| Production branch                  | `main`                      |
| Root directory (advanced)          | `apps/web`                  |
| Build command                      | `pnpm run build`            |
| Deploy command                     | `pnpm exec wrangler deploy` |
| Builds for non-production branches | Off                         |
| API token                          | The token from step 1       |
| Build watch paths: include         | `apps/web/*`, `packages/*`  |

Add the build variables from section 4 **before** the first build, because Vite writes them into the bundle.
If the first build ran without them, add them and choose **Retry build**.

`ballot-api` must exist first: `ballot-web` has a service binding to it and forwards `/api/*` there, so the app
and API share one origin on `workers.dev` or any custom domain. The session cookie is `SameSite=Strict` and needs
that. No route on the API is needed.

To serve the app from your own domain, add it under **ballot-web > Settings > Domains & Routes > Add > Custom
domain**, then set the API's `APP_URL` to it.

### SPA or SSR

The default build is a static SPA: only `/api/*` runs the Worker, everything else is served from assets. To
server-render instead, add the build variable `BALLOT_SSR` = `1` and retry the build. The commands stay the same:
`pnpm run build` builds for whichever mode is set, and `wrangler deploy` picks up the matching configuration.

## 4. Variables and secrets

There are three places to set things. **Build variables** only exist while the build runs. **Variables** and
**Secrets** are what the running Worker reads. Setting one does not set the other.

- Build variables: _Worker > Settings > Build > Build variables and secrets_
- Variables: _Worker > Settings > Variables and Secrets > Add_, type **Text**
- Secrets: _Worker > Settings > Variables and Secrets > Add_, type **Secret**

### `ballot-api`

| Name                      | Where    | Required                        | Value                                                                                                                                                     |
| ------------------------- | -------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_URL`                 | Variable | Yes                             | The app's public URL, such as `https://ballot-web.<subdomain>.workers.dev` or your domain.                                                                |
| `RESULT_SIGNING_KEY`      | Secret   | Yes                             | At least 32 random bytes, such as the output of `openssl rand -hex 32`. Never change it once results are published: every election's key derives from it. |
| `TURNSTILE_SECRET_KEY`    | Secret   | Yes, for voters to get codes    | Turnstile widget secret key. Without it, code requests are refused in production.                                                                         |
| `RESETS_ENABLED`          | Variable | No                              | `1` lets super admins reset elections, workspaces or the whole system. Leave unset outside testing.                                                       |
| `EMAIL_DRIVER`            | Variable | For real email                  | `resend`. Defaults to `log`, which only writes to the Worker log.                                                                                         |
| `EMAIL_FROM`              | Variable | With `resend`                   | Sender on a domain verified with Resend, such as `Toneflix Ballot <no-reply@example.org>`.                                                                |
| `EMAIL_API_KEY`           | Secret   | With `resend`                   | Resend API key.                                                                                                                                           |
| `SMS_DRIVER`              | Variable | For real SMS                    | `kudisms` or `africastalking`. Defaults to `log`.                                                                                                         |
| `SMS_SENDER_ID`           | Variable | With `kudisms`                  | Approved sender ID. Optional for Africa's Talking.                                                                                                        |
| `SMS_API_KEY`             | Secret   | With `kudisms`/`africastalking` | Kudisms token or Africa's Talking API key.                                                                                                                |
| `AFRICASTALKING_USERNAME` | Variable | With `africastalking`           | App username; `sandbox` uses their sandbox.                                                                                                               |

These survive every deploy: `wrangler.jsonc` sets `keep_vars`, and Wrangler never removes secrets.

The following live in `apps/api/wrangler.jsonc` and are reset to those values on each deploy, so change them in
the repository, not the dashboard: `ENVIRONMENT` (`production`), `SESSION_TTL_HOURS` (`12`),
`SIGN_IN_LINK_TTL_MINUTES` (`15`), `SIGN_IN_LINKS_PER_HOUR` (`3`) and `NOTIFICATIONS_MODE` (`queue`).

Two optional **build variables** create the default admin on each deploy (section 5):

| Name          | Where          | Required        | Value                                   |
| ------------- | -------------- | --------------- | --------------------------------------- |
| `ADMIN_EMAIL` | Build variable | For a new setup | Email address of the first super admin. |
| `ADMIN_NAME`  | Build variable | No              | Their name. Defaults to `System Admin`. |

While testing, two more make every deploy start from empty data:

| Name              | Where          | Value                                                                          |
| ----------------- | -------------- | ------------------------------------------------------------------------------ |
| `RESET_ON_DEPLOY` | Build variable | `1` to delete all data on every deploy, except users holding a system role.    |
| `RESETS_ENABLED`  | Build variable | `1`. Without it `RESET_ON_DEPLOY` is ignored, so a reset takes both variables. |

See [Resetting data](#resetting-data) before setting them.

### Resetting data

With the variable `RESETS_ENABLED` = `1` on `ballot-api`, super admins, and anyone given the permission to clear data, get
reset forms that ask for a name to be typed back:

| Reset     | Where                      | Removes                                                                    | Keeps                                      |
| --------- | -------------------------- | -------------------------------------------------------------------------- | ------------------------------------------ |
| Election  | Election > Settings        | Votes, results, accreditations, nominations. The election is a draft again | Ballot, voter list, roles                  |
| Workspace | Workspace > Settings       | Elections, registry, imports                                               | The workspace, its people, roles, branding |
| System    | `/system/reset` in the app | Everything, including the audit log                                        | Users holding a system role                |

Ballot boxes and uploaded files go in the same request where possible; the five-minute cron deletes the rest.
Variables and build variables are separate, so the deploy reset has its own `RESETS_ENABLED`. Remove both kinds
before real voters are loaded.

### `ballot-web`

| Name                      | Where          | Required        | Value                                                                                |
| ------------------------- | -------------- | --------------- | ------------------------------------------------------------------------------------ |
| `VITE_TURNSTILE_SITE_KEY` | Build variable | Yes, for voters | Turnstile widget site key. Public: it ends up in the page.                           |
| `BALLOT_SSR`              | Build variable | No              | `1` to server-render. Leave unset for the static SPA.                                |
| `VITE_API_URL`            | Build variable | No              | Leave unset: the app calls `/api`. Only for an API on another host of the same site. |

The app has no runtime variables or secrets. Never put a secret in a `VITE_` variable.

### Turnstile

Create one widget under **Turnstile > Add widget** and list the hostname the app is served from (the
`workers.dev` host and any custom domain). Its site key goes to `ballot-web`, its secret key to `ballot-api`.

## 5. Create the default admin

Accounts are created by invitation, so a new database needs its first super admin:

1. On `ballot-api`, add the build variable `ADMIN_EMAIL` (and `ADMIN_NAME` if you like) under _Settings > Build >
   Build variables and secrets_.
2. Retry the build, or push to `main`. After the migrations, the deploy creates the account and makes it a super admin.
3. Open the app's `/sign-in` page, enter that address and follow the emailed link. If `EMAIL_DRIVER` is still `log`,
   the link is in the `ballot-api` logs (_Observability > Logs_).
4. Create the first workspace and give others access from **Who runs this**.

Every deploy makes sure that address is a super admin, so change or remove the variable before removing their
access in the app. Without `ADMIN_EMAIL`, the deploy adds the default accounts listed in
`apps/api/scripts/sample-data.ts` instead.

From a computer with Wrangler signed in, `pnpm admin:create --email you@example.org --name "Your Name" --remote`
does the same without a deploy.

## What happens on a push to `main`

1. Workers Builds clones the repository and installs dependencies with pnpm (the version comes from
   `packageManager` in the root `package.json`). The Wasm package and API client are committed, so no Rust is
   needed.
2. `ballot-api` (if `apps/api` or `packages` changed): pending migrations, the data reset if it is
   turned on, the default admin, then deploy.
3. `ballot-web` (if `apps/web` or `packages` changed): build, then deploy.

Build logs are under _Worker > Deployments > View build_. A failed migration stops the API build before the new
code is deployed.
