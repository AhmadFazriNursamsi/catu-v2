# Menjalankan Lokal

## Backend dan web admin

Perlu Docker, serta PostgreSQL dan SearXNG yang sudah berjalan di jaringan Docker `shared-network`.

```bash
docker compose up -d --build
```

| Layanan | Alamat |
| --- | --- |
| Web admin | `http://localhost:8000` |
| Cek kesehatan backend | `http://localhost:8001/health` |
| Swagger | `http://localhost:8001/api/docs` |

## Aplikasi mobile

```bash
cd mobile
flutter pub get
flutter run --dart-define=CATU_API_URL="$CATU_API_URL"
```

Panduan lengkap ada di `README.md` repo.
