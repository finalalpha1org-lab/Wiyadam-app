# Wiyadam Guide · වියදම් Guide

Bilingual (Sinhala & English) personal finance tracker built with React, Vite, Tailwind CSS, PWA, Firebase (Auth + Firestore), and Capacitor Android APK support.

## Live Hosting on Firebase

1. Install Firebase CLI: `npm install -g firebase-tools`
2. Log in and select your project (`cedar-continuum-3xctm`): `firebase login`
3. Build and deploy:
   ```bash
   npm run build
   firebase deploy
   ```

## Building an Android APK via GitHub Actions

Push this repository to GitHub on `main` or `master`. The workflow at `.github/workflows/build-apk.yml` automatically:
1. Runs `npm run build`
2. Adds Capacitor Android (`@capacitor/android` + `@capacitor/local-notifications`)
3. Compiles `./gradlew assembleDebug`
4. Uploads `wiyadam-guide-debug-apk` as a downloadable build artifact under the **Actions** tab.
