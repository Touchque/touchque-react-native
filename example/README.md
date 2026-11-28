# Demo Shop (React Native)

A small shop app that is its customers' approver, built with `@touchque/react-native` from this repository. It shows:

- sign-in and "Approve with this phone" (enrollment);
- a protected change of the delivery address, approved with the drop-in native screens and number matching;
- the offline code screen;
- in debug builds on Android, a simulated phone call to see Vishing Shield.

The app uses the package's source one folder up (`react-native.config.js` links its native code and `metro.config.js`
its TypeScript), so a change to the package shows up here without publishing it.

## What you need

- **A separate test workspace.** A Touchque workspace with no real users and the Mobile SDK turned on, and an API
  key for it. The demo backend's sign-in takes any e-mail address and nothing else, so anyone who can reach it can ask
  enrollment tokens and approvals in that workspace.
- Optionally, the app registered in the workspace's Mobile SDK settings (iOS app ID, Android package and signing
  certificate: then only this app can enroll, and it can be proven genuine), and your push keys if Touchque should
  send the pushes. See https://support.touchque.com/docs.
- Node.js 22 or later, Xcode with CocoaPods for iOS, Android Studio for Android.

## The backend

[`backend/server.mjs`](backend/server.mjs) is the Demo Shop backend that all the Touchque Mobile SDK example apps
use: one file, Node.js 22 or later, nothing to install. It plays the shop: its own (demo) customer sign-in, the
Touchque API key that never leaves the server, the partner calls of the Mobile SDK and the webhooks Touchque sends.

```sh
cd backend
TQ_API_KEY=<API key> TQ_API_SECRET=<its secret> TQ_WEBHOOK_SECRET=<webhook signing secret> node server.mjs
```

It prints the address it listens on: 127.0.0.1, port 4600, unless you set `HOST` and `PORT`.

### Environment

| Variable | Required | Default | What it is |
|---|---|---|---|
| `TQ_API_KEY` | yes | | An API key of your test workspace: [Touchque dashboard](https://dashboard.touchque.com) → 2FA API → API keys. |
| `TQ_API_SECRET` | yes | | That key's secret, shown once when the key is made. |
| `TQ_WEBHOOK_SECRET` | for webhooks | | The workspace's webhook signing secret: **Signing secret** under 2FA API → Webhooks (owners and admins can reveal it). It is not the API key's secret. Without it, the backend refuses every webhook (503). |
| `TQ_API_URL` | no | `https://api.touchque.com` | The Touchque API. https only; plain http only for a loopback address. |
| `HOST` | no | `127.0.0.1` | The address it listens on. Any address that is not a loopback address prints a warning: use `0.0.0.0` only on a network you trust. |
| `PORT` | no | `4600` | The port it listens on. |
| `DEMO_NONCRITICAL` | no | | `1` makes both demo action types non-critical, for tries on a simulator or emulator only: Touchque refuses critical approvals from those ("This phone cannot approve critical actions: emulator"). Touchque then asks for a number only when the workspace's policy or its risk checks ask for one. A critical approval needs a real phone. |

### Routes

The app calls the first four. Requests and answers are JSON; after sign-in, the app sends
`Authorization: Bearer <session>`.

| Route | Request | Answer | What the backend does |
|---|---|---|---|
| `POST /demo/session` | `{ "email" }` | `200 { "session", "email" }` | The shop's own sign-in. A demo: any e-mail address, nothing else. |
| `POST /demo/mobile/enroll` | `{ "replace"?: true }` | `201 { "enrollmentToken", "expiresAt" }` | `POST /mobile/enrollments` for the signed-in customer: a one-time token the app hands to the SDK's enroll. `409 already_enrolled` when another phone approves for the customer; `replace: true` is taken only within 5 minutes of the sign-in (else `403 sign_in_again`). |
| `POST /demo/address` | `{ "address" }` (1 to 120 characters) | `200 { "requestId", "number" }` | `POST /login/request` with the action type `DEMO_SHOP_CHANGE_ADDRESS` and the detail "New delivery address". `number` is the number to show for number matching, or `null`. |
| `GET /demo/requests/{requestId}` | | `200 { "requestId", "status" }` | `GET /login/status/{requestId}`, for a request this backend asked for the signed-in customer. `status`: `PENDING`, `CONFIRMED`, `REJECTED`, `EXPIRED`. |
| `GET /demo/mobile/devices` | | `200 { "devices": [{ "deviceId", "platform", "status", "enrolledAt", "lastSeenAt" }] }` | `GET /mobile/devices?externalUsername=...`: the phones that approve for the signed-in customer (a signed call with a query string). |
| `GET /` | | the shop's web page | A checkout: sign in with an e-mail address, pay, approve in the app. |
| `POST /demo/web/checkout` | `{}` | `200 { "requestId", "number" }` | `POST /login/request` with the action type `DEMO_SHOP_PAYMENT` (merchant, amount, items) for the signed-in customer. |
| `POST /webhooks/touchque` | a Touchque webhook | `200 { "ok": true }` | Checks the signature, the time and the `jti`, then logs the event. `401` when it is not from Touchque or is too old, `503` without `TQ_WEBHOOK_SECRET`. |

The backend signs its Touchque calls itself (HMAC-SHA256 over `METHOD:PATH_WITH_QUERY:TIMESTAMP:NONCE:SHA256(BODY)`)
so that it needs nothing installed. A real backend uses a Touchque server SDK, which signs for it; the enrollment
token is `createEnrollment` (Node, PHP, Java), `create_enrollment` (Python, Ruby), `Mobile.CreateEnrollment` (Go) or
`Mobile.CreateEnrollmentAsync` (.NET).

The backend's own errors are `{ "code", "error" }`:

| Status | `code` | When |
|---|---|---|
| 400 | `invalid_json`, `invalid_email`, `invalid_address` | The body is not what the route takes. |
| 401 | `not_signed_in` | No session, or an unknown or expired one. Sessions last 12 hours and live in memory: a restart signs everyone out. |
| 403 | `sign_in_again` | `replace: true` more than 5 minutes after the sign-in. |
| 404 | `not_found` | No such route, or not a request of this customer (also after a restart). |
| 413 | `body_too_large` | A body over 64 KB. |
| 415 | `unsupported_media_type` | A POST without `Content-Type: application/json`. |
| 429 | `rate_limited` | More than 10 approvals for one customer, or 30 from one network address, in 10 minutes. `Retry-After` says when to try again. |
| 500 | `internal_error` | The backend failed; its log says where. |
| 502 | `touchque_unavailable` | Touchque could not be reached, or refused the shop's own API key; the log says why. |

Touchque's refusals about the customer are passed on with Touchque's status and its `code`, `error` and `message`,
for example:

- `403` with `error` `feature_off`, `feature_not_in_plan` or `feature_read_only`: the Mobile SDK is not on for the
  workspace. The app then says that approving in the app is not available yet.
- `409` `already_enrolled`: another phone approves for the customer. The app asks "Another phone approves for you.
  Move approvals to this phone?" and only then sends `replace: true`.
- `409` `account_frozen`: the customer reported a request as not theirs; `replace: true` after checking who they are.
- `404` `device_not_linked`: no phone approves for the customer yet.
- `403` `blocked`, `423` `frozen`, `429` `rate_limited`: Touchque refused this approval.

### Safety

- **Its own customers only.** Every customer is `demo-shop:<e-mail>` at Touchque (the `externalUsername` of every
  call), so the demo cannot act on another user of the workspace. Its action types are `DEMO_SHOP_CHANGE_ADDRESS` and
  `DEMO_SHOP_PAYMENT`, both critical (number matching); the first approval creates them in the workspace. Touchque refuses a critical
  approval from a simulator or emulator, so a critical approval needs a real phone; `DEMO_NONCRITICAL=1` makes both
  types non-critical for simulator and emulator tries only.
- **Loopback by default.** It listens on 127.0.0.1 unless `HOST` is set, and warns when `HOST` is not a loopback
  address.
- **Moving approvals to a new phone.** `replace: true` makes whoever spends the token the customer's approver and
  stops the old phone. The backend takes it only within 5 minutes of the sign-in. A production app checks the
  customer again (a fresh sign-in or a step-up) before it asks Touchque for `replace`.
- **Push limits.** An approval needs a signed-in customer: at most 10 per customer and 30 per network address in 10
  minutes.
- **Webhooks** are checked over the raw body: the HMAC-SHA256 signature with `TQ_WEBHOOK_SECRET` (a timing-safe
  comparison), the signed `timestamp` within 300 seconds of now, and each `jti` only once (remembered for 600 seconds).
- **Little to leak.** Bodies over 64 KB are refused, clients get generic errors, and the log shows ids and masked
  addresses (`a***@example.com`), never secrets, push tokens or whole e-mail addresses.
- **The customer's address.** The `clientIp` the backend sends to Touchque is the address of the connection. Behind a
  reverse proxy or a tunnel that is the proxy's address; a real shop takes the customer's address from the header its
  own proxy sets, never from a header any client can send.

### Reaching it from a phone

`PORT` below is 4600 unless you set it. Set `SHOP_URL` in [config.ts](config.ts) to the address:

- **iOS simulator:** `http://localhost:PORT` (the simulator shares your Mac's network).
- **Android emulator:** `http://10.0.2.2:PORT`, the emulator's address for your computer's loopback.
- **Android phone on USB:** `adb reverse tcp:PORT tcp:PORT`, then `http://localhost:PORT` on the phone. The backend
  stays on 127.0.0.1.
- **A real phone:** either start the backend with `HOST=0.0.0.0` on a network you trust and use your computer's
  address on that network, or keep the default `HOST` and reach it through an https tunnel to 127.0.0.1.

Plain http works only where the app allows it, and only for development; release builds need https:

- iOS: the app's `Info.plist` keeps React Native's `NSAllowsLocalNetworking`, which lets it use plain http to
  `localhost` and other local names (such as your Mac's `.local` name). Remove it before you ship an app.
- Android: React Native's template allows plain http (cleartext traffic) in debug builds only.

### Webhooks

The app works without webhooks: while it is open, requests reach it over the SDK's own encrypted connection. To see
what Touchque sends (`MOBILE_PUSH` when a request needs a push, `DEVICE_LINKED`, each decision):

1. Give the backend an https address, for example an https tunnel to 127.0.0.1: Touchque sends webhooks only to
   https URLs.
2. In the Touchque dashboard, under 2FA API → Webhooks, set the callback URL to
   `https://<that address>/webhooks/touchque`. A workspace has one webhook URL, so this replaces the one it had: one
   more reason for a separate test workspace.
3. On the same page, reveal the **Signing secret** and start the backend with it as `TQ_WEBHOOK_SECRET`.

The backend only logs each event. A real shop turns `MOBILE_PUSH` into a notification with its own APNs or FCM key
(its `alert` is a suggested English text: send your own; the server SDKs' push helper reads the webhook:
`mobilePushFromWebhook` in Node, `mobile_push_from_webhook` in Python, `MobilePushFromWebhook` in Go,
`Mobile::pushFromWebhook` in PHP, `Mobile.pushFromWebhook` in Java, `Mobile.push_from_webhook` in Ruby,
`MobileResource.PushFromWebhook` in .NET), or adds its push key to the workspace's Mobile SDK settings (the Mobile SDK
page of the Touchque dashboard) so that Touchque sends the push itself.

## Run it

1. Start the backend (above) and set `SHOP_URL` in [config.ts](config.ts) to its address (and `TOUCHQUE_URL` only if
   you use another Touchque API address).
2. Build the package once, in the repository root: `npm ci && npm run build` (the example's TypeScript reads its
   types from `../dist`).
3. Install the example: `cd example && npm ci`.
4. iOS: `cd ios && pod install && cd ..`, then `npm run ios`. Set your own team and bundle ID in Xcode to run it on a
   device.
5. Android: `npm run android`.

Sign in with any e-mail address, tap "Approve with this phone", then "Change delivery address": the approval comes up
over the app. If another phone already approves for that address, the app asks "Another phone approves for you. Move
approvals to this phone?" and moves them only when you say so (`replace: true`). A production app checks the user
again (a fresh sign-in or a step-up) before it asks its backend for `replace`, because `replace` makes whoever spends
the token the user's approver.

Both demo action types are critical, and Touchque refuses a critical approval from a simulator or emulator ("This
phone cannot approve critical actions: emulator"). A critical approval needs a real phone. To try the whole flow on a
simulator or emulator, start the backend with `DEMO_NONCRITICAL=1`; it makes both types non-critical, for those tries
only.

The Android release build is signed with `android/app/debug.keystore`, React Native's public template debug key, so
that it builds out of the box. That key is no secret and proves nothing: sign your app with your own upload key before
you ship it, and never register this key's certificate in your workspace's Mobile SDK settings (`androidCerts`).

## A local build of the native SDKs

The native SDKs come from their releases: the `Touchque` pod from the touchque-ios git tag (see `ios/Podfile`) and
`com.touchque:touchque-android` from Maven Central. To try a local checkout instead:

- iOS: `TOUCHQUE_IOS_PATH=/path/to/touchque-ios pod install`.
- Android: run `./gradlew :touchque:publishToMavenLocal` in touchque-android, then build the example with
  `TOUCHQUE_ANDROID_MAVEN_LOCAL=true` in the environment (for example `TOUCHQUE_ANDROID_MAVEN_LOCAL=true npm run
  android`). Only the `com.touchque` group comes from your local Maven repository.
