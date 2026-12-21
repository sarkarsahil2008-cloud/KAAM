# KAAM — one marketplace, every skill

Working MVP of a services marketplace: customers book providers, providers set their own prices, admins moderate.

## Download Android APK
- **Direct download:** [KAAM-debug.apk (v1.0.1-debug)](https://github.com/sarkarsahil2008-cloud/KAAM/releases/download/v1.0.1-debug/KAAM-debug.apk)
- **Release notes & all builds:** [GitHub Releases](https://github.com/sarkarsahil2008-cloud/KAAM/releases/tag/v1.0.1-debug)

> Debug APK for testing on Android devices. Enable **Install unknown apps** on your device when prompted. Connected to the live API at `https://kaam-2rwc.onrender.com`.

## Run it
```bash
npm run setup      # install server + client
npm run seed       # demo data (DELETES existing application rows; development only)
npm run build      # build the web app
npm start          # http://localhost:4000  (API + app)
```
Dev with hot reload: `npm run dev:server` and `npm run dev:client` (http://localhost:5173). Needs Node 22+.
Copy `server/.env.example` to `server/.env`, set `DATABASE_URL` to your PostgreSQL connection string, and set a strong `JWT_SECRET`. Keep `server/.env` private; it is ignored by Git.

Run `npm --prefix server run migrate` to apply the PostgreSQL schema. The migrations create missing tables and do not clear application data. `npm test` runs API integration tests in a temporary PostgreSQL schema so demo seeding does not touch your application tables.

## Production deployment

- **Supabase:** use the existing KAAM project and its PostgreSQL connection string as the backend-only `DATABASE_URL`. Set `PGSSLMODE=require`. Do not put database credentials in frontend or Android variables. The production database migration enables RLS and revokes direct `anon`/`authenticated` table access; application requests go through the Express API.
- **Render backend:** deploy the repository root with Node.js 22+, build command `npm ci && npm --prefix server ci && npm --prefix client ci && npm run build`, and start command `npm start`. Set `NODE_ENV=production`, `PORT` (Render supplies it), `DATABASE_URL`, `PGSSLMODE=require`, a unique random `JWT_SECRET`, and `CORS_ORIGIN` to the exact Vercel origin plus `https://localhost` for the Capacitor Android WebView. Set the health check path to `/api/health`. The health check verifies PostgreSQL connectivity.
- **Uploads:** production uploads use two Supabase Storage buckets: `kaam-public` for marketplace images and `kaam-private` for booking/chat attachments and provider identity documents. The backend requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; enter the **legacy `service_role` JWT key** (starting with `eyJ...`, not the newer `sb_secret_...` key) only in the backend's private environment settings. The private bucket is not public; booking/chat responses issue short-lived signed URLs only to participants, and the admin API signs identity documents only after admin authorization. Development can still use local disk when Storage credentials are absent.
- **Vercel frontend:** set the project root directory to `client`, build command to `npm run build`, output directory to `dist`, and environment variable `VITE_API_BASE_URL` to the HTTPS Render service origin (without `/api` or a trailing slash). `client/vercel.json` provides SPA route fallback.
- **Capacitor:** build/sync with `VITE_API_BASE_URL` set to the same Render HTTPS origin. Keep the Android application ID `com.kaam.app`. A release APK must be signed with a privately stored release keystore before distribution; never commit the keystore or its passwords.
- **Not deployed yet:** no Render service or Vercel deployment has been created. Enter required secrets privately in the hosting dashboards. The Render Free instance has an ephemeral filesystem, so production uploads must use the configured Supabase Storage buckets; do not select a paid plan without reviewing its price. Do not use the demo seed against production data.

The existing Supabase project has both Storage buckets provisioned by [`supabase/migrations/20261221000000_kaam_storage_buckets.sql`](./supabase/migrations/20261221000000_kaam_storage_buckets.sql). Apply this migration to any new project before its first upload. The Storage service-role key is available in the Supabase Dashboard under Project Settings → API Keys; never put it in Vercel, the Android app, source control, or chat.

Environment templates: `server/.env.example` and `client/.env.example`. The existing `client/.env.production.example` is for the Capacitor production build.

The marketplace catalog includes 70 service categories, with selectable city hubs across all 28 Indian states and 8 union territories. Customers can start selling from the same account using **Start selling services**; no second login is needed.

**Demo logins** (password `Kaam@1234`): `neha@kaam.in` customer · `rupam@kaam.in` provider · `aarav@kaam.in` both roles · `admin@kaam.in` admin.

## Stack
- **Web app:** React 19 + TypeScript + Vite, mobile-first PWA-style layout, light/dark, Leaflet/OpenStreetMap maps.
- **API:** Node + Express 5, REST, JWT, zod validation, role-based access, rate-limited auth, SSE for real-time chat/notifications.
- **DB:** PostgreSQL via `pg`, configured by `server/.env` (`DATABASE_URL`), with SQL migrations in `server/migrations`.
- **Tests:** `npm test` runs 8 API integration tests covering auth, search, RBAC, the full booking lifecycle, payments, disputes, verification and chat.

## Rules enforced server-side
- Providers set every price (fixed, hourly, quotation). No platform rate card.
- One account is both customer and provider.
- Only customers with a **completed** booking can review, once per booking.
- Provider coordinates are never returned; clients get a ~500 m jittered map point. A customer's exact address is shown to the provider only after the booking is **Confirmed**.
- Home-visit bookings are rejected outside the provider's service radius. Slots respect working hours, days off and existing bookings.
- Commission is configurable globally and per provider; every payment stores the rate, fee and provider payout.

## Payments are sandbox-only
UPI/card/net banking record **test transactions** (clearly labelled, no money moves). Cash is tracked until the provider confirms receipt. Setting `PAYMENT_MODE=live` makes online payments return 501 until a real gateway (Razorpay etc.) is wired into `POST /bookings/:id/pay`.

## Not built yet (honest list)
- Native app: this is a responsive web app, not React Native/Flutter. The API is client-agnostic.
- Production image uploads use Supabase Storage; the local-disk fallback is for development only.
- Push notifications (FCM/web-push): in-app notifications + live SSE only.
- Phase 3: subscriptions, referrals, promo campaigns, advanced analytics. Featured providers and emergency discovery are in.
- Search is keyword/synonym scoring in the app layer, fine for thousands of listings; move to Postgres full-text/PostGIS at scale.

## Database/data migration

The project has PostgreSQL schema migrations, and no SQLite database file was found in the checkout. Applying migrations creates missing PostgreSQL tables but does not transfer rows from an SQLite file. If you have an existing SQLite database stored elsewhere, preserve a backup and provide its location before importing it. Do not run the demo seed against a database containing data.

## Android APK
- **Download:** [KAAM-debug.apk (v1.0.1-debug)](https://github.com/sarkarsahil2008-cloud/KAAM/releases/download/v1.0.1-debug/KAAM-debug.apk) ([Release page](https://github.com/sarkarsahil2008-cloud/KAAM/releases/tag/v1.0.1-debug))

See [`ANDROID-APK-SETUP.md`](./ANDROID-APK-SETUP.md) for the Capacitor Android wrapper setup and APK build steps. For public distribution, build and sign a release APK with a private release keystore.
