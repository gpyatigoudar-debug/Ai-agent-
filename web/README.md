# Aether Studio — Standalone Web App (HTML / CSS / JS)

This `web/` folder is a **zero-dependency, installable web app (PWA)** built with plain **HTML, CSS, and JavaScript** so you can run **Aether Studio** directly on **PC (Windows, macOS, Linux)** and **phones (Android, iOS)** after downloading the repository from GitHub or ZIP.

> **Important:** AI Studio's Android workspace does not host this folder at `ais-pre-...run.app`. Open it locally on your PC or publish the `web/` folder to **GitHub Pages**, **Netlify**, or **Vercel** to get a live shareable HTTPS link for PC and phone installation.

## Run on Your PC

### Option 1 — Quickest (No Install)
Open `web/index.html` in **Chrome** or **Edge**.

### Option 2 — Local Server (Enables Full PWA Install & Offline Cache)
Inside the `web/` folder, run:
```bash
python -m http.server 8080
```
Then visit `http://localhost:8080` in Chrome or Edge and click **Install App** (or the address-bar install icon) to install it on Windows, macOS, or Linux.

## Run & Install on a Phone
Host the `web/` folder on HTTPS (for example via **GitHub Pages**), open the URL on your phone:
- **Android (Chrome):** Tap **Install App** (or menu → **Add to Home screen**).
- **iPhone/iPad (Safari):** Tap **Share → Add to Home Screen**.

## Live AI Setup (Optional)
No API key is embedded in this web app. To enable live AI chat, image generation, and Customer Q&A:
1. Open **Themes & Settings** (palette icon).
2. Enter your own **Gemini API key** (stored locally only in your browser).
3. Save settings.

**Works immediately without any API key:** 5 dark themes, Guest Mode, **3D drag-to-orbit talking AI avatar**, **Live Text Reader** (sentence highlighting), **Voice Demo Mode** (live mic dB meter & speaker test), local image import, **Live Chart**, **Fullscreen mode**, and direct file downloads (`.md`, `.txt`, `.json`, `.csv`, `.png`).
