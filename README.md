# Wiyadam Guide · වියදම් Guide

Bilingual (Sinhala & English) personal finance tracker built with React, Vite, Tailwind CSS, PWA, Firebase (Auth + Firestore), and Capacitor Android APK support.

## Building an Android APK via GitHub Actions

1. Push this repository to GitHub on `main` or `master` (or click **Run workflow** manually under **Actions → Build Android APK**).
2. The workflow at `.github/workflows/build-apk.yml` automatically:
   - Sets up Node.js 22, Java 21, and Android SDK
   - Runs `npm run lint` and `npm run build`
   - Installs Capacitor 7 (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/local-notifications`)
   - Generates the native Android project, applies the app launcher icons, and runs `./gradlew assembleDebug`
   - Uploads `wiyadam-guide-debug-apk` (`wiyadam-guide-debug.apk`) under the workflow run's **Artifacts** section.
3. Download `wiyadam-guide-debug-apk`, unzip it on your Android device (or transfer `wiyadam-guide-debug.apk`), and install it.

> **Note on Google Cloud Sync inside the APK:** Local Mode and offline receipt storage work out of the box inside the APK. If you want Google Sign-In (`Cloud Sync`) in a custom domain or Play Store release build, make sure your Firebase Authentication authorized domains and app settings in Firebase Console (`gen-lang-client-0838247178`) are configured.

## Live Hosting on Firebase

1. Install Firebase CLI: `npm install -g firebase-tools`
2. Log in and select your project (`gen-lang-client-0838247178`): `firebase login`
3. Build and deploy:
   ```bash
   npm run build
   firebase deploy
   ```
