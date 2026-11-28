# Security Policy

The Touchque Mobile SDK makes your app the approver of your users' sign-ins and other sensitive actions. We take
reports about this SDK seriously and will respond quickly.

## Reporting a vulnerability

**Do not open a public GitHub issue for a security report.**

Email **security@touchque.com** with:

- A description of the issue and its impact.
- Steps to reproduce (a minimal example is ideal).
- The version affected.

We aim to acknowledge reports within 2 business days and to ship a fix or mitigation within 90 days of a confirmed
report, sooner when the severity calls for it. We'll credit you in the release notes unless you ask us not to.

## Scope

In scope: this package (@touchque/react-native) and its published releases: the JavaScript layer, the native glue in
`ios/` and `android/`, and the Expo config plugin.

The native SDKs it wraps have their own repositories, [touchque-ios](https://github.com/Touchque/touchque-ios) and
[touchque-android](https://github.com/Touchque/touchque-android). The Touchque API, the dashboard and the Touchque
Authenticator app are out of scope here. Report all of them to the same address.

## Supported versions

We support the latest major version. Fixes for older majors are made at our discretion, by severity.
