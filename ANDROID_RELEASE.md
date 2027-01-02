# Smart Hostel Android release

## Connect new accounts

1. Create an Expo account controlled by the operator. In mobile run npm ci, then npx eas-cli login and npx eas-cli init. Use the linked project. The legacy Expo slug is retained to preserve its existing UUID. With dynamic configuration, copy the returned public project UUID into expo.extra.eas.projectId in app.json or set EAS_PROJECT_ID locally and in the build environment. Confirm with npx eas-cli project:info.
2. For push, create a Firebase project and register Android com.tagore189.smarthostel. Store google-services.json as a file environment variable named GOOGLE_SERVICES_JSON for the relevant EAS environments. Configure the FCM v1 service account using npx eas-cli credentials -p android. Keep the service key out of Git, the APK and all public environment variables.
3. Run npx eas-cli build --platform android --profile preview using the free allocation. Use an operator-controlled Android signing key and securely back it up. Retain the same key for future installs. Confirm the displayed API URL uses HTTPS. Without Firebase, use the in-app inbox.
4. For a push rehearsal, use two authorized test accounts. Set ENABLE_EXPO_PUSH=true on the backend only when ready. If Expo token security is enabled, set EXPO_ACCESS_TOKEN on Render. Register each device via the bell. Test foreground, background, denied permission, logout, revoked staff access and a switched property. Verify actual delivery and check the lock screen for private content. Disable push if delivery fails.
5. Validate the owner, warden, technician and resident flows on real devices. Test cold starts, expired passwords, offline calling, fingerprint cancellation, the camera, photo downloads, new notices, meal cutoffs, welfare acknowledgement and account suspension. Complete a controlled test with staff before relying on the channel. Never rely on the free server as an emergency dispatch system.
6. After testing, run npx eas-cli build --platform android --profile production. Take the production certificate SHA-256 from the trusted keystore. Install Android SDK Build Tools with apksigner and aapt on PATH. Set ANDROID_SIGNER_SHA256. From mobile run node package-release.cjs signed.apk https://YOUR-DISTRIBUTION-HOST NEW-OUTPUT-FOLDER. Publish only the generated folder over HTTPS after testing the signature and install. The QR opens the install page. Set EXPO_PUBLIC_INSTALL_ORIGIN to the same origin before building to enable manual version checks. Test an upgrade without clearing app data.

## Operations

Deploy a reviewed commit manually to the Smart Hostel service. Check /api/health before issuing account credentials. A free service can sleep. Choose Create a hostel in the app. Verify two owner accounts cannot see each other’s properties. Keep database credentials, backup material and passwords out of Git.

With MongoDB Database Tools on PATH run node restore-check.cjs from backend. The rehearsal creates an isolated replica set and synthetic data. It checks that two hostels can have the same room number, the unique index survives and a GridFS file is readable after restore. For live backups use a secured runner on an approved network, pause writes, dump only smart_hostel, encrypt before off-site storage and restore into an isolated target. Verify counts, indexes, attachments and operator access before resuming writes. Production scheduling and retention require separate operator configuration.

## Windows setup for the linked Expo account

From mobile run Finish-Android.cmd. The helper requires Node 22 or newer and an existing EAS login for the linked project. Choose the new Google service account JSON for FCM V1 in the Windows dialog. Only choose a file you intend to send to Expo. Cancel to stop. Keep this file outside the source tree. The Google client file google-services.json is a different file and must be configured in EAS as described above.

The helper checks the account, package, project and key before assigning it with the pinned Expo CLI libraries. It refuses to replace another assignment. On success it starts an interactive Expo preview build. Review the signing prompt. If the CLI internals change, keep the pin until the helper has been retested. Run node --test check-setup.cjs from the repository root for the offline checks.

GitHub Actions can also build a short-lived APK for ARM phones with a separate package name and disposable signing key. The preview uses the live API. Use synthetic accounts only. This APK has an inbox and does not include Firebase configuration. Reinstall after removing the prior disposable build if the signature changes.
