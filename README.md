# Smart Hostel for Android

Native Android resident and hostel operations application for independent hostels and PGs. One Expo APK authenticates against the API and routes residents to resident services and administrators/wardens to the operations console.

## Architecture

- `mobile/`: React Native, Expo Router, TypeScript, TanStack Query, SecureStore.
- `backend/`: Node.js, Express, TypeScript, Mongoose, MongoDB, JWT, Socket.IO.
- Complaint attachments use MongoDB GridFS so uploads persist with the configured MongoDB deployment.

The API is the source of truth. Do not put database credentials, JWT secrets, UPI credentials, or other private service keys in the mobile environment. `EXPO_PUBLIC_API_URL` is public app configuration and must contain only the API's HTTPS base URL.

## Roles and navigation

- `RESIDENT`: Home, My Stay, Services, Notices, Profile; services include fees, food, complaints and welfare requests.
- `WARDEN`, `ADMIN`, `SUPER_ADMIN`: dashboard, residents, floors/rooms, payments, food, complaints, notices, emergency, reports and staff.
- Owners can create a new independent portfolio. Residents and staff join by private invitation. The API supplies the role. Server routes also enforce authorization.

## Local setup

Use Node.js 22 or 24. Run these commands from the repository root for a disposable demo. Leave MONGODB_URI unset and use development mode.

```powershell
cd backend
npm ci
npm run dev
```

The development server listens on port 5000. With no MongoDB URI it creates a disposable single-node replica set and adds sample accounts. Demo owner login is owner@example.invalid with password Welcome@123. Use synthetic data only. A configured MongoDB URI requires a replica set or sharded cluster and disables automatic demo data and development login. No fallback occurs if the configured database fails.

In another terminal:

```powershell
cd mobile
npm ci
```

Set `EXPO_PUBLIC_API_URL` to the reachable API base including `/api`. Android emulator default is `http://10.0.2.2:5000/api`; physical devices need the development machine's LAN address. Then run:

```powershell
npm run typecheck
npm start
```

For the backend, run `npm run build` and `npm test` from `backend/`.

## Owner and property operations

See [the operations guide](PROJECT_IMPLEMENTATION_PLAN.md) for self-service signup, upgrades, granting access, check-in, transfers, checkout and device checks.

## Production deployment

Deploy the backend to a persistent Node host, provision a cloud MongoDB deployment, and set these server environment values in the hosting provider:

- `NODE_ENV=production`
- `MONGODB_URI` to the cloud MongoDB connection string
- `JWT_SECRET` to a random secret of at least 32 characters
- `JWT_EXPIRES_IN` to the chosen token lifetime (for example `1d`)
- `CLIENT_URL` to one HTTPS origin without a trailing slash. Avoid `*`
- `PORT` if required by the host
- `HOSTEL_NAME`, `HOSTEL_LOCALITY`, `HOSTEL_CITY`, `HOSTEL_STATE`

Production refuses to start without a persistent non-local MongoDB URI and a non-wildcard client origin. Configure TLS/HTTPS at the hosting provider. Ensure MongoDB network access and backups are configured. Do not run seed commands against production.

## Android APK

The preview and production profiles use https://smart-hostel-189.onrender.com/api. Confirm the workspace, application ID and signing owner before building. See [Android release checklist](ANDROID_RELEASE.md) for new accounts, Firebase setup, signing and device testing.

## Resident QR distribution

Host [distribution/index.html](distribution/index.html) over HTTPS and place the signed APK at `/downloads/smart-hostel.apk` on the same host (or update the page's link). Generate the resident QR code from that HTTPS page URL only. The QR must not encode credentials, resident identifiers, or tokens. Staff can distribute the same APK directly.

## Verification

```powershell
cd mobile
npm run typecheck
npm run build
cd ..\backend
npm run build
npm test
```

These checks validate compilation and the backend integration suite; they do not install the APK on a device or prove the production deployment is configured. The backend suite requires its database test dependencies. Device login, attachment download, administrator workflows, and production signing still need verification against the deployed service.

The backend test runner always creates and stops its own disposable MongoDB replica set. The first run may download a database binary. Set MONGOMS_SYSTEM_BINARY to the path of an installed mongod if required. The suite includes concurrent admissions, access boundaries, socket privacy and session revocation.

## Backups and recovery

For production, enable automated MongoDB Atlas backups or scheduled `mongodump` snapshots with point-in-time recovery where the hosting plan supports it. Store encrypted backups in a separate account or bucket, restrict restore access to operators, and set a retention period that matches the business and legal requirements. Complaint file bytes are in MongoDB GridFS and are included in database backups. Test a restore to a separate staging database before relying on a backup. Never restore production data over the active database as a test.

## Completion status

The free Render service uses a dedicated Atlas database. Manual deployment is enabled. The Android application requires its own signed release and physical device verification. Keep push disabled until credentials and delivery have been tested. Free hosting can sleep and delay reminders or welfare follow-up.
