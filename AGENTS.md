# hnapi agent notes

## Stack & conventions

- Cloudflare Worker. Use `cf` (project devDependency) for dev/build/deploy and Cloudflare tasks. Never add Wrangler config or dependencies.
- JS only (ESM). Types live in JSDoc/TSDoc comments, checked with `tsc --noEmit` (`allowJs` + `checkJs`).
- `cloudflare.config.ts` is the only TS file; `cf` requires a TS config file. Keep it minimal.
- Runtime deps: `hono` (routing for gateway + inner API apps), `he`. No `moment`: `src/timeAgo.js` reproduces `moment(timeMs).fromNow()` English output (verified against moment on 50k+ cases before removing it).
- Relative imports include `.js`. Keep code/comments short.
- README stays short and human-facing; technical details belong here.

## Commands

- `npm run typecheck` — `tsc --noEmit` checks JSDoc types in `src/**/*.js`.
- `npm test` — Vitest, deterministic: stubbed `fetch`, fake timers, fixture files; no network.
- `npm run check` — typecheck + tests.
- `npm run dev` — `cf dev` (Vite plugin + workerd; accepts `--port`/`--host`).
- `npm run build` — `cf build` (Build Output in `.cloudflare/output`).
- `npm run deploy:dry` — `cf deploy --dry-run` (no auth/API calls; validates build).
- `npm run deploy` — `cf deploy` (needs `cf auth login` or `CLOUDFLARE_API_TOKEN`).
- Local scheduled-handler test (while `cf dev` runs): `curl "http://127.0.0.1:<port>/cdn-cgi/local/scheduled?format=json"`. Cold warm takes ~2 min (hits live HN).
- Other Cloudflare tasks: `cf cli search "<task>"`, `cf docs search "<query>"`, `cf schema <command>`, `cf <group> --help`.
- Docs: <https://developers.cloudflare.com/cf/>, config <https://developers.cloudflare.com/cf/projects/cloudflare-config/>, projects/deploy <https://developers.cloudflare.com/cf/projects/>.

## Architecture

- One Worker, two entrypoints (`src/index.js`), both routed with Hono 5:
  - default gateway (uncached, `src/gateway.js`): method/path routes, CORS/OPTIONS middleware, robots/favicon, Express-style 404s; canonicalizes the URL to an internal path; strips query params and caller headers; calls `ctx.exports.Api.fetch`.
  - `Api` (cached via Workers Cache, `src/api.js`): handles canonical paths `/root`, `/feed/{news|newest|ask|show|jobs|best}[/{page}]`, `/item/:id`.
- Keep exact Express-compatible headers by returning explicit `Response` objects; do not swap in Hono's default `cors()`/not-found output (headers/body differ from legacy API).
- Cache setup in `cloudflare.config.ts`: `worker.cache = { enabled: true, crossVersionCache: true }`; `exports.default = exports.worker({ cache: { enabled: false } })`; `exports.Api = exports.worker({ cache: { enabled: true } })`.
- Cache header: `public, max-age=900, s-maxage=450` (`src/constants.js`). Upstream errors use `no-store`; missing-item errors are cacheable like before. No `stale-while-revalidate`: Workers Cache does not serve stale responses that include `s-maxage` (it implies `proxy-revalidate`), so the directive is a no-op alongside it.
- No KV/D1/Redis/helper process. Workers Cache handles caching and request collapsing. A Cron Trigger (`*/5 * * * *` in `cloudflare.config.ts`, `src/warm.js`) prefills/refreshes the cache through cached `ctx.exports.Api.fetch` calls: all 6 feeds pages 1–2, then `/item/:id` trees for `news` pages 1–2. Steady-state runs are cache hits or inline refreshes.
- No HTML scraping. `/shownew`, `/active`, `/noobstories`, `/newcomments` are intentionally unsupported (HN Firebase API doesn't provide them; legacy endpoints scraped `news.ycombinator.com` HTML, and HN returns 419 to Workers egress anyway).
- Item warming is intentionally limited to `news` pages 1–2 (`WARMED_ITEM_FEEDS`): each stale refresh re-fetches full comment trees over Firebase REST (one subrequest per comment), so widening it multiplies HN load. Cron duration limit is 15 min; cold warm measured ~2 min locally.
- HN data via Firebase REST `https://hacker-news.firebaseio.com/v0`: list endpoints + `/item/:id.json`; recursive comment/poll expansion in `src/hn.js`. Each comment is one subrequest.
- Upstream `fetch()` sets `cf: { cacheTtl: 60, cacheEverything: true }` so repeat HN item fetches between Worker-cache misses are absorbed by Cloudflare's edge cache (HN sends `Cache-Control: no-cache`; 60s keeps scores/comments fresh enough).
- Subrequest fan-out is bounded (`src/limit.js`): `fetchStories` and `expandItem` use a 16-way limiter; the warmer runs feeds at 12-way and item trees at 6-way concurrency. The warmer was fully serial before (one long cron invocation).
- Firebase RTDB WebSocket (`wss://hacker-news.firebaseio.com/.ws?v=5`, wire protocol `g` one-shot gets over a single connection) was benchmarked and rejected: Workers cannot reuse an I/O object (WebSocket) across requests, so each request pays a ~450ms handshake; in workerd it was no faster than REST (small item 2.1–2.9s vs 1.6–2.3s; 1,334-comment thread 6.8–7.5s vs 5.5–6.6s). Stick with REST.

## API compatibility invariants

- Preserve JSON field order, shapes, types and relative-time strings.
- Feeds: 30 items per page; `page` parsed with `parseInt` then clamped 1..10; `news2` ignores `page` and maps to `/feed/news/2`.
- Feed formatting: `type: story -> link`; jobs null `points`/`user`; Ask detection (`type` story + local url + title `/^ask/i`) applies to feeds only, not `/item/:id`.
- `/item/:id`: polls only when `type == poll`; comment levels start at 0; missing children filtered; `comments_count` counts remaining nodes; deleted content is `[deleted]`; `deleted`/`dead` omitted from JSON when undefined.
- Errors: missing item -> status 200 `{"error":"Item <id> not found"}`; upstream failure -> status 200 `{"error":"..."}` with `no-store`.
- CORS `*` on all responses; OPTIONS 204 with Express cors headers; unknown paths/methods/trailing slashes -> Express-style 404 HTML (`Cannot GET /path`); `/item/0001` preserves the raw id string.
- `/` metadata: `name: "hnapi"`, stable fields + `runtime: "cloudflare-workers"`, pretty 4-space JSON; no Node `process`/`memory`. `documentation_url` points to the new repo README API section (`https://github.com/cheeaun/hnapi#api`); API docs are written inline in README (the new repo has no wiki).

## Tests / fixtures

- `test/fixtures/item1.raw.json` + `item1.expected.json` — recursive item tree exact output.
- `test/timeAgo.test.js` — threshold table, calendar month clamping, leap years, future, invalid.
- `test/warm.test.js` — scheduled warmer path order/dedupe and error handling (mocked `ctx.exports`).
- Preserve determinism: no live network in tests; freeze timers for time-sensitive expectations.

## Deploy / migration runbook

- Repo: `https://github.com/cheeaun/hnapi` (public). Worker: `hnapi`, live at `https://hnapi.cheeaun.workers.dev`.
- **Auto-deploy**: Workers Builds is connected to GitHub `cheeaun/hnapi` branch `main` (build command empty, deploy command `npx cf deploy`, build caching on, previews off, build token `59028a62-b647-4a0f-b40b-82822451dc4d`). Pushes to `main` deploy automatically. Inspect with `cf builds workers get <worker_tag>`, `cf builds list --worker <worker_tag>`, `cf builds logs <build_uuid>`. Worker tag: `53c0c58897a345538423f5cd65ada931`.
- Manual deploy: `npm run deploy` -> Worker `hnapi` (`cf` runs build + deploy; no secrets/bindings needed).
- Cut over the production hostname: remove old DNS record/route to legacy host, then either add `domains: ['<PROD_HOST>']` under `worker` in `cloudflare.config.ts` and push (or deploy), or attach the custom domain in the Cloudflare dashboard. Cloudflare creates DNS + certificate.
- Delete old hosting apps and old DNS records; old legacy hostnames are intentionally retired.
- Useful cf commands: `cf workers list`, `cf workers deployments list --worker hnapi`, `cf dns records list`, `cf dns records delete`, `cf cache purge`, `cf rulesets` (WAF/rate limiting). Use `--help` / `cf schema` for exact args.

## Spam controls (Cloudflare zone)

- Worker already prevents cache busting: unknown query params ignored; `news2` and `?page=2` share a cache entry; unknown paths/methods never reach cached `Api`; `Authorization`/`Cookie` headers stripped before inner fetch.
- Zone rules (dashboard or `cf rulesets`):
  - Block methods other than GET/HEAD/OPTIONS: `not http.request.method in {"GET" "HEAD" "OPTIONS"}`.
  - Block unknown paths with allowlist regex: `^(?:/|/favicon\.ico|/robots\.txt|/news|/news2|/newest|/show|/ask|/jobs|/best|/item/[0-9]+)$`.
  - Per-IP rate limit (e.g. 60 req / 10 s; Free plan includes 1 rule with a 10 s period); consider a tighter limit for `/item/`.
  - Bot Fight Mode optional; test third-party non-browser API clients before enabling.
- Limits: Workers Paid ($5/mo) gives 10,000 subrequests/request and 10M requests/month; Free gives 50 subrequests (threads >~45 comments break) and 100k requests/day. Cache hits are still billed as requests.

## Gotchas

- Do not add `wrangler.jsonc`/`wrangler.toml`; with `cf` those trigger migration behavior instead of using `cloudflare.config.ts`.
- Vite plugin v2 always writes `.cloudflare/output`; generated `.cloudflare/types` is gitignored.
- `vite.config.js` sets `server.cors: false` so Vite's dev server doesn't intercept OPTIONS or add `Vary: Origin`; keep it to match Worker headers locally.
- `timeAgo` uses UTC calendar math (Worker runtime is UTC); tests pass regardless of host timezone.
- Auto-deploy is configured via Workers Builds (GitHub repo connected); pushes to `main` deploy automatically.
- Never run `npm run deploy` manually without explicit user request; pushing to `main` (or `deploy:dry` for checks) is the normal path.
