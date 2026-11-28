# Changelog

All notable changes to this project will be documented in this file. The
format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] — 2026-11-28

First release of the Touchque Mobile SDK for React Native: your own app approves for your users. It is a thin layer
over the native Touchque iOS SDK (`Touchque` pod, tag `1.0.0`) and Android SDK (`com.touchque:touchque-android:1.0.0`).

### Added
- `Touchque.configure`, `enroll`, `unenroll`, `refreshEnrollment`, `setPushToken`, `handlePush`, `isTouchquePush`,
  `connect` and `disconnect`. `configure` refuses a `baseUrl` that is not https with the code `insecure_base_url` (a
  debug build also takes plain http to `localhost`, `127.0.0.1`, `[::1]` and `10.0.2.2`).
- Approvals: `approve` (number matching, typed-back codes, Second Thought answers), `reject` (`decline`, `not_me`,
  `coached`), `reconfirm` and `postponeReconfirmation` for "Was this you?". A `refused` outcome says with `retryable`
  whether the request stays open for another try.
- Offline: `offlineCode`, `startOfflineCodes` (codes that refresh after one biometric prompt), `openOfflineQR` and
  `offlineQRCode`, with the error codes `offline_not_ready`, `offline_qr_invalid`, `not_for_this_phone` and
  `offline_keys_renewed`.
- The drop-in native approval screens in your brand: `presentApprovals(theme)`, `dismissApprovals` and
  `showOfflineCode(theme)`, with colours, corner radius, display name, logo and any text (`strings`). Every screen
  ends with a small "Secured by Touchque" line.
- React hooks `useTouchque()` and `useTouchqueRequests()`, `getState`, `refreshState` and `addListener` for the
  `state`, `request`, `outcome` and `unenrolled` events.
- `TouchqueError` with a stable `code` (`tls_pin_mismatch` when the TLS pins of touchque.com don't match), and
  `featureRefusal` (`off`, `not_in_plan`, `read_only`) when the Mobile SDK is not enabled for the workspace.
- Expo config plugin (`"plugins": ["@touchque/react-native"]`): the Face ID text, the `remote-notification`
  background mode, the Touchque pod line, an iOS deployment target of at least 16.0 and an Android
  `minSdkVersion` of at least 26, never lowering a higher value. `androidMavenLocal` takes only the `com.touchque`
  group from the local Maven repository.
- An example app (`example/`) with its demo backend for a separate test workspace (`example/backend/server.mjs`).
