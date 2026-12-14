-- 0010_romo_ketua_history: riwayat Romo yang pernah menjabat Ketua Romo Paroki / Ketua Romo Ordo.
-- Saat jabatan Ketua berakhir (tanggal selesai lewat, dinonaktifkan admin, diganti jadi Romo biasa, pindah tempat,
-- atau akun tidak lagi disetujui) satu baris dicatat di sini, lalu Romo otomatis menjadi Romo biasa.
-- Nama paroki/ordo disalin (snapshot) agar riwayat tetap terbaca walau data master berubah. Idempoten.
CREATE TABLE IF NOT EXISTS public.romo_ketua_history (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  role_code varchar(30) NOT NULL,
  paroki_id integer REFERENCES public.paroki(id) ON DELETE SET NULL,
  paroki_name varchar(255),
  ordo_id integer REFERENCES public.ordo(id) ON DELETE SET NULL,
  ordo_name varchar(255),
  romo_position varchar(100),
  jabatan_start_year integer,
  jabatan_end_year integer,
  jabatan_start_date varchar(20),
  jabatan_end_date varchar(20),
  ended_reason varchar(40) NOT NULL,
  ended_by_user_id integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  ended_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_romo_ketua_history_user ON public.romo_ketua_history (user_id);
CREATE INDEX IF NOT EXISTS idx_romo_ketua_history_paroki ON public.romo_ketua_history (paroki_id);
CREATE INDEX IF NOT EXISTS idx_romo_ketua_history_ordo ON public.romo_ketua_history (ordo_id);
CREATE INDEX IF NOT EXISTS idx_romo_ketua_history_ended_by ON public.romo_ketua_history (ended_by_user_id);

CREATE OR REPLACE TRIGGER trg_romo_ketua_history_updated_at BEFORE UPDATE ON public.romo_ketua_history
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();
