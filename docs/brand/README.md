# Scotri UI — brand

The UI uses the Scotri engine's brand (`docs/brand/` in the engine repository, the source of truth for the
mark, its geometry and the motion spec). This page says where each piece lives here. A deployment
replaces the **name and logo** at run time (see "White-labelling"); the tokens, type and motion are the
engine's own and are not themed per client.

## The mark

An **open lens**: two arcs that never quite meet, with one solid point (the pupil) at the centre. The
arcs are the same stroke turned 180° about the centre, so a half turn is a seamless loop.

| Piece | File |
|---|---|
| The mark as a component, with its optical sizes and animation states | `src/components/ScotriMark.tsx` |
| The deployment's logo where the product is named (sidebar, sign-in, empty state, watermark) | `src/components/BrandMark.tsx` |
| Tab icon: a rounded Ink tile with the mark | `public/favicon.svg` |
| Motion states | `src/styles/scotri-motion.css` |

Below 32 px the stroke and the pupil grow (`opticalParams` in `ScotriMark.tsx`); the geometry never
changes. The mark is never stretched, shadowed or gradient-filled.

### Motion

The mark only turns about its own centre, trims its arcs from their ends, or beats at the pupil. Every
state has a `prefers-reduced-motion` fallback: the static mark.

| State | Use here |
|---|---|
| `scan` | A run is working (the thinking indicator). |
| `aperture` | A run is reading, or being verified; the sign-in card while it checks. |
| `queued` | A run waits for a free slot. Stepped and dimmed on purpose: waiting is not working. |
| `heartbeat`, `trace`, `settle` | Sound cues (`src/audio/scotriSound.ts`): a question, a start, a finished answer. |
| `breathe` | The watermark behind a conversation while an answer is awaited: the pupil grows in Verified and shrinks in Danger. |

## Colour

Ink on Paper is the whole identity. Tokens are in `src/index.css`; components use the semantic ones
(`bg-canvas`, `text-fg`, `text-muted`, `border-line`, `bg-surface`) so both themes follow.

| Token | Light | Dark |
|---|---|---|
| Ink / Paper (canvas and text swap) | `#12151A` on `#F6F4EF` | `#F6F4EF` on `#12151A` |
| Verified (accent) | `#2A6F66` | `#5FB3A6` |
| Danger | `#6F302A` | `#B86861` |
| Caption | `#6B6F76` (muted text uses `#62666D`) | `#9BA1A8` |

**Verified** appears only where something has been verified or is reachable: a passing check, a live
link, the pupil when the API is up. **Danger** marks failure and an unreachable backend. Neither is
decorative. Light and dark follow the OS until a person picks one in the sidebar (`src/theme/`).

## Type

Self-hosted in `public/fonts/` (latin subset, SIL Open Font License 1.1), so the CSP needs no font host:
**Space Grotesk** for headings and the wordmark, **IBM Plex Sans** for body text, **IBM Plex Mono** for
table names, paths and queries.

## White-labelling

The name and logo come from the engine's profile (`client.display_name` and its logo, served on the public
`GET /v1/auth/config`), so a deployment normally sets nothing here. These settings override them:

| Setting | Effect |
|---|---|
| `SCOTRI_UI_APP_NAME` | Replaces "Scotri" in the page title, header, empty states, prompts, `aria` labels and exports. |
| `SCOTRI_UI_LOGO_URL` | Replaces the mark where the product is named, and the tab icon. A path on the UI's origin (`/brand/logo`, which nginx forwards to the API's own logo route) or an `https://` address that the CSP's `img-src` allows. |

Both are read from `/config.json` before the first render, and whatever they leave unset comes from the
engine (`src/auth/config.ts`, `src/brand.ts`). The mark's animations
(thinking, sound cues) stay the Scotri lens: they are the product's own motion, not a logo slot.
What a client cannot change: the copyright header on every served script and stylesheet and the
`<meta name="generator">` tag (see `NOTICE`).
