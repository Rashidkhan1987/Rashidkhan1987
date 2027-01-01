# SakhVPN — Android beta

A standalone Android VPN client for the existing GForce infrastructure. Original yellow/black interface and the official embeddable WireGuard tunnel library. Does not change the existing bot, subscriptions or server configuration.

- Android 8.0+ (API 26). Android 15 target API. Import one-peer WireGuard configuration from a file or scan the QR code. Existing GForce profiles are supported. Add more individually issued country profiles as servers become available.
- Connect/disconnect with Android's VPN permission. Shows actual tunnel state, latest WireGuard handshake and received/sent traffic; tunnel up does not mean every website is reachable.
- Direct HTTPS latency from the underlying validated network to the server's IP (/gforce-ping), with normal certificate and host validation, no redirect, no user key. Warmup followed by three measurements per distinct host; median of valid results. Refresh every 60 seconds in the foreground, keeping the most recent measured value visible. Auto-select may use measurements from the past minute, without connecting automatically.
- If a probe is unreachable, certificate invalid or not deployed, display no measurement. Only global IPv4 literal endpoints are probed in this beta.
- Configs encrypted using Android Keystore AES-GCM; Android backup disabled. No analytics, account secrets, hardcoded client credentials, or remote config upload. Always use the profile issued for your own device; turn off the old WireGuard app before connecting. Deletion is local only, subscription is unchanged.
- Choose region at import for unrecognized endpoints; existing Netherlands and Japan IPs are recognized automatically. New servers are not provisioned by this app.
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

## Permanent signing (0.1.2 onward)
The adaptive launcher icon has a white background and a larger yellow shield; the in-app emblem is unchanged. The public APK must be a release build signed by the permanent SakhVPN certificate. The previous CI debug certificates cannot sign an in-place upgrade to this release. Save the currently valid profile first, reinstall once, and keep the same app ID, signing key and increasing versionCode for future releases.

The owner runs `scripts/setup-signing.sh` once on a trusted machine with JDK 17+, GitHub CLI and OpenSSL after authenticating to the repository account. The script creates the password-protected PKCS12 keystore and sets three protected repository Actions secrets, without printing the key/password. It refuses to overwrite existing secrets. Keep an encrypted/offline backup of the keystore and password separately. Never commit the private key, password, or .conf files.

The workflow verifies the certificate fingerprint before and after signing, refuses to sign without all three secrets, and stores only the public fingerprint and signed APK. After the initial signed release, the committed certificate fingerprint prevents accidental signing-key changes.

## 0.1.3
Replace legacy embedded camera scanner with private CameraX capture using ZXing QR decoding. Supports camera permission denial and unavailable-camera fallback, plus offline QR import from a saved image. QR decoding and .conf import use the same validated encrypted profile storage. No profile data is uploaded or logged.

## 0.1.4 experimental TCP mode
WireGuard remains the encrypted VPN protocol, with optional TLS/443 transport for the existing GForce Netherlands UDP/51821 profiles. The stored profile/keys are unchanged. Only validated physical-network sockets connect to the TLS relay; certificate and IP identity are checked. The local UDP relay is bound to loopback. Auto checks actual tunneled HTTPS to the project's own static connectivity endpoint on connection; it attempts TCP if direct WireGuard fails. TCP reconnects its transport on socket failure. Auto does not promise seamless handovers or verified internet on every network; reconnect after a network change if needed. Default remains direct WireGuard. TCP must first be enabled on the server by the administrator.
The installer replaces only the known HTTPS ping implementation, preserves the original service/certificate renewal, and restores the prior source if the local TLS/ping/upgrade checks fail. No WireGuard service restart, profile regeneration, port forwarding changes, or subscription changes. WireGuard packets remain end-to-end encrypted. The TCP relay is an experiment, not OpenVPN; test on real devices and target Wi-Fi before wider distribution.

## Prepared regional TCP support (not released)
For a user-imported NL, JP, SG or DE profile with a global IPv4 endpoint on UDP 51821, TCP connects to that same endpoint's TLS/443 and verifies its certificate and upgrade response. The existing NL address remains supported. Other profiles and local/private IPs are not eligible. No server or account credentials are contained in the app. TCP requires an independently provisioned GForce node with the regional HTTPS/TCP installer. Actual connectivity and release signing must be tested before publishing an updated APK.

## 0.1.10 — subscription recovery and connectivity diagnostics
- Disconnect before choosing **Отвязать подписку** under locations, or long-press a managed location. This removes the encrypted subscription and its country profiles locally only. It does not request server-side revocation, change the subscription expiration, or erase manually imported profiles. To link again, use Gsport VPN → Добавить или восстановить телефон → Восстановить устройство and select the same device slot; this explicitly rotates that slot's key. Wait for node synchronization before testing.
- **Проверить интернет через VPN** repeats the VPN-bound HTTPS check without resetting the tunnel. The probe may select an Android VPN network even before it becomes the default route, but never substitutes a direct route. An unsuccessful check is shown separately from the tunnel/handshake state. This is diagnostic, not a guarantee that any third-party site works.
- Release verification: test that manual profiles survive unlink, a second subscription device is unaffected, the removed countries stay absent after restart, and the same slot can be restored. Perform device tests over Wi-Fi and cellular for both regions and transport modes, checking actual site traffic as well as the handshake. Do not publish an unverified APK.
