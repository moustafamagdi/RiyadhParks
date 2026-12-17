# Riyadh Parks Android

The app reuses the production PWA through a Trusted Web Activity generated with
GoogleChromeLabs Bubblewrap 1.28.1. It is not an embedded WebView. Google login,
maps, Arabic/English, favorites and group outings use the existing website.

- Package: `com.riyadhparks.app`
- Version: `1.0.0` / code `1`
- Minimum Android: API 24; target/compile: API 36; Build Tools 36.0.0
- Play account: SooM; app ID: `4974029699178884960`
- Internal track: `4701040273998053032`
- Tester opt-in: https://play.google.com/apps/internaltest/4701040273998053032
- Play dashboard: https://play.google.com/console/u/0/developers/7151315786007398786/app/4974029699178884960/app-dashboard

## Build

1. `npm ci --prefix android-tools --ignore-scripts` (Node 24).
2. `node android-tools/generate.mjs` regenerates Android sources from the existing
   production manifest, then applies bilingual launcher resources and themed icons.
3. Set `JAVA_HOME` to a JDK 17 and `ANDROID_HOME` to an SDK containing
   `platforms;android-36`, `build-tools;36.0.0` and `platform-tools`. Put the local
   SDK path in `android/local.properties` (ignored by Git).
4. Run `./android-tools/build.ps1`. It builds release APK/AAB, runs Android Lint,
   signs using the original upload key outside the checkout, and verifies both signatures.

Toolchain downloaded from Google and Eclipse Adoptium with publisher checksums
verified. Do not check keystores, credentials, SDKs, build outputs or local paths into Git.
The local upload key and its credentials are in
`$env:USERPROFILE/.codex/secrets/riyadhparks-android`, restricted to the Windows owner.
Back up both files privately before moving computers. Never replace the key for updates
without following Google's upload-key reset process.

Generated native code uses Android Browser Helper 2.8.0. Notification delegation,
advertising, billing, native location delegation and background location are disabled.
The web app may request optional location through the trusted browser after a user action.
The app falls back to a Custom Tab if domain verification fails.

## Domain verification

`site/.well-known/assetlinks.json` includes the upload certificate for local APK testing
and all SHA-256 signing fingerprints copied from the new app's Play Console signing page.
The build publishes it at `https://riyadhparks.com/.well-known/assetlinks.json`.
Update this file if Google rotates an app signing certificate. The app trusts only
`riyadhparks.com`; the administration origin is not added.

## Release preparation

`store-listing.json` contains Arabic and English store text, support, privacy and
account-deletion links. Native build/signature checks do not prove actual phone behavior:
test the Play-installed version on Android (Google login, location, maps, directions,
sharing, Back, offline favorites, dark mode, and friend/outing links) before production.
No Android device was attached during the initial build.

Before production, finish the Play store listing/assets, app access instructions,
content rating, target audience, Data safety, account deletion and any account-level tasks.
The account currently requests a trader-status declaration by February 2027; its legal
status must be declared by the owner. The account predates the November 2023 personal
account testing rules; do not claim a mandatory 12-tester/14-day requirement without a
matching requirement in this account's Console.

## Tooling audit

Bubblewrap's current npm graph contains upstream advisories in build-only archive and
image tools (`extract-zip`, `tar`, `file-type`, and others). These npm packages are not
included in the Android APK/AAB or website. Dependencies are locked and installation
scripts disabled. Android/JDK archives were verified and unpacked with PowerShell,
not Bubblewrap's old archive installers. Only this site's known PNG icons are used for
generation. Do not run the tool on untrusted manifests, images or archives. Review the
upstream advisories when updating the tooling; do not use `npm audit fix --force` to
downgrade Bubblewrap to an incompatible release.
