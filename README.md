# LEGO Mosaic 40179

Turns photos into portraits for the **LEGO 40179 Mosaic Maker** set (one 48×48 baseplate and 900 1×1 plates in
each of black, dark gray, light gray, yellow and white) and generates step-by-step build instructions.

> **Disclaimer:** LEGO® is a trademark of the LEGO Group, which does not sponsor, authorize or endorse this project.
> This is an independent fan-made tool with no affiliation to, or connection with, the LEGO Group. All LEGO names,
> set numbers and colours mentioned belong to their respective owners.

The UI is available in English and Spanish (switch in the top bar; the choice is remembered, and the first visit
follows the browser language).

- Upload one or more photos (button or drag and drop).
- Detects the person in the browser (MediaPipe, nothing leaves the machine), cuts out the background and fills it
  with a solid colour (yellow by default). Frames the face automatically.
- Tone is measured on the face skin: hair, beard and dark clothes fall to black and the face gets the full grey
  range.
- Respects the inventory: never uses more than 900 plates of a colour (editable under “Plates”), and asks for
  confirmation before saving or printing a mosaic that needs more plates than available.
- Side-by-side variants to pick a look at a glance, plus fine controls for tone, dithering and yellow.
- Save, rename, reopen and delete designs. They are stored on the server (`/data`), so every device on the
  network sees them.
- Instructions in 16×16 sections (9 sections, 1–16 rows per step), step by step on screen or printable / PDF
  with a cover page, full map and parts list.

## Deploy with Docker

```bash
docker compose up -d --build
# http://<host>:8080
```

Data lives in `./data` (photos deduplicated in `images/`, designs in `trials/*.json`). The container runs as the
`node` user (uid 1000); on Linux, create the folder with that owner before the first start:

```bash
mkdir -p data && sudo chown 1000:1000 data
```

Environment: `PORT` (8080), `DATA_DIR` (`/data`).

## Development

```bash
npm install
npm run dev:server   # API on :8080, data in ./data
npm run dev          # Vite on :5173, proxies /api to the server
```

`scripts/fetch-assets.mjs` (run by `dev` and `build`) copies the MediaPipe WASM files to `public/mediapipe` and
downloads the segmentation model to `public/models`, so everything works offline.

## Layout

- `src/lib/` — engine: colour (CIELAB), 48×48 downsampling, tone, inventory-aware dithering, segmentation.
- `src/i18n/` — UI strings (`messages.ts`, English is the reference) and the language provider.
- `src/components/` — editor, variants, parts, saved designs and instructions.
- `server/index.mjs` — dependency-free Node server: serves the app and the images/designs API.

## Security

The app has **no authentication**: anyone who can reach the port can view, create and delete designs. It is meant
for a trusted LAN. Do not expose it to the internet directly; put it behind a reverse proxy with authentication
(Authelia, Authentik, basic auth, Tailscale…) if you need remote access.

Hardening in place: photos are processed in the browser (only the cropped JPEG is uploaded); strict input
validation on the API; path-traversal guard on static files; CSP, `nosniff`, `no-referrer` and `frame-ancestors
'none'` headers; container runs as non-root with a read-only filesystem, no capabilities and `no-new-privileges`;
the downloaded segmentation model is pinned by SHA-256.

## Trademark

LEGO® and the LEGO Mosaic Maker name are trademarks of the LEGO Group. This project is not affiliated with,
sponsored, authorized or endorsed by the LEGO Group in any way.
