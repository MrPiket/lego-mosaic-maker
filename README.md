<div align="center">

<img src="docs/logo.svg" alt="" width="112" height="112">

# Mosaic Maker 40179

**Turn any photo into a brick portrait for the LEGO® 40179 Mosaic Maker set, with step-by-step build instructions.**

[![React](https://img.shields.io/badge/React_19-20232a?logo=react&logoColor=61dafb)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-646cff?logo=vite&logoColor=white)](https://vite.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS_4-0f172a?logo=tailwindcss&logoColor=38bdf8)](https://tailwindcss.com)
[![shadcn/ui](https://img.shields.io/badge/shadcn%2Fui-000?logo=shadcnui&logoColor=white)](https://ui.shadcn.com)
[![MediaPipe](https://img.shields.io/badge/MediaPipe-0097a7?logo=google&logoColor=white)](https://ai.google.dev/edge/mediapipe)
[![Docker](https://img.shields.io/badge/Docker-2496ed?logo=docker&logoColor=white)](#-deploy-with-docker)

[Features](#-features) · [Screenshots](#-screenshots) · [How it works](#-how-it-works) · [Deploy](#-deploy-with-docker) · [Development](#%EF%B8%8F-development)

<br>

<img src="docs/gallery.png" alt="Four portraits and the 48×48 mosaics generated from them" width="880">

<sub>Public-domain portraits, auto-framed and rendered with the five colours of the set. No manual tweaking.</sub>

</div>

<br>

> [!NOTE]
> LEGO® is a trademark of the LEGO Group, which does not sponsor, authorize or endorse this project. This is an
> independent fan-made tool with no affiliation to, or connection with, the LEGO Group.

## ✨ Features

|     |     |
| --- | --- |
| 🧑‍🎨 **Portraits that look like the person** | Tone is measured on the face skin, so hair, beard and dark clothes fall to black while the face gets the full grey range. |
| ✂️ **Automatic background removal** | MediaPipe segments the person in the browser and replaces the background with a solid colour (yellow by default), framing the face automatically. |
| 🧱 **Respects your inventory** | Never uses more than the 900 plates per colour that come in the set (editable), and warns you before saving or printing something you can't build. |
| 🎨 **Patterned backgrounds** | Diagonal stripes, zigzag or rays in two colours behind the person, or a solid colour. |
| 🎛️ **Variants and fine control** | Eight looks rendered side by side to pick at a glance, plus sliders for tone, local contrast, sharpness, dithering and how yellow is used. |
| 📋 **Step-by-step instructions** | Nine 16×16 sections, 1–16 rows per step, on screen or printed to PDF with a cover page, full map and parts list. |
| 💾 **Saved designs** | Save, rename, reopen and delete designs. They live on the server, so every device on your network sees them. |
| 🌍 **English and Spanish** | Switch from the top bar; the first visit follows the browser language. |
| 🌗 **Light and dark mode** | Follows the system or pick one. Printing always comes out light. |
| 🔒 **Private by design** | Segmentation runs locally in the browser and the app works fully offline: no external requests, no tracking. |

## 📸 Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screenshot-editor.png" alt="Editor in light mode"></td>
    <td width="50%"><img src="docs/screenshot-dark.png" alt="Editor in dark mode, in Spanish"></td>
  </tr>
  <tr>
    <td align="center"><sub>Editor: crop, mosaic, variants, plates and settings</sub></td>
    <td align="center"><sub>Dark mode, Spanish UI</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshot-instructions.png" alt="Step-by-step instructions"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><sub>Step-by-step instructions with a plate map and the plates needed for each step</sub></td>
  </tr>
</table>

## 🧠 How it works

```mermaid
flowchart LR
    A[📷 Photo] --> B[MediaPipe<br/>person + face mask]
    B --> C[Auto face crop<br/>fits the background budget]
    C --> D[48×48 downsample<br/>linear light, CIELAB]
    D --> E[Tone<br/>local contrast · sharpen · face levels]
    E --> F[Inventory-aware<br/>quantization]
    F --> G[🧱 Mosaic + instructions]
```

1. **Segmentation.** The multiclass selfie model separates background, hair and face skin. The masks drive the
   background fill and tell the tone step which pixels are skin.
2. **Framing.** The crop is centred on the face and zoomed in until the background fits within the plates
   available for its colour.
3. **Tone.** Local contrast and sharpening bring out cheeks, jaw, eyes and lips; auto levels are measured on the
   face, so its brightness range maps onto the palette's.
4. **Quantization.** Each cell is matched in CIELAB, with optional error diffusion (Floyd–Steinberg, Atkinson,
   Jarvis, Sierra or Bayer). A dual-ascent penalty per colour keeps every colour within your inventory while staying
   as close as possible to the ideal image.

## 🐳 Deploy with Docker

```bash
git clone https://github.com/MrPiket/lego-mosaic-maker.git
cd lego-mosaic-maker
docker compose up -d --build
# → http://<host>:8080
```

Data lives in `./data` (photos deduplicated in `images/`, designs in `trials/*.json`). The container runs as the
`node` user (uid 1000); on Linux, create the folder with that owner before the first start:

```bash
mkdir -p data && sudo chown 1000:1000 data
```

| Variable   | Default | Description                         |
| ---------- | ------- | ----------------------------------- |
| `PORT`     | `8080`  | HTTP port                           |
| `DATA_DIR` | `/data` | Where photos and designs are stored |

## 🛠️ Development

```bash
npm install
npm run dev:server   # API on :8080, data in ./data
npm run dev          # Vite on :5173, proxies /api to the server
```

`scripts/fetch-assets.mjs` (run by `dev` and `build`) copies the MediaPipe WASM files to `public/mediapipe` and
downloads the segmentation model to `public/models` (verified by SHA-256), so everything works offline.

<details>
<summary><b>Project layout</b></summary>

```
src/
├── lib/              engine: colour (CIELAB), downsampling, tone, quantization, segmentation
├── i18n/             UI strings (messages.ts, English is the reference) and the language provider
├── components/       editor, variants, parts, saved designs, instructions
│   └── ui/           shadcn/ui components
└── assets/           logo
server/index.mjs      dependency-free Node server: serves the app and the images/designs API
docs/                 README images
```

</details>

## 🔐 Security

The app has **no authentication**: anyone who can reach the port can view, create and delete designs. It is meant
for a trusted LAN. Do not expose it to the internet directly; put it behind a reverse proxy with authentication
(Authelia, Authentik, basic auth, Tailscale…) if you need remote access.

Hardening in place:
- Segmentation and mosaic generation run in the browser; the server only receives the photo (downscaled to
  2048 px) when you save a design.
- The API validates every input strictly, and static files are protected against path traversal.
- Responses send CSP, `nosniff`, `no-referrer` and `frame-ancestors 'none'` headers.
- The container runs as non-root, with a read-only filesystem, no capabilities and `no-new-privileges`.
- The downloaded segmentation model is pinned by SHA-256.

## ™️ Trademark

LEGO® and the LEGO Mosaic Maker name are trademarks of the LEGO Group. This project is not affiliated with,
sponsored, authorized or endorsed by the LEGO Group in any way. The sample portraits are public-domain images.
