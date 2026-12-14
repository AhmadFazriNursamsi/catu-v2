-- 0011_pengurus_jabatan_history: riwayat jabatan Pengurus Lingkungan (Ketua/Wakil/Sekretaris/Bendahara) dan Koordinator.
-- Saat jabatan berakhir (tanggal selesai lewat, dinonaktifkan admin, diganti, pindah tempat, atau akun tidak lagi disetujui)
-- satu baris dicatat di sini, lalu akun otomatis menjadi Umat biasa. Nama tempat disalin (snapshot). Idempoten.
CREATE TABLE IF NOT EXISTS public.pengurus_jabatan_history (
  id serial PRIMARY KEY,
  user_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  role_code varchar(30) NOT NULL,
  jabatan varchar(100),
  keuskupan_id integer REFERENCES public.keuskupan(id) ON DELETE SET NULL,
  keuskupan_name varchar(255),
  paroki_id integer REFERENCES public.paroki(id) ON DELETE SET NULL,
  paroki_name varchar(255),
  lingkungan_id integer REFERENCES public.lingkungan(id) ON DELETE SET NULL,
  lingkungan_name varchar(255),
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

CREATE INDEX IF NOT EXISTS idx_pengurus_jabatan_history_user ON public.pengurus_jabatan_history (user_id);
CREATE INDEX IF NOT EXISTS idx_pengurus_jabatan_history_keuskupan ON public.pengurus_jabatan_history (keuskupan_id);
CREATE INDEX IF NOT EXISTS idx_pengurus_jabatan_history_paroki ON public.pengurus_jabatan_history (paroki_id);
CREATE INDEX IF NOT EXISTS idx_pengurus_jabatan_history_lingkungan ON public.pengurus_jabatan_history (lingkungan_id);
CREATE INDEX IF NOT EXISTS idx_pengurus_jabatan_history_ended_by ON public.pengurus_jabatan_history (ended_by_user_id);

CREATE OR REPLACE TRIGGER trg_pengurus_jabatan_history_updated_at BEFORE UPDATE ON public.pengurus_jabatan_history
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();
