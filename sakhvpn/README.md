# SakhVPN — Android beta

A standalone Android VPN client for the existing GForce infrastructure. Original yellow/black interface and the official embeddable WireGuard tunnel library. Does not change the existing bot, subscriptions or server configuration.

- Android 8.0+ (API 26). Android 15 target API. Import one-peer WireGuard configuration from a file or scan the QR code. Existing GForce profiles are supported. Add more individually issued country profiles as servers become available.
- Connect/disconnect with Android's VPN permission. Shows actual tunnel state, latest WireGuard handshake and received/sent traffic; tunnel up does not mean every website is reachable.
- Direct HTTPS latency from the underlying validated network to the server's IP (/gforce-ping), with normal certificate and host validation, no redirect, no user key. Warmup followed by three measurements; median of valid results. Refresh every 30 seconds in the foreground. Auto-select only after measuring imported profiles, without connecting automatically.
- If a probe is unreachable, certificate invalid or not deployed, display no measurement. Only global IPv4 literal endpoints are probed in this beta.
- Configs encrypted using Android Keystore AES-GCM; Android backup disabled. No analytics, account secrets, hardcoded client credentials, or remote config upload. Always use the profile issued for your own device; turn off the old WireGuard app before connecting. Deletion is local only, subscription is unchanged.
- Choose region at import; existing Netherlands IP is recognized. New JP/SG/DE servers are not provisioned by this app.
- Current integration uses import from GForce; automatic account enrollment, payment integration, production signing/release, and on-device testing are future work.

## Build
Use Android Studio (AGP 8.13.2), Android SDK 36, JDK 17, Gradle 8.13.
```
gradle :app:testDebugUnitTest :app:assembleDebug
```
Test APK is debug-signed; not a production release. Expected artifact: app/build/outputs/apk/debug/app-debug.apk. Do not distribute to production clients before physical-device VPN testing and release signing.
Dependencies: official WireGuard tunnel, ZXing Android Embedded; both Apache-2.0. References: https://www.wireguard.com/embedding/ and https://github.com/journeyapps/zxing-android-embedded.

## 0.1.1 beta
New SakhVPN emblem based on Natural Earth 1:10m public-domain land polygons; coastlines simplified for icon size, geographic locations retained. https://www.naturalearthdata.com/
The APK is still debug-signed. Different CI builds may have different signing certificates; securely save your original .conf or QR before any reinstall. Do not uninstall an existing working client until you have a usable backup.
