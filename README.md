# Toneflix Ballot

A secure voting system: approved voter lists, accreditation, anonymous ballots and verifiable live results.

## Layout

| Path                           | What it is                                                                   |
| ------------------------------ | ---------------------------------------------------------------------------- |
| `packages/domain`              | Rust domain core: RBAC authorizer, audit hash chain. Pure, no I/O.           |
| `packages/domain-wasm`         | WebAssembly bindings for the domain core. `pkg/` is generated and committed. |
| `packages/app`                 | Use cases and ports (TypeScript). Depends on nothing platform-specific.      |
| `packages/adapters-cloudflare` | D1 repositories, the ballot box Durable Object, the Wasm authorizer.         |
| `packages/api-client`          | `openapi.json` (the contract) and the client generated from it.              |
| `apps/api`                     | The API Worker (Hono + OpenAPI).                                             |
| `apps/web`                     | The app (React Router on Vite). SPA by default, SSR as a build switch.       |

See [docs/architecture.md](docs/architecture.md) for how the pieces fit and who owns what.

## Requirements

Node 22.22+, pnpm 10, Rust 1.97 (`rust-toolchain.toml`), and `wasm-bindgen-cli` 0.2.130 to rebuild the Wasm package.

## Local development

```sh
pnpm install
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm db:migrate          # local D1
pnpm db:seed             # sample workspaces, elections and one user per role
pnpm dev:api             # http://localhost:8787
pnpm dev:web             # http://localhost:3000, proxies /api to the API
```

Sign in at http://localhost:3000/sign-in with a seeded address such as `admin@ballot.test`. Email is not sent
while building: the sign-in link is printed in the API's terminal.

## Checks

```sh
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
pnpm lint && pnpm typecheck && pnpm test
pnpm build:domain && pnpm generate   # regenerate Wasm, contract and client; CI fails if they drift
pnpm screenshots milestone-1         # desktop and mobile screenshots into docs/screenshots/
pnpm screenshots:results milestone-6 # results, branding and audit screens from a fresh local database
```

`screenshots:results` resets the local D1 and Durable Object state, opens the sample exco election and casts
sample ballots through `apps/api/scripts/fixture-worker.ts`. That worker adds one development-only route to the
API and is never deployed.

## Deploying

Both Workers deploy from the Cloudflare dashboard (Workers Builds) or with `wrangler deploy`. No account ids are
committed: Wrangler provisions D1, R2 and Queues on the first deploy.

- **API** (`apps/api`): `pnpm --filter @ballot/api deploy`, then `wrangler d1 migrations apply DB --remote`.
  Set `APP_URL` to the app's URL, and the secret `RESULT_SIGNING_KEY` (at least 32 random bytes, for example
  `openssl rand -hex 32 | wrangler secret put RESULT_SIGNING_KEY`). Each election's signing key is derived from
  it, so changing it later breaks the check of results already published.
- **App** (`apps/web`): `pnpm --filter @ballot/web deploy` ships a static SPA. `deploy:ssr` ships the same app as
  a server-rendering Worker instead. Nothing in the code changes between the two.
- The session cookie is `SameSite=Strict`, so the app and API must be on the same site. Either add a route
  `<app domain>/api/*` to the `ballot-api` Worker (the API answers under `/api` too), or serve the API from a
  subdomain of the app's domain and build the app with `VITE_API_URL=https://api.<domain>`.

### Voter notifications and the bot check

- Codes, sign-in links and nomination notices go through swappable drivers. `EMAIL_DRIVER` is `log` or `resend`;
  `SMS_DRIVER` is `log`, `kudisms` or `africastalking`. The `log` drivers only print to the Worker log, which is
  the default and what tests use. Set `EMAIL_FROM`, `SMS_SENDER_ID` and (for Africa's Talking)
  `AFRICASTALKING_USERNAME` as vars, and `EMAIL_API_KEY` and `SMS_API_KEY` as secrets.
- `NOTIFICATIONS_MODE=queue` sends through the notifications queue with retries; `inline` sends during the request.
- Voter pages use Cloudflare Turnstile. Set `TURNSTILE_SECRET_KEY` on the API and build the app with
  `VITE_TURNSTILE_SITE_KEY`. Outside development and test the API refuses code requests without a valid token.
- `node scripts/voting-screenshots.mjs <folder>` captures the voter, umpire and nominations screens with sample
  data in its own local state.
