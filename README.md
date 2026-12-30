# Redfizz — Coca-Cola Liquid Swirl Experience

A static, zero-build scroll-driven website showcasing a 96-frame Coca-Cola liquid swirl sequence paired with a fixed liquid glass navigation bar, editorial craft/packs/nutrition sections, testimonials, and an interactive store finder.

## Structure

- `index.html` — Main page markup, Tailwind CDN design tokens, and interactive pack/store scripts
- `styles.css` — Liquid glass navbar, Didot typography, scroll-stage styling, and click-bounce animations
- `app.js` — High-DPI canvas frame renderer, damped scroll smoothing, ambient fizz particles, click ripples, and smooth-scroll section spy
- `frames/` — 96 cleaned JPEG sequence frames (`ezgif-frame-001.jpg` – `ezgif-frame-096.jpg`)
- `assets/` — Local studio editorial images (`craft-pour.jpg`, `packs-banner.jpg`, `nutrition-ice.jpg`)
- `vercel.json` — Caching and security headers for Vercel static hosting
- `server.ps1` — Optional local Windows HTTP server for offline preview

## Local Preview (Windows)

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\server.ps1 -Port 8080
```

Then open `http://localhost:8080/`.

## Deploy on Vercel

This repository requires **no build step**:

1. Import the GitHub repository (`dhruv-mori/Redfizz`) into [Vercel](https://vercel.com/new).
2. Keep defaults:
   - **Framework Preset:** `Other`
   - **Build Command:** *(leave empty)*
   - **Output Directory:** `.` *(or leave empty)*
3. Click **Deploy**. `vercel.json` automatically configures long-term CDN caching for `frames/` and `assets/`.
