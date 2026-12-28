# Arsitektur

Web admin dan aplikasi mobile tidak mengakses database secara langsung. Keduanya memakai REST API dari backend.

| Dari | Ke | Untuk |
| --- | --- | --- |
| Web admin | Backend | Mengelola pengguna, pelayanan, dan data master |
| Mobile | Backend | Pelayanan, obrolan, notifikasi, dan berita |
| Backend | PostgreSQL | Menyimpan data |
| Backend | WA-GATE | Mengirim pesan WhatsApp, misalnya kode OTP |
| Backend | Firebase Cloud Messaging | Mengirim notifikasi ke HP |
| Backend | SearXNG | Mencari berita gereja |

## Database

Struktur database hanya diubah lewat migrasi di folder `backend/drizzle`. Panduannya ada di `backend/drizzle/README.md`.

## Keamanan API

Semua endpoint wajib login dengan token JWT, kecuali yang ditandai terbuka di kode. Hak akses diperiksa berdasarkan peran pengguna.
