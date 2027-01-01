# Smart Hostel • Android operations guide

One installation serves a single owner organization with multiple hostels. The SUPER_ADMIN account manages all properties. Each manager or resident belongs to one property. Email and phone are unique across this installation. The app keeps the existing SLG identity before sign-in. The selected hostel supplies the in-app name, tagline, contact information and house rules.

## Operator setup

Use a new persistent MongoDB replica set or sharded cluster. Transactions keep accounts, bed assignments and occupancy history consistent. A standalone mongod cannot support these writes.

1. From backend, run npm ci --include=dev and npm run build. Configure the server environment documented in the README. Keep all secrets on the server.
2. For the one-time owner command, supply OWNER_NAME, OWNER_EMAIL, OWNER_PHONE and OWNER_TEMP_PASSWORD through secure process environment variables. Use a unique random temporary password of 16–64 printable non-space ASCII characters. Run npm run owner. Clear the temporary environment variables after use. Owner setup refuses an existing owner.
3. Sign in and replace the temporary password within 24 hours. Use Operations → Owner console → Edit settings to configure the original property before admitting residents.
4. For operator-assisted owner recovery, verify ownership independently, provide the same owner email and a fresh temporary password with the other owner variables, and run npm run owner -- recover. This invalidates previous sessions.
5. Keep development and test databases separate. Start the API with npm start. Configure the mobile build with the deployed HTTPS API base including /api.

## Existing installations

Back up the database and rehearse on a restored staging copy. Pause writes before migrating. Missing property identifiers map to the original hostel. Review duplicate floors, duplicate bed assignments, existing manager access and sample data. Existing managers without a grants list retain the legacy manager permissions until the owner saves their access.

Run node dist/indexes.js from backend to check for the old globally unique room and meal indexes. After reviewing the output, use node dist/indexes.js apply to remove only the matching legacy unique indexes after checking their property-specific replacements. Run the check again. Do this before reusing room numbers or meal slots across properties. Never run a development seed against live data. Require users to sign in again after the upgrade.

## Daily operation

- **Owner** — Open Operations → Owner console. Add hostels, switch the active hostel, and change its defaults. The portfolio displays occupied beds and payments marked paid for the current month. Select a property to see its activity and managers. Each manager receives an explicit set of module grants and can see dashboard totals. Grant both rooms and residents for check-in, transfers and checkout.
- **Rooms** — Add a floor, then a room. Choose one to four beds and set AC, wing, base rent and deposit. Select an individual bed to override the rate for its next assignment, reserve it under a name, release it or mark it under maintenance. Release a reservation before assigning the bed. Reducing capacity removes available beds in reverse letter order. Close an empty room for repairs and reopen it after inspection.
- **Residents** — Use Check in to select a free bed and enter contact, agreement and payment terms. Record identity verification only after staff review. Add an optional small JPEG portrait with consent. The portrait is available in the authorized resident file. Hand the temporary password privately to the resident. Accounts require a new password before using protected features.
- **Transfers** — Open the resident file and choose Transfer. The new bed rate applies to future rent and the existing deposit stays unchanged. Retain the old room in occupancy history. Checkout releases the bed and deactivates the account without deleting the record. The room history view shows the latest 200 occupancy changes.
- **Recovery** — Enter the account identifier and choose Forgot password. The office sees a request on the resident or manager record. Check identity in person before issuing a replacement. The owner handles manager resets. The password appears once and expires after 24 hours. Signing out online revokes all current sessions for that account.
- **Emergency privacy** — Socket events request a refresh without transmitting personal details. Account permissions govern access to the actual records. Recording a request does not confirm that anyone has seen it. Staff should provide working telephone contacts and an independent emergency procedure.

## Release checks

Run npm test in backend. Run npm run typecheck and npm run build in mobile. The Android export produces a Hermes bundle. The signed APK is a separate EAS step.

On two Android devices, test owner setup and switching, staff restrictions, portrait capture and picking, temporary-password changes, checkout, session expiry, denied permissions and intermittent connectivity. Confirm that an inactive account cannot refresh. Verify the building address and each phone contact with the operator. Verify the intended app identity and signing key before distribution.

Later phases cover automated billing and refunds, attachment viewing, staff scheduling, device push, emergency escalation, release infrastructure, backup restore exercises, APK signing and device acceptance.
