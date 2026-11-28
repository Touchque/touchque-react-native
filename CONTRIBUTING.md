# Contributing

Thanks for considering a contribution to `@touchque/react-native`.

## Setup

```bash
npm ci
```

## Running tests

```bash
npm run typecheck   # the source and the tests
npm test
npm run build
```

`npm test` runs the JavaScript layer against a stand-in native module (`test/react-native.ts`) and runs the Expo
config plugin through Expo's own mods on a copy of the Expo project template (`test/fixtures`). The native work is
tested in [touchque-ios](https://github.com/Touchque/touchque-ios) and
[touchque-android](https://github.com/Touchque/touchque-android).

To try a change in an app, see [example/README.md](./example/README.md).

## Making a change

1. Add tests. A behaviour change without a test won't be merged.
2. Add a line to `CHANGELOG.md` (Keep a Changelog format) under its topmost section: the next release's heading,
   `## [x.y.z] — Unreleased` (today `## [1.0.0] — Unreleased`). After a release, the first change starts a new
   `## [Unreleased]` section above the released one.
3. Keep code, comments, docs and error messages in English.
4. A change that needs a new native SDK version goes to touchque-ios or touchque-android first; link that pull
   request here.

## Pull requests

- Describe what changed and why. If it's a breaking change, say so and explain the migration.
- CI must pass.

## Releasing

Touchque maintainers publish releases to npm with their own release tooling; this repository has no publish
workflow. A release:

1. dates the version's heading in `CHANGELOG.md` (`## [x.y.z] — YYYY-MM-DD`);
2. waits for the native SDKs it installs: the `touchque-ios` tag the Expo plugin and the podspec name, and the
   `com.touchque:touchque-android` version in `android/build.gradle` on Maven Central;
3. tags the release commit with the plain version from `package.json` (`1.0.0`, no `v`);
4. publishes that commit to npm with provenance.

## Reporting a security issue

Please don't open a public issue: see [SECURITY.md](./SECURITY.md).
