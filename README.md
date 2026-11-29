# scotri-ui

The chat frontend for the Scotri engine: a read-only investigation agent for ADF → Databricks →
Power BI / Fabric data platforms.

A minimal chat UI for the engine's API (`services/app/api.py`, reference `docs/api.md` in the Scotri engine repository).
React + Vite + TypeScript + Tailwind. No backend of its own: it only talks to the engine's HTTP API.

It is **white-label**: the product name and logo a deployment shows come from its environment
(from the engine's profile, or the optional `SCOTRI_UI_APP_NAME` and `SCOTRI_UI_LOGO_URL`; see "Branding"), so
one image serves any client.

## Running it

1. Start the engine's API server (from your engine checkout's `services` folder) in dev-auth mode. The
   variables are listed in `services/.env.example`:

   ```bash
   cd <engine checkout>/services
   export SCOTRI_AUTH_MODE=dev   # or set in services/.env
   .venv/bin/uvicorn app.api:app --host 127.0.0.1 --port 8000
   ```

2. Copy `.env.local.example` to `.env.local` and fill in `VITE_DEV_AUTH_TOKEN` with the
   `SCOTRI_DEV_AUTH_TOKEN` value from the running server's `.env`.

3. Install and start the dev server:

   ```bash
   npm install
   npm run dev
   ```

   Open the printed `http://localhost:5173` URL. The dev server proxies `/v1/*`, `/health`, `/admin` and `/brand` to `VITE_API_BASE_URL` (default `http://127.0.0.1:8000`) so the browser never talks to the
   API cross-origin: the engine's `api.py` has no CORS middleware, by design, since it expects a
   trusted server-side or same-origin caller, not arbitrary browser origins.

If you don't have a token yet, the app opens a settings dialog on first load asking you to
paste one; in dev mode it is kept in memory only, so a reload asks again (or re-reads `.env.local`).

## What it can do

### Asking and following a run

- One box for everything → `POST /v1/chat`: a question, a requirement, or a Jira ticket key
  (`PROJ-2041`, or several, or a browse link). The server reads up to three keys from Jira before the
  run starts and checks whether someone else is already on them (the agent then asks whether to go
  ahead); the composer shows "Will read PROJ-2041 from Jira" when it sees a key
  (`src/ticketKeys.ts`, the server's rule). Older ticket turns, sent through `POST /v1/engagements`
  before there was one box, still open, retry and cancel through that endpoint.
- **Streaming.** The answer arrives over Server-Sent Events (`GET .../{job_id}/stream`, `streamJob` in
  `src/api/scotriClient.ts`): the text as it is written, each tool step, and the place in line. A dropped
  stream reconnects (up to five times, with backoff), resuming from the last event id so nothing is
  shown twice. Polling the matching `GET .../{job_id}` endpoint every 1.5 s (backing off on transient
  errors, to at most 15 s) is the fallback when the stream can't be opened (an older server), keeps
  failing, or ends without the finished job. That is faster than the 5–15 s the API docs suggest for
  polling clients because here it only covers a lost stream, for jobs that are still running. The
  finished answer is rendered as Markdown.
- **Effort picker.** The composer's effort control (Low … Max, `src/effort.ts`) sets how much work the run
  may do; the last pick is remembered, and a turn that names none runs at the server's default.
- **Attachments.** Attach files with the paperclip, by drag and drop, or by pasting (`POST /v1/uploads`,
  multipart). Up to **10 files, 10 MB each**; credential containers (key and certificate files) are
  refused. The limits are checked in the browser first (`src/uploadLimits.ts`). Files a run writes are listed
  beside its answer, with a viewer and downloads.
- **Mermaid diagrams.** A ` ```mermaid ` block in an answer is drawn as a diagram (Mermaid loads only when
  one appears), with a full-screen viewer and PNG export. It renders with `securityLevel: "strict"`.
- **Questions.** When the agent asks clarifying questions (` ```scotri-question ` blocks, parsed by
  `src/components/questions.ts` with the server's own rules), they show as cards; the picked answers
  go back as the follow-up.
- **Stop** appears on a running turn (`POST /v1/chat/{id}/cancel`); the turn ends as "Stopped" and
  can be retried. A failed or stopped latest turn also gets a **Retry** button.
- When Scotri is busy (all run slots taken) a new message waits in line:
  the turn says "Scotri is busy — you're #N in line" with a **Cancel** button, and starts on its own when
  a slot frees up, showing progress as usual. A message the server refuses (too many of yours already
  waiting, or a full queue), or one cancelled while waiting (by you, an admin, or after waiting too
  long), stays in the thread as **Not started** with the reason and a **Send again** button.
- A follow-up resumes the agent's session from the latest *completed* chat turn. If the previous turn
  didn't finish, or the server has no session to resume, a notice on the new turn says the earlier
  context wasn't carried over.

### Conversations, versions and history

- Each conversation has its own URL, `/c/<id>`, so it can be bookmarked and survives a reload. Once the
  server holds the conversation (every new one, and older ones after a one-time migration), the link opens
  on any device for its owner and for history admins; "Share → Copy link to conversation" copies it. A
  `/c/<job id>` link (older bookmarks, or a job id copied from a turn) still opens in a browser with no local
  history: it rebuilds a one-turn conversation from the server if the job is still there.
- **Server history.** The left sidebar merges what this browser holds (`localStorage`, one history per
  signed-in account, at most 50 conversations, saved after a 1 s pause and when the page is hidden) with
  the server's `GET /v1/history`, so past conversations from another device show up too. Local
  history is wiped on sign-out. Pin, unread marks and **Rename** (the agent names a conversation after
  its first turn; a name you give wins) sit in each row's menu.
- **Versions and branches.** Edit a message to send it again as a new *version*: the thread is a tree, and
  the versions of a message can be flipped through. **Regenerate** reruns the last answer as a new version,
  and **Compare versions** puts two side by side. Linking straight to an older branch is not built yet
  (`OPEN_ITEMS.md` #1).
- **Export** a conversation from the top bar as Markdown, Word (`.doc`) or PDF (the browser's print).
- **Command palette** (Ctrl/Cmd+K): search conversations and run actions. `?` lists every shortcut.
- **Saved templates**: "Save as template" under a sent message (or the star in the message box) keeps a prompt with `{placeholders}`; type `/` in an empty box to insert one, then Tab between its placeholders. Kept in this browser (`scotri.templates`, wiped at sign-out) with JSON export and import under Ctrl/Cmd+K → Manage templates.
- **Background.** The empty state has a quiet animated background (paused when the tab is hidden, grey when
  the API is down); its motion and time-of-day palette are set in Settings.
- Collapsible sidebar: a thin rail when collapsed (Ctrl/Cmd+B, arrow keys, hover to peek).

### Reviews, feedback and admin

- Verdict reviews, **Assigned to me**, **My usage**, **Learnings** and the **Feedback** page and dialog
  (report a problem or an idea about the product) — see Roles below.
- An **Admin** link sits in the **sidebar** for anyone holding an admin role. The app asks
  `GET /v1/admin/me` once it has a token and shows the link only when `is_admin` is true. It opens
  the engine's own admin panel (`/admin`: health, every caller's engagements, logs, caller apps, audit)
  on the same origin: the dev server and the container's nginx both forward `/admin` untouched (the
  API sends the panel's own headers and CSP). The panel is the engine's alone and signs in by itself
  (the same session cookie); this app hands it nothing but the address. Hiding the
  link is only UX: every admin route checks the role itself. To see it locally, set
  `SCOTRI_DEV_PRINCIPAL_ROLES=scotri.admin` and `ADMIN_ROLES=scotri.admin` in the engine's `services/.env`
  and restart it.

## Auth

Production sign-in is the **engine's own username and password** (`src/auth/LocalAuthProvider.tsx`). Nothing
here talks to Microsoft. The API sets an **HttpOnly, same-origin session cookie** at `POST /v1/auth/login`, so
the app never holds a token: "signed in" means `GET /v1/me` answers, and every call just sends the cookie
(no `Authorization` header). The admin panel (`/admin`), the platform map and the developer portal share the same session.

- **`/login`** (`LoginPage`): username and password (password managers work), show/hide, a Caps Lock warning,
  "Keep me signed in on this device" (off by default), and refusals read out in an `aria-live` region
  (wrong username or password, too many attempts, disabled account). A signed-out visit to any address
  goes to `/login?returnTo=<that address>`; `safeReturnTo` (`src/auth/returnTo.ts`) only restores in-app paths, hash included.
- **`/set-password#token=…`** (`SetPasswordPage`): the one-time link an admin hands out. A live checklist
  (length, not a common password, both match); the token is read from the fragment and taken out of the address bar;
  an expired or used link says so. On success the person is signed in.
- **Forced change of password** when `/v1/me` says `must_change_password`: nothing else shows until a new one is set.
- **Session expiry**: one handler in `src/api/scotriClient.ts` `send()` takes a 401 whose reason is `session_missing`,
  `session_expired` or `session_revoked`, opens a **sign-in overlay over the current page** (the draft, open conversation and
  scroll position stay) and **retries the call** once the person is back in. Streaming and the platform map use the cookie the same way.
  A run keeps going on the server while the session is gone.
- **Account**: the sidebar account menu (name, role badge, Change password, Sign out, Sign out everywhere) and Settings → Account (change password).
  A `BroadcastChannel("scotri-auth")` carries sign-in and sign-out to every open tab.
- Why a request was refused shows its API reason code and correlation id (`src/auth/signin-diagnostics.ts`), never a password.

Which sign-in a deployment uses is read at start-up from `/config.json` (`src/auth/config.ts`), which the container
writes from its environment, so one image serves any environment. The container's settings:

| Container setting | Meaning |
|---|---|
| `SCOTRI_API_URL` | **required**: where nginx forwards `/v1` (including `/v1/auth`), `/health`, `/admin` and `/brand/logo`, scheme and host only (a trailing `/` is dropped; a path, or no value, stops the container at start) |
| `SCOTRI_UI_AUTH_MODE` | `local` (the default when unset) or `dev`; leave it unset for any real deployment |
| `SCOTRI_UI_APP_NAME` | optional override of the product name (see "Branding"); unset means the engine's display name |
| `SCOTRI_UI_LOGO_URL` | optional override of the logo (see "Branding"); unset means the engine's logo, else the Scotri mark |
| `NGINX_ENTRYPOINT_LOCAL_RESOLVERS` | `1` in the image: nginx uses the container's DNS resolver, so the API's address is looked up per request |

Without `/config.json` (local `npm run dev`), `VITE_AUTH_MODE` applies (listed in `.env.local.example`), and
**dev auth is the default under the dev server**; a production build without a valid mode means `local`
(the old `msal` value is no longer recognised).

**Dev auth** is a single shared Bearer token (`VITE_DEV_AUTH_TOKEN`), matching the engine's `SCOTRI_AUTH_MODE=dev` bypass. It is
not real authentication and must never be pointed at anything other than a local/test deployment running in that mode. A
production build ignores `VITE_DEV_AUTH_TOKEN`.

**To try local sign-in against a dev server**, start the engine with `SCOTRI_AUTH_MODE=local`, set `VITE_AUTH_MODE=local`
in `.env.local`, and create the first admin with the engine's ops command `user-create`. The API checks the request's
`Origin` against its `CHAT_UI_URL`, and its cookie is `Secure` unless `SESSION_COOKIE_SECURE=false` (local http only).

## Branding

The product name and logo belong to the deployment, not the build, and normally need no UI setting at all:
the UI reads them from the engine's public `GET /v1/auth/config` (`display_name`, `logo_url`), which serves the
profile's `client.display_name` and logo. State them once, in the engine's profile.

The two settings below are **optional overrides**, for a UI that should show something other than the engine's
values. Each one that is set wins over the engine's value; each one that is unset comes from the engine. If the
engine doesn't answer within 1.5 s, or has no logo, the UI shows Scotri and the Scotri mark rather than wait:

| Setting | Effect |
|---|---|
| `SCOTRI_UI_APP_NAME` | The name shown everywhere the UI says what it is: the tab title, the sidebar and sign-in header, the empty state, prompts, tooltips, `aria` labels, notifications and exports. Trimmed, one line, at most 60 characters; empty or unset means the engine's display name. |
| `SCOTRI_UI_LOGO_URL` | An image shown in place of the Scotri mark (sidebar, sign-in, empty state, the faint watermark) and as the tab icon. Either a path on the UI's own origin, such as `/brand/logo` (nginx forwards that to the engine, which serves the logo set in its client profile), or an `https://` address; the UI's CSP only allows images from its own origin, `data:` and `blob:`, so a third-party host needs `img-src` widened in `deploy/security-headers.conf`. Anything else (no scheme, `data:`, `javascript:`) is ignored. Unset means the engine's logo (`/brand/logo` when its profile has one), else the Scotri mark. |

```bash
docker run -p 8080:8080 \
  -e SCOTRI_API_URL=http://<api-host> \
  -e SCOTRI_UI_APP_NAME="Contoso Data Desk" \
  -e SCOTRI_UI_LOGO_URL=/brand/logo \
  scotri-ui
```

To try it under `npm run dev`, create `public/config.json` (git-ignored) with `{"appName": "Contoso Data Desk", "logoUrl": "/brand/logo"}`, plus `"authMode": "dev"`, and reload.

`deploy/40-scotri-config.sh` writes both into `/config.json` (`appName`, `logoUrl`). Before the first render,
`src/auth/config.ts` reads that file and, for whatever it leaves unset, the engine's `/v1/auth/config`; `src/main.tsx`
applies the result (`src/brand.ts`), so no component ever shows the default name first.
UI copy takes the name from `PRODUCT` in `src/brand.ts` (use it at render time, never in a module-level
constant). The brand itself (mark, colours, type, motion) is described in `docs/brand/README.md`.
What stays whatever the name: the copyright header, `LICENSE`, `NOTICE` and the generator meta tag
(`NOTICE`, `AGENTS.md`).

## Roles

What a person sees follows the engine's `GET /v1/me` (`src/auth/capabilities.ts`): a **developer** (or admin)
gets each run's tool steps, verdict reviews, **Assigned to me** (`/assigned`: verdicts an admin asked them
to check), **My usage** (`/usage`: what their runs cost) and **Learnings** (`/learnings`; a **Team** tab
for people with a learnings-reader role); a **business user** gets prompts and their own answers and files
only; everyone can send **Feedback** (`/feedback`); an **admin** also gets the admin panel link, and anyone with the feedback-triage capability can handle
the feedback people send. Hiding a control is only UX: the engine enforces each capability on its own route. Against an engine
older than roles (no `/v1/me`), everything shows as before.

## Tests

```bash
npm test
```

Unit tests run in CI before the build. They are Vitest tests next to the code (`*.test.ts`, `*.test.tsx`):
pure logic, plus hook tests that run in jsdom with React Testing Library (`useHistoryStore`,
`usePendingPolls`, `useServerHistory`, `useHiddenIds`; a file opts in with `// @vitest-environment jsdom`). Polling and reconnecting are
tested with fake timers. One suite, `src/api/streaming.contract.test.ts`, checks the live-stream
endpoint against a running Scotri API and is skipped unless pointed at one. In CI it runs on every push and pull
request once the repository variables `SCOTRI_CONTRACT_URL` and `SCOTRI_CONTRACT_JOB` and the secret `SCOTRI_CONTRACT_TOKEN` are set. It only reads a finished job, so it
costs no model credit; use a throwaway API (a copy of `history.db`, a dev token), not a shared one:

```bash
SCOTRI_CONTRACT_URL=http://127.0.0.1:8101 \
SCOTRI_CONTRACT_TOKEN=<dev token> \
SCOTRI_CONTRACT_JOB=<finished job id> \
npm test
```

CI also runs `oxlint --deny-warnings`, a guard that fails the build if `VITE_DEV_AUTH_TOKEN` appears anywhere in `dist/`, `npm audit --omit=dev --audit-level=high`, the type check and build,
and a **bundle size budget**: `npm run check:bundle` (after `npm run build`) fails when the main entry
chunk, `dist/assets/index-*.js`, is over 600 KB uncompressed. It is about 180 KB today; the heavy libraries
(Mermaid) is loaded on demand.

## What's intentionally not here

- No link to a particular branch of a conversation (`OPEN_ITEMS.md` #1).
- No offline use: Scotri must be reachable. The history kept in the browser is only a cache and a fast start.

## Container (Azure Container Apps)

`Dockerfile` builds the app with Node and serves `dist/` from an unprivileged nginx on port 8080
(`deploy/nginx.conf.template`). nginx also forwards `/v1`, `/health` and `/admin` to
the Scotri API named by `SCOTRI_API_URL` (required, scheme and host only, e.g.
`https://<api-app>.internal.<environment domain>` inside the Container Apps environment), so the browser stays on one origin and the API needs no CORS. Any other
path that isn't a file (`/c/<id>`, `/learnings`) gets `index.html`. A production build calls the API
same-origin by default; `VITE_API_BASE_URL` at build time still overrides it. `.env.local` is kept
out of the image, so no dev token is baked into the bundle. nginx looks the API's address up per
request, so the UI starts (and recovers) even while the API isn't there yet. The container's settings are
in the Auth table above.

```bash
docker build -t scotri-ui .
docker run -p 8080:8080 -e SCOTRI_API_URL=http://<api-host> scotri-ui
```

`/platform-map` is not forwarded: it is a route of this app (`src/PlatformMapRoute.tsx`). It signs in like the rest of the app, fetches `GET /v1/platform-map` and writes the page into the document, so the map's own `#lineage/...` and `#inventory/...` addresses work. The full address, hash included, is carried through the login page's `returnTo` (`src/auth/returnTo.ts`). The map's code arrives as an inline `<script>`, which this origin's CSP refuses, so `src/platformMapHtml.ts` runs it from a `blob:` URL and swaps its Google Fonts link for `/fonts/fonts.css`; nginx's `/platform-map` location is the one place `script-src` allows `blob:`.
