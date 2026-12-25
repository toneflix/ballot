# Architecture

Toneflix Ballot is split so the domain crate moves to Laravel Rust unchanged and the Cloudflare adapters are the only code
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
- **Roles are collections of permissions.** `role_assignments` gives a person one of three things on the system, a
  workspace or an election: a built-in role, a custom role, or a single permission. Built-in roles are fixed in
  `packages/domain/src/rbac/role.rs`; custom roles live in `custom_roles` and belong to one workspace or are shared
  by all. A new permission goes in `permission.rs` and `packages/app/src/access/rbac.ts`, and super admins hold it
  automatically.
- **Roles reach down for management, never for secrecy.** Super admins control every workspace and election, and a
  workspace owner every election in the workspace. Umpire duties, `view_participation` (who voted) and
  `sign_result`, count only when held directly on the election.
- **Nobody gives more than they have.** Giving access, or saving a custom role, needs every permission in it to be
  one the person holds there or could assign through a built-in role.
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

## Election stages

- An election moves forward through draft, nominations, accreditation and voting. Managers with
  `open_close_election` open each stage from the election page and may skip one. It never moves back.
- `StageChecks` decides what a stage still needs. Accreditation needs a voter list and closed nominations, if they
  were set up. Voting also needs a candidate for every office, two umpires and a closing time still ahead.
- The five-minute cron opens voting at the election's opening time when it has left draft and passes the same
  checks. An election that isn't ready is looked at again on the next run. Drafts are never opened by the cron.
- `ElectionStageMover` makes every move, by hand or on schedule, and writes one audit event for each.

## Public election links

- Every election has a unique `slug`, made from its title when it is created. It stays the same when the title
  changes, so shared links keep working. When two elections share a title, the later one ends with part of its id.
- Everything under `/public/elections/{election}`, and so `/vote/...` and `/results/...` in the app, takes the id or
  the slug. `resolveElection` turns either into the id before a route runs. Links the system shares use the slug.

## Results and verification

- Each ballot is a leaf: `sha256("ballot-leaf\n" + canonical JSON {id, choices})`. Receipts (`XXXX-XXXX-XXXX`,
  60 random bits) are stored only as `sha256("ballot-receipt\n" + code)`, in a separate set with no link to a
  ballot. Both sets form RFC 6962 Merkle trees over sorted leaves.
- While voting is open, a cron (every 5 minutes) signs an interim commitment per election: sequence, ballot count
  and, when the election's `results_visibility` is `live`, the tallies. Interim commitments carry no roots, so
  they cannot be used to date ballots. At close the ballot box seals, recounts from the ballots, and signs the
  final commitment with both roots. A recount that disagrees with the running tallies stops the close.
- Commitments are signed with Ed25519. The per-election key is
  `HMAC-SHA256(RESULT_SIGNING_KEY, "ballot-election-key\n" + election id)`; its public half is on the ballot log and commitments pages.
- Two umpires sign the final ballot root before results show as official. The public pages let anyone download
  the ballot log and receipt set and recheck signatures, leaves, roots and the recount in the browser with
  `ResultVerifier`, which runs the same Rust code compiled to Wasm, or check one receipt with an inclusion proof.
- Results pages are public and work as a static SPA. Built with `BALLOT_SSR=1`, `app/routes.ts` swaps in the
  `*.ssr.tsx` wrappers, which add a server loader around the same module.
- Workspace branding (preset or custom accent, logo up to 1 MB) applies to voter pages and results, and later to
  voter emails;
  the admin app and the "Powered by Toneflix Ballot" footer keep the Toneflix Ballot logo. Logos are served with a sandbox CSP.

## Mock elections and resets

- A mock election (`elections.mock`) runs through the same code as a real one, with simulated voters whose ballots
  are filled in at random. `RunMockElection` is the only use case that votes on someone's behalf and it refuses
  elections without the flag. Mock voters carry `members.mock_election_id`, which keeps them out of the registry and
  every other voter list. A mock can copy the offices and candidates of a real election, without photos, voters or
  settings. Public and admin pages label the election as a mock.
- Resets go through `ResetPolicy`: the deployment must set `RESETS_ENABLED` and the user must hold `reset_data`, which
  super admins do. System custom roles survive a system reset, since the people holding them do.
  `ResetSql` holds the statements for the API and for the reset on deploy. Each reset queues the ballot boxes and
  files it orphans in `storage_cleanups`, in the same transaction, and the five-minute cron empties the queue.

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
`NOTIFICATIONS` (Queues, with a dead-letter queue), and `BALLOT_BOX` (a SQLite Durable Object per election that
holds the ballots and the results desk). Secrets: `TURNSTILE_SECRET_KEY`, `EMAIL_API_KEY`, `SMS_API_KEY`, `RESULT_SIGNING_KEY`.

## Member imports

An upload is stored in R2 and waits in `mapping` with a preview and a suggested column mapping. Saving the
mapping moves it to `staging`, and the `IMPORTS` queue checks the file in batches of up to 500 rows (fewer for
wide files): the domain core cleans each row, and `RowClassifier` sorts it into new, update, duplicate or
invalid. Each batch moves a cursor on the job inside the same D1 transaction that writes it, so a redelivered
or stale message does nothing; the next batch is queued before the cursor moves. Editing a row in review
checks the whole file again the same way. Committing runs the same batched loop to write members, merge
duplicates into the first row of their group and fill the voter list, with set-based SQL only.
