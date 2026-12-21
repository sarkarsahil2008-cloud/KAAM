# KAAM — one marketplace, every skill

Working MVP of a services marketplace: customers book providers, providers set their own prices, admins moderate.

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
- **Uploads:** the current backend writes to `server/uploads`. Use a Render persistent disk mounted at `/opt/render/project/src/server/uploads` before accepting uploads in production; an ephemeral filesystem can lose uploaded images when the service restarts. Persistent disks and production service plans may incur charges.
- **Vercel frontend:** set the project root directory to `client`, build command to `npm run build`, output directory to `dist`, and environment variable `VITE_API_BASE_URL` to the HTTPS Render service origin (without `/api` or a trailing slash). `client/vercel.json` provides SPA route fallback.
- **Capacitor:** build/sync with `VITE_API_BASE_URL` set to the same Render HTTPS origin. Keep the Android application ID `com.kaam.app`. A release APK must be signed with a privately stored release keystore before distribution; never commit the keystore or its passwords.
- **Not configured here:** no Render/Vercel credentials are available in this environment. Create the hosting services, enter secrets privately in their dashboards, and select any paid plan only after reviewing its price. Do not use the demo seed against production data.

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
- Image uploads use local disk (`server/uploads`); swap the storage block in `routes/account.js` for S3/Cloudinary.
- Push notifications (FCM/web-push): in-app notifications + live SSE only.
- Phase 3: subscriptions, referrals, promo campaigns, advanced analytics. Featured providers and emergency discovery are in.
- Search is keyword/synonym scoring in the app layer, fine for thousands of listings; move to Postgres full-text/PostGIS at scale.

## Database/data migration

The project has PostgreSQL schema migrations, and no SQLite database file was found in the checkout. Applying migrations creates missing PostgreSQL tables but does not transfer rows from an SQLite file. If you have an existing SQLite database stored elsewhere, preserve a backup and provide its location before importing it. Do not run the demo seed against a database containing data.

## Android APK
See [`ANDROID-APK-SETUP.md`](./ANDROID-APK-SETUP.md) for the Capacitor Android wrapper setup and APK build steps. The Android wrapper is prepared, but a persistent public API deployment and durable database/upload storage are still required before public distribution.
