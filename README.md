# Cash

A React Native CLI app for Android and iOS with an English interface and a shared SQLite demo ledger. Users create an account with a name, email, phone number and password, sign in with the email and password, and get their own empty demo wallet. The original sample wallet (৳12,000 in simulated deposits and ৳450 in trade profits) remains available in the Admin console. Currency ledgers are independent, with two decimals for BDT and INR and up to six for USDT.

## Run locally

Use Node 24 or later, Xcode and CocoaPods for iOS, or Android Studio with the Android SDK for Android. Start the API and Metro in separate terminals.

```sh
npm install
npm run server
```

```sh
npm start
```

With an Android emulator running, use `npm run android`. For the iOS simulator, run `pod install --project-directory=ios` followed by `npm run ios`. For a USB-connected Android phone with USB debugging enabled, run `adb reverse tcp:4100 tcp:4100` before `npm run android`. The Android emulator can also reach the host via 10.0.2.2:4100. The iOS simulator uses 127.0.0.1:4100.

## Accounts and limits

Email addresses and phone numbers are not verified. Administrators can see each user's name, email and phone number in the Admin console. Passwords are hashed with scrypt. Sessions last up to 30 days on the server; the app stores the session token (not the password) in the iOS Keychain or Android Keystore-backed storage and restores it on launch. Signing out or an expired session removes it. iOS may keep the saved session after the app is uninstalled. The trade rate applies equally to every user.

Limits per client address: 5 wrong admin keys in 15 minutes, 20 failed logins in 15 minutes, 10 registrations an hour, and 300 unauthenticated requests a minute. Each email allows 10 failed logins in 15 minutes and each signed-in user 120 requests a minute. Counters reset when the server restarts.

Behind a reverse proxy that appends the client address to X-Forwarded-For, set CASH_TRUST_PROXY=1. Only the last address is used. Without it, all clients behind the proxy share the address limits. Leave it unset if clients can reach the server without the proxy.

## Admin website

Open `/console` on the server (locally http://127.0.0.1:4100/console) and enter the admin key. The console covers users, deposit and withdrawal approvals, the shared trade rate, app settings, support requests, accounting, and the audit log, with CSV export. The administrator creates manager accounts under **Managers and permissions** and assigns which menus and actions each manager can use. Managers use **Manager sign-in** with their email and password. Admins can edit, block, sign out, reset the password of or delete an account. Deleting removes personal details and keeps an anonymous ledger. Console sessions last up to eight hours and survive a page reload. Lock the console or sign out to end the session. Serve it only over HTTPS and restrict `/console` and `/admin/` at the proxy where possible; the mobile Admin tab also uses `/admin/`.

## Demo controls

The server prints its generated admin key when it starts. Enter that key under Admin. Set CASH_ADMIN_PIN before starting the server to supply your own key. CASH_DB overrides the database location (default server/cash.sqlite).

- Deposit submits a selected preset for review. Approval credits the demo wallet.
- Trade shows the administrator's signed return before confirmation. A ৳1,000 stake at +6.25% credits ৳62.50. The server settles the signed result in integer paisa, rounding its absolute value to the nearest paisa. A rate change invalidates a stale trade quote.
- A withdrawal request reserves the amount against new withdrawals and trades. Approval deducts it from the wallet balance. Declining releases the reservation. Activity shows pending requests and decisions.
- The app refreshes from the shared API while in the foreground and when brought back to the foreground. Pull down to refresh on demand.
- App settings control the in-app name, default currency, enabled features, deposit presets, payment instructions, and the dashboard trader card. The trader name, title, market, and photo are editable for each currency. Android and iOS launcher labels are build-time settings.
- The trade rate can change once per calendar day in Asia/Dhaka. The current rate stays in effect until changed.
- In the app, the message icon opens a support request form. The Support menu shows each request’s status and any reply from the console.
- The accounting console records deposits, other income, expenses, and signed balance adjustments. Corrections use offsetting entries, and admin changes appear in the audit history. Net P/L equals realized trade results plus other income minus expenses. Deposits, withdrawals, and balance adjustments affect available funds.

This is a demonstration with simulated wallets. Deposits and withdrawals are simulated. Each currency has its own balance. Live bKash payments, reconciliation, and production deployment are outside this demo.

## Android release APK

The release bundles its JavaScript and connects to `https://topup.crazysolve.com` over HTTPS. A phone with the debug version already installed requires removal of that version before installing the release because their signing certificates differ. Wallets are stored by the server.

Build from the `android` directory with `./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,x86_64`. The signed file is written to `app/build/outputs/apk/release/app-release.apk`. Back up the private `android/signing` directory securely to sign future updates with the same certificate.
