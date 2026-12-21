# KAAM Android APK preparation

This project is a React + TypeScript + Vite application with an Express API. The Android wrapper uses Capacitor and keeps the existing React screens and workflows.

## What has been prepared

- Capacitor Android wrapper configuration (`client/capacitor.config.ts`).
- Android build scripts and Capacitor 8 dependencies in `client/package.json`.
- Relative Vite asset paths for the packaged WebView.
- Configurable API origin via `VITE_API_BASE_URL`.
- Absolute URL handling for server-hosted uploads, so images can load from the remote API host.
- Android setup commands below.

## Important: backend is NOT deployed yet

The APK cannot be used by the public until the API is deployed to a public HTTPS address and the database/uploads are persistent. This codebase currently uses:
- PostgreSQL via the `pg` package; configure `DATABASE_URL` on the backend host.
- Local-disk uploads in `server/uploads`.
- In-app notification updates and Server-Sent Events (SSE), not Firebase push notifications.
- Sandbox-only payment records; real UPI/card payments are not implemented.

Do not deploy this MVP to an ephemeral free server and assume the data is safe. A restart/redeploy on many free hosts can erase uploaded files. The backend needs durable object storage or a persistent disk for uploads before public launch. Keep PostgreSQL credentials only on the backend; never put `DATABASE_URL` in the React build or Android APK.

## Requirements

- Node.js 22.12+ (the project uses Vite 8; Capacitor 8 is selected for Node 22 compatibility).
- Android Studio and Android SDK.
- A public HTTPS API base URL before release.

## Build the Android project

From the `kaam` project root:

```bash
npm run setup
npm run android:install
npm run android:add
```

If the `android` directory already exists, do not run `android:add` again.

Create `client/.env.production` and set:

```env
VITE_API_BASE_URL=https://YOUR_PUBLIC_API_HOST
```

Replace the example with the real deployed API origin. No trailing slash.

Then build and sync:

```bash
npm run android:sync
npm run android:open
```

Android Studio opens the generated `client/android` project. Select a device or emulator and press Run to test.

## Generate a signed APK

In Android Studio:
1. Select **Build → Generate Signed Bundle / APK**.
2. Choose **APK**.
3. Create or select a release keystore.
4. Select the `release` build variant and finish the wizard.
5. The signed APK is normally under `client/android/app/build/outputs/apk/release/`.

Keep the keystore and its passwords backed up securely. They are required for future updates of the same app.

## Before sharing publicly

- Deploy the Express API on a persistent host with HTTPS.
- Configure `JWT_SECRET` with a strong random value.
- Configure CORS for the Capacitor origin(s) used by the installed app.
- Move user uploads from local disk to durable object storage, or use a persistent disk.
- Back up PostgreSQL and confirm all migrations have been applied.
- Replace demo accounts/passwords and remove demo seed data from production.
- Add a privacy policy, account deletion process, abuse reporting/blocking and production security review.
- Test registration, login, booking, chat, uploads, admin permissions and app updates on real Android devices.
- Test Android back navigation, file/photo selection, location permission and network-loss behavior.

## Current known limitations

- The source README lists payments as sandbox-only.
- Notifications are in-app/SSE only; remote push notifications are not wired.
- Production backend hosting and data migration are not completed by this preparation.
- The Capacitor Android project is already present in `client/android`. A local Android SDK is required to build it; this machine currently has no Android SDK configured.
