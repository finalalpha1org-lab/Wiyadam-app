# Wiyadam Guide · වියදම් Guide

Bilingual (Sinhala & English) personal finance tracker built with React, Vite, Tailwind CSS, PWA, Express web server (`server.ts`), Firebase (Auth + Firestore), and Capacitor Android APK support.

## Running & Publishing as a Live Website

### 1. GitHub Pages (100% Free & Automatic from GitHub)
1. Make sure your GitHub repository is **Public** (free GitHub accounts include unlimited free GitHub Pages hosting for public/open-source repos).
2. In your GitHub repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run **Actions → Deploy Website to GitHub Pages**). Your live website will be published automatically at:
   `https://finalalpha1org-lab.github.io/Wiyadam-Guide/`
4. To enable Google Cloud Sync on that URL, add `finalalpha1org-lab.github.io` under **Firebase Console → Authentication → Settings → Authorized domains** (project `gen-lang-client-0838247178`).

### 2. Local / Node.js Hosting (Cloud Run, Render, Railway, VPS)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Build the frontend bundle:
   ```bash
   npm run build
   ```
3. Start the production Express web server (`server.ts` on port `3000` or `PORT`):
   ```bash
   npm start
   ```
   - Health check endpoint: `GET /api/health`
   - Serves `dist/` with PWA `no-cache` headers for `index.html`, `sw.js`, and `manifest.webmanifest`, plus SPA routing fallback.
   - If you host on a custom domain, add that domain to **Firebase Console → Authentication → Settings → Authorized domains** (project `gen-lang-client-0838247178`) so Google Cloud Sync login works there.

### 2. Firebase Hosting (Static CDN with Free HTTPS)
1. Install Firebase CLI: `npm install -g firebase-tools`
2. Log in and select your project (`gen-lang-client-0838247178`): `firebase login`
3. Build and deploy:
   ```bash
   npm run build
   firebase deploy --only hosting
   ```

## Building an Android APK via GitHub Actions

1. Push this repository to GitHub on `main` or `master` (or click **Run workflow** manually under **Actions → Build Android APK**).
2. The workflow at `.github/workflows/build-apk.yml` automatically:
   - Sets up Node.js 22, Java 21, and Android SDK
   - Runs `npm run lint` and `npm run build`
   - Installs Capacitor 7 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/local-notifications`)
   - Generates the native Android project, applies the app launcher icons, and runs `./gradlew assembleDebug`
   - Uploads `wiyadam-guide-debug-apk` (`wiyadam-guide-debug.apk`) under the workflow run's **Artifacts** section.
3. Download `wiyadam-guide-debug-apk`, unzip it on your Android device (or transfer `wiyadam-guide-debug.apk`), and install it.
