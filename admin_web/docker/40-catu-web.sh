#!/bin/sh
# Dijalankan entrypoint nginx saat container mulai: mengisi konfigurasi web dari environment dan menyiapkan penerusan (proxy).
set -eu
: "${PUBLIC_API_URL:?PUBLIC_API_URL must be configured for the Admin Web container}"
: "${PUBLIC_APK_URL:?PUBLIC_APK_URL must be configured for the Admin Web container}"
HTML=/usr/share/nginx/html

# '<' di-escape agar nilai environment tidak dapat menutup tag <script>.
CONFIG=$(jq -cn --arg nodeEnv "${NODE_ENV:-production}" --arg apiBaseUrl "$PUBLIC_API_URL" --arg apkDownloadUrl "$PUBLIC_APK_URL" \
  --arg envName "${PUBLIC_ENV_NAME:-}" --arg storagePrefix "${PUBLIC_STORAGE_PREFIX:-}" '$ARGS.named' | sed 's/</\\u003c/g')
CONFIG="$CONFIG" awk '{ i = index($0, "__CATU_RUNTIME_CONFIG__"); if (i) print substr($0, 1, i - 1) ENVIRON["CONFIG"] substr($0, i + 23); else print }' \
  /etc/catu/index.html > "$HTML/index.html"

# catu_backend, bukan "backend": di shared-network nama "backend" dipakai stack produksi DAN dev, sehingga permintaan bisa nyasar.
BACKEND="${INTERNAL_BACKEND_URL:-http://catu_backend:3000}"
DEV_API="${DEV_BACKEND_URL:-}"
DEV_WEB="${DEV_WEB_URL:-}"
# Gerbang /dev hanya aktif bila kedua alamat diisi.
if [ -z "$DEV_API" ] || [ -z "$DEV_WEB" ]; then DEV_API=""; DEV_WEB=""; fi
for u in "$BACKEND" "$DEV_API" "$DEV_WEB"; do
  case "$u" in ""|http://*|https://*) ;; *) echo "Alamat tujuan tidak sah: $u" >&2; exit 1 ;; esac
done
sed -e "s|@BACKEND@|${BACKEND%/}|g" -e "s|@DEV_API@|${DEV_API%/}|g" -e "s|@DEV_WEB@|${DEV_WEB%/}|g" \
  /etc/catu/nginx.conf.template > /etc/nginx/conf.d/default.conf
