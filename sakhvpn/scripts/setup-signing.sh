#!/usr/bin/env bash
# One-time owner-side setup. This script never prints private keys or passwords.
set -euo pipefail
umask 077
repo='Rashidkhan1987/Rashidkhan1987'
backup_dir="$HOME/.sakhvpn-signing"
key="$backup_dir/sakhvpn.p12"
password="$backup_dir/sakhvpn.password"
fingerprint="$backup_dir/certificate.sha256"
for cmd in gh keytool openssl base64 sha256sum; do
  command -v "$cmd" >/dev/null || { printf 'Missing dependency: %s\n' "$cmd" >&2; exit 1; }
done
login="$(gh api user --jq .login)"
if [[ "${login,,}" != 'rashidkhan1987' ]]; then
  echo 'Wrong GitHub account. Sign in to Rashidkhan1987. No changes made.' >&2
  exit 1
fi
names="$(gh api --paginate "repos/$repo/actions/secrets?per_page=100" --jq '.secrets[].name')"
needed=(SAKHVPN_KEYSTORE_BASE64 SAKHVPN_STORE_PASSWORD SAKHVPN_CERT_SHA256)
if [[ ! -d "$backup_dir" ]]; then
  for name in "${needed[@]}"; do
    if grep -Fxq "$name" <<< "$names"; then
      echo 'A signing secret already exists. Do not create another key. Restore the original local backup first.' >&2
      exit 1
    fi
  done
  mkdir -m 700 "$backup_dir"
  openssl rand -hex 32 > "$password"
  keytool -genkeypair -alias sakhvpn -keyalg RSA -keysize 3072 -sigalg SHA256withRSA -validity 10958 \
    -dname 'CN=SakhVPN, O=SakhVPN' -storetype PKCS12 -keystore "$key" \
    -storepass:file "$password" -keypass:file "$password" -noprompt
elif [[ ! -s "$key" || ! -s "$password" ]]; then
  echo 'The backup directory is incomplete. Stop; do not make a different key.' >&2
  exit 1
fi
chmod 700 "$backup_dir"
chmod 600 "$key" "$password"
keytool -exportcert -alias sakhvpn -keystore "$key" -storepass:file "$password" | sha256sum | cut -d' ' -f1 > "$fingerprint"
chmod 600 "$fingerprint"
# Never overwrite existing repository secrets. Partial setup can safely resume
# from the same local backup, and the workflow independently verifies the key.
if ! grep -Fxq SAKHVPN_KEYSTORE_BASE64 <<< "$names"; then
  base64 < "$key" | tr -d '\n' | gh secret set SAKHVPN_KEYSTORE_BASE64 --repo "$repo"
fi
if ! grep -Fxq SAKHVPN_STORE_PASSWORD <<< "$names"; then
  tr -d '\r\n' < "$password" | gh secret set SAKHVPN_STORE_PASSWORD --repo "$repo"
fi
if ! grep -Fxq SAKHVPN_CERT_SHA256 <<< "$names"; then
  tr -d '\r\n' < "$fingerprint" | gh secret set SAKHVPN_CERT_SHA256 --repo "$repo"
fi
new_names="$(gh api --paginate "repos/$repo/actions/secrets?per_page=100" --jq '.secrets[].name')"
for name in "${needed[@]}"; do grep -Fxq "$name" <<< "$new_names"; done
printf '\nSakhVPN signing secrets configured. Public certificate SHA-256: '
cat "$fingerprint"
printf 'Encrypted keystore and password are in %s (owner-only). Copy both to secure offline storage, separately. Do not publish or send them in chat.\n' "$backup_dir"
