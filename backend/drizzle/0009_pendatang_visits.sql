-- 0009_pendatang_visits: Riwayat Kunjungan Umat Pendatang disimpan di server (sebelumnya hanya di HP sehingga hilang
-- saat pasang ulang / ganti HP / pindah paket Play Store). Satu baris per kunjungan; client_id = ID kunjungan dari aplikasi
-- (kunj_<milidetik>) yang juga tercatat di catatan pesanan [KunjunganId: ...]. Hapus = deleted_at (agar tidak muncul lagi
-- di HP lain). Idempoten.
CREATE TABLE IF NOT EXISTS public.pendatang_visits (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  client_id varchar(64) NOT NULL,
  visit_date varchar(40) NOT NULL DEFAULT '',
  provinsi varchar(150),
  kota varchar(150),
  alamat varchar(500) NOT NULL DEFAULT '',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_pendatang_visits_user_client UNIQUE (user_id, client_id)
);

CREATE OR REPLACE TRIGGER trg_pendatang_visits_updated_at BEFORE UPDATE ON public.pendatang_visits
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();
