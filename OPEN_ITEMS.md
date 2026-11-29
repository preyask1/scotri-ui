# Open items

Feature requests and known gaps for the Scotri UI, each with its state. Dates are when a state was last
confirmed. "Engine" means the Scotri API this UI talks to.

## Open

### 1. Link to a branch
A conversation link always opens on the newest branch, so a thread can't be shared at an older version
of a message. Idea: a **Copy link to this branch** item in the share menu (only when the thread has
branches), giving `/c/<server conversation id>?branch=<job id of the branch's last turn>`; opening it
shows that branch. Needs `branchLink`, `hasBranches` and `linkedBranch` in `src/history/branches.ts`, and
`?branch=` read once in `App.tsx` before the address is canonicalized.

It changes URL handling in `App.tsx` (the job-store fallback, the root error boundary, hidden ids), so
write a component test for the deep link first, to catch a broken link or a `replaceState` loop. Only the
owner and admins can open a conversation link, so a branch link has the same audience.

### 2. A toast when the browser history can't be saved
History is kept per account in `localStorage` (50 conversations, debounced saves, backed off at the
quota). When storage is full or blocked, saving fails quietly; the app only warns in the console.

### 3. Browser re-check of the learnings and held-learning paths
The Learnings page (search, verdict filter, Team probe, the admin "Held" scope with Hold and Release)
is unit-tested but has no recent check in a browser against a live engine. Re-check them at the next deploy.

### 4. Branding from the engine (done)
The UI takes the display name and logo from the engine's public `GET /v1/auth/config` (`display_name`,
`logo_url`), so a deployment states them once, in the engine's profile. `SCOTRI_UI_APP_NAME` and
`SCOTRI_UI_LOGO_URL` remain as optional overrides.

### 5. Admin pages on the UI's origin
The admin panel, the developer portal and the platform map are served on the UI's origin (nginx forwards
`/admin` and `/portal`; `/platform-map` is an app route). They have their own CSP, and the panel reads none
of the UI's storage, but a script injected into one still runs on the same origin as the others. Serving
the admin pages from the API's own origin would remove that.

### 6. Local history shows ids and titles only for conversations opened from someone else's link
A conversation opened read-only from another person's link is kept out of the browser history, but its id
and title can still appear in the sidebar for the session.

## Done

- **Logo watermark** behind the chat, centred and fixed, with translucent bubbles.
- **Responsive layout**, and a collapsible sidebar that shrinks to a rail (hover to peek, pin, Ctrl/Cmd+B, arrow keys).
- **Verdict review** on succeeded turns: Upheld, Partially upheld, Overturned, with a required reason and a trail.
- **Admin link** in the sidebar for admins, from `GET /v1/admin/me`.
- **Learnings page** (mine and team), with search and a verdict filter; held learnings for admins.
- **Busy queue**: place in line, Cancel, Not started and Send again.
- **Subagent badges** in the chat, in the context window and in the steps.
- **Sign-in diagnostics**: a refused sign-in shows the API's reason code and correlation id, never a token. `src/auth/signin-diagnostics.ts` is the same module as the engine admin panel's: keep the two in step.
- **Run-finished and question sound cues**, alerts only by default (the top bar).
- **White-label name and logo** from `/config.json` (`SCOTRI_UI_APP_NAME`, `SCOTRI_UI_LOGO_URL`).
