# Smart Hostel • Android operations guide

## Start a hostel

Owners choose **Create a hostel**, enter the property name, city and their own account details, then open **Operations → Owner console → Edit settings**. Confirm the address and desk numbers, add rooms, then use **Residents → Check in & invite**. Verify the recipient before handing over the temporary password privately.

Residents choose **Join with an invitation** and use their registered email or phone plus the temporary password. They must replace it within 24 hours. Staff receive credentials from their manager. Invitations are handed over manually. There is no email or SMS delivery.

Each owner manages a private portfolio. Matching names do not grant access. The owner's first property identifies the portfolio, including subsequently created hostels. Existing properties without a portfolio remain together in the original owner's portfolio. Email addresses and phone numbers are unique across this installation. Owner signup does not verify contact ownership or actual control of a building. There is no public resident directory.

## Operator setup

Use a new persistent MongoDB replica set or sharded cluster. Transactions keep accounts, bed assignments and occupancy history consistent. A standalone mongod cannot support these writes.

1. From backend, run npm ci --include=dev and npm run build. Configure the server environment documented in the README. Keep all secrets on the server.
2. Only to bootstrap an original legacy portfolio, supply OWNER_NAME, OWNER_EMAIL, OWNER_PHONE and OWNER_TEMP_PASSWORD through secure process environment variables. Use a unique random temporary password of 16–64 printable non-space ASCII characters. Run npm run owner -- bootstrap once in a private operator session. Keep the Render start command set to npm start. Clear the temporary environment variables after use. This command refuses an existing legacy owner. Public signup does not need it.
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

## Non-financial workflows

- **Maintenance** — Residents select priority, attach files or take photos. Open a ticket for replies, assignment, completion photos and reopening. The default assignment deadline is 24 hours. Staff access requires an active repairs grant and assignment.
- **Dining** — Menu selections cover the next seven days. Opt-out cutoffs are 07:00, 11:00, 15:00 and 18:00 India time. Staff can check attendance, preferences and waste in the kitchen register. Preferences guide planning. Confirm allergies separately.
- **Inbox** — Tap the bell for the latest 30 notices and personal updates. Push requires opt-in on a configured build. One token is registered per account. Logout revokes it. Provider acceptance alone cannot confirm delivery.
- **Welfare** — Direct calls open the phone dialer. Location sharing is optional. Pending requests are checked after two minutes and escalated to eligible managers and backup staff when the server runs. Use a staffed phone line for urgent matters. Check numbers with the hostel before onboarding.
- **Staff** — Grant staff access plus complaints or emergency access to managers who delegate repairs or safety. Assign shifts and tasks, mark attendance and leave, and suspend logins. Recording a leave date alone does not suspend login. Use the ON_LEAVE status for that.
- **Device preferences** — The bell opens the language and night controls, biometric lock and optional local copy of desk numbers and loaded meals. The copy can be read before unlocking. Refresh it manually. Telugu covers navigation and selected controls. Night colors cover the inbox and shared operations components.

Financial expansion is on hold. See [release checks](ANDROID_RELEASE.md) before admitting residents.
