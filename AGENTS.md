# AGENTS.md

Guide for coding agents working on this repository. Read it before changing anything.

## The project

**Mosaic Maker 40179** turns a photo into a 48×48 portrait for the LEGO® 40179 Mosaic Maker set (900 plates of each
of five colours: black, dark grey, light grey, yellow, white) and prints step-by-step build instructions. The set is
the product: every feature must work within its five colours and plate counts. Anything beyond the set is optional
and must never change the default experience.

- Everything about the image runs in the browser: MediaPipe segmentation, tone, quantization, instructions.
- The app works fully offline: no external requests at runtime, no analytics, no telemetry. Assets are downloaded
  at build time by `scripts/fetch-assets.mjs` and pinned by SHA-256.
- A dependency-free Node server (`server/index.mjs`) serves the build and stores saved designs (photos deduplicated
  by hash in `DATA_DIR/images`, designs in `DATA_DIR/trials/*.json`). It has no authentication and is meant for a
  trusted LAN.
- UI in English and Spanish, light and dark mode; printing is always light.

## Stack and layout

React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui (`src/components/ui`, generated, do not hand-edit), oxlint.

```
src/lib/          engine, no React: color (CIELAB), image (downsampling, blur), mosaic (settings, presets, tone,
                  background), quantize (dithering, inventory-aware quantization), palette, segment, browser (canvas
                  helpers, crop, index encoding), api (server client)
src/components/   editor panels, variants, parts list, saved designs, instructions
src/i18n/         messages.ts (English is the reference) and the provider
server/index.mjs  static files + images/designs API, strict input validation, security headers
scripts/          build-time asset download
docs/             README images
```

## Commands

```bash
npm install
npm run dev:server   # API on :8080, data in ./data
npm run dev          # Vite on :5173, proxies /api to :8080
npx tsc -b           # type-check
npm run lint         # oxlint
npm run build        # fetch assets, type-check, production build into dist/
```

The owner runs the app with Docker on port 8080 (`docker compose up -d --build`, data in `./data`). That port is
taken while the container runs: for a local test server use another port and a throwaway data directory, e.g.
`PORT=8099 DATA_DIR=<temp dir> node server/index.mjs` after `npm run build`. Never test against the real `./data`.

There is no unit-test suite. Verification is the type-check, lint, build, and checking the change in a real browser
(see the review skill).

## Invariants

Breaking one of these breaks saved designs or the build:

- **Saved designs are persistent data.** `indices` stores one character per stud, a palette index (`encodeIndices`
  in `src/lib/browser.ts`). Never reorder `PALETTE`. New settings need a default in `DEFAULT_SETTINGS`, because old
  designs are opened as `{ ...DEFAULT_SETTINGS, ...trial.settings }`.
- **Client and server must agree.** Anything the client saves has to pass `pickTrialFields` in `server/index.mjs`
  (field list, regexes, array lengths). Change both together.
- **The inventory is a limit, not a hint.** Whenever the enabled colours can cover the grid, the quantizer and
  auto-framing keep every colour within its plate count. When they cannot, the quantizer keeps the result that goes
  over the least and the UI warns, on the mosaic and again before saving or printing. That fallback is intended.
- **i18n parity.** Every key added to `en` in `src/i18n/messages.ts` must also be in `es` (the type enforces it), with
  natural Spanish. UI English uses US spelling ("color"); code comments and the README use British ("colour").
- **Offline and private.** No new runtime requests to other origins, no tracking, CSP stays as strict as it is.

## Conventions

- Match the surrounding code: comment density, naming, idioms. Comments explain why, not what.
- Keep the engine (`src/lib`) free of React and DOM where it already is, so it can run outside the browser.
- Update the README feature table when a feature is added or removed.
- Sample images in docs, tests or screenshots: public-domain portraits of scientists, writers or artists (Curie,
  Tesla, Twain, Darwin, paintings). Never politicians, never the owner's own photos.
- Commit messages: one imperative summary line, then a short body saying why, then the co-author trailer.

## Workflow: every change goes through a pull request

Never commit to `main` directly and never push to it. Every change, however small, follows this flow:

1. **Branch** from an up-to-date `main`: `git switch main && git pull && git switch -c <short-topic>`.
2. **Implement and verify** locally: `npx tsc -b`, `npm run lint` (no new warnings), `npm run build`, and check the
   change in a browser when it touches the UI or the engine.
3. **Commit** in logical commits following the message convention above.
4. **Push and open a PR**: `git push -u origin <branch>` and
   `gh pr create --base main --title "<summary>" --body "<what, why, how it was verified>"`.
5. **Review it**: run the review procedure in [`.claude/skills/review-pr/SKILL.md`](.claude/skills/review-pr/SKILL.md)
   (Claude Code: `/review-pr <number>`). It posts findings as inline comments on the PR, fixes them on the branch,
   replies to and resolves each thread, and reviews again until the PR is clean.
6. **Hand over**: report the PR link and the review outcome to the owner. Merge only when the owner says so, with
   `gh pr merge <number> --squash --delete-branch`, then `git switch main && git pull`. Redeploy the Docker container
   only if the owner asks.

Agents without the skill mechanism follow the same file step by step: it is plain Markdown.
