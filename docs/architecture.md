# Architecture

Ballot is split so the domain crate moves to Laravel Rust unchanged and the Cloudflare adapters are the only code
that knows where it runs.

```
apps/web ──(generated client)──▶ apps/api ──▶ packages/app (use cases, ports)
                                     │                 │
                                     │                 ▼
                                     └──▶ packages/adapters-cloudflare ──▶ packages/domain-wasm ──▶ packages/domain
                                           (D1, Durable Objects, R2, Queues)        (Rust, also used natively)
```

## Rules that keep it portable

- **One authority for permissions.** Every permission question goes through `AccessControl`
  (`packages/app/src/access`), which loads the user's relevant role assignments and asks the Rust `Authorizer`.
  Routes, jobs and the ballot box never check roles themselves.
- **Roles reach down for management, never for secrecy.** A workspace owner manages every election in the
  workspace but cannot see who voted; only `view_participation`, held directly on the election (umpires), can.
- **The contract is `packages/api-client/openapi.json`.** It is generated from the API's route definitions
  (`pnpm generate`) and committed; CI fails when it drifts. The app uses only the generated client.
- **Plain SQL.** Migrations in `apps/api/migrations` avoid SQLite-only features. Ids are UUIDv7 text, times are
  ISO-8601 UTC text, and every list endpoint is cursor-paginated (`limit`, `cursor`, `next_cursor`).
- **No rendering lock-in.** Routes load data with `clientLoader` and `clientAction` only, so the app runs as a
  static SPA or, built with `BALLOT_SSR=1`, as a server-rendering Worker.

## Sessions

Admins sign in with a one-time email link (15 minutes, 3 per hour). Opening the link shows a confirm button, so
mail scanners cannot use it up. The API sets an HttpOnly, `SameSite=Strict` session cookie; non-browser clients
send the same token as a bearer header. Every sign-in and sign-out is a hash-chained audit event.

## Parallel tracks

After milestone 1 the work splits into three tracks that touch separate folders. Shared files take one line each.

| Track                 | Milestones                                   | Owns                                                                                                                                                                                                | Shared files it adds a line to                                                                  |
| --------------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Admin and data        | 2 Workspaces and elections, 3 Voter registry | `routes/workspaces*`, `routes/elections*`, `routes/registry*` in the API; `app/routes/workspace/{elections,registry,roles,settings}` in the app; `packages/app/src/{workspaces,elections,registry}` | `apps/api/src/routes/index.ts`, `apps/api/src/queues.ts` (imports queue), new migrations        |
| Voting path           | 4 Accreditation, 5 Ballot box                | `packages/adapters-cloudflare/src/ballot-box.ts`, `packages/app/src/{accreditation,voting}`, voter-facing routes under `app/routes/vote/`                                                           | `apps/api/src/routes/index.ts`, `apps/api/src/queues.ts` (notifications queue), `app/routes.ts` |
| Results and app shell | 6 Results and verification                   | `packages/app/src/results`, public routes under `app/routes/results/`, `app/routes/workspace/audit.tsx`, `app/components/shell`                                                                     | `apps/api/src/routes/index.ts`, `app/routes.ts`                                                 |

Migrations are numbered by track to avoid clashes: admin and data uses `01xx`, voting path `02xx`, results `03xx`.

## Bindings

`apps/api/wrangler.jsonc` declares everything the MVP needs: `DB` (D1), `FILES` (R2), `IMPORTS` and
`NOTIFICATIONS` (Queues, with a dead-letter queue), and `BALLOT_BOX` (a SQLite Durable Object per election, a
stub until milestone 5). Secrets: `TURNSTILE_SECRET_KEY`, `EMAIL_API_KEY`, `SMS_API_KEY`.
