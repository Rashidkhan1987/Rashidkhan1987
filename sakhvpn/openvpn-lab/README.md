# OpenVPN TCP laboratory — not a release
A separate native-core experiment for the existing standalone SakhVPN Android app.
The production WireGuard and TCP relay are unchanged.

- Official OpenVPN 3 core: commit `ec2e6b347a57d2974f75b36c8483a18a78093979`, chosen under MPL-2.0 (see upstream LICENSE.md).
- Dependencies: vcpkg baseline `69a1a33b4ba2b21e392c17e215ff637290778a97`.
- CI builds an ARM64 JNI shared library with the Android NDK. The small JNI entry point only exercises the native configuration parser if called by an Android test. Compilation is not execution or a working VPN. No production signing secrets are used.
- `server-smoke.sh` creates two temporary Linux network namespaces, a veth link, temporary CA and TLS keys; tests authenticated OpenVPN TCP with TLS 1.3, sends a 64 KiB HTTP request and checks every returned byte, rejects an untrusted certificate, then cleans up. It does NOT test the actual Russian network, open a public port, or modify production peers. Run on a Linux test host with root, OpenVPN 2.6, iproute2, OpenSSL, Python 3 and curl.
- No APK release is generated from this branch.

## Remaining gates before a client release
1. Build and execute the native test on ARM64 Android; wire native OpenVPN 3 to an independently implemented Android VpnService, protected transport sockets, TUN ownership and cleanup; test lifecycle, network changes, DNS and IPv6 leak prevention.
2. Add a separate authenticated credential enrollment path using existing Gsport managed account access, unique short-lived client credentials, server-side revocation and no reuse of WireGuard keys. Ensure revoked accounts cannot establish or retain a connection.
3. Stage an opt-in service on an unused listener with independent firewall and scoped NAT; no disruption of existing peers or TLS 443 service. Provision only a consenting test profile.
4. Verify real tunneled HTTPS traffic and DNS (not just handshake) from test devices; test both the owner's network and the affected Russian network explicitly. Only after a successful client test promote and sign an APK.
