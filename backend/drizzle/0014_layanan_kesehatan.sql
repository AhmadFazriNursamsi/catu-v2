-- 0014_layanan_kesehatan: Layanan Kesehatan Romo versi 1 — Dokter Relawan (umat berprofesi dokter, diverifikasi Admin lewat STR)
-- dan Permintaan Kunjungan (Romo meminta dokter datang). Konsultasi chat menyusul di versi berikutnya. Idempoten.

-- Keahlian dokter dikelola Admin (Dokter Umum, Dokter Gigi, Spesialis ...).
CREATE TABLE IF NOT EXISTS public.doctor_keahlian (
  id serial PRIMARY KEY,
  kode varchar(40) NOT NULL UNIQUE,
  nama varchar(100) NOT NULL,
  jenis varchar(20) NOT NULL CHECK (jenis IN ('UMUM', 'GIGI', 'SPESIALIS')),
  is_active boolean NOT NULL DEFAULT true,
  urutan integer NOT NULL DEFAULT 100,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_doctor_keahlian_updated_at BEFORE UPDATE ON public.doctor_keahlian
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();

INSERT INTO public.doctor_keahlian (kode, nama, jenis, urutan) VALUES
  ('UMUM', 'Dokter Umum', 'UMUM', 10),
  ('GIGI', 'Dokter Gigi', 'GIGI', 20),
  ('SP_PENYAKIT_DALAM', 'Spesialis Penyakit Dalam', 'SPESIALIS', 30),
  ('SP_JANTUNG', 'Spesialis Jantung', 'SPESIALIS', 40),
  ('SP_SARAF', 'Spesialis Saraf', 'SPESIALIS', 50),
  ('SP_PARU', 'Spesialis Paru', 'SPESIALIS', 60),
  ('SP_BEDAH', 'Spesialis Bedah', 'SPESIALIS', 70),
  ('SP_MATA', 'Spesialis Mata', 'SPESIALIS', 80),
  ('SP_GERIATRI', 'Spesialis Geriatri (Lansia)', 'SPESIALIS', 90)
ON CONFLICT (kode) DO NOTHING;

-- Satu profil dokter per akun umat. Aktif melayani hanya bila status APPROVED (diverifikasi Admin).
CREATE TABLE IF NOT EXISTS public.doctor_profiles (
  user_id integer PRIMARY KEY REFERENCES public.auth_users(id) ON DELETE CASCADE,
  keahlian_id integer NOT NULL REFERENCES public.doctor_keahlian(id),
  str_number varchar(40) NOT NULL,
  lokasi_dinas varchar(255) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  rejection_reason varchar(500),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  verified_by integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_doctor_profiles_keahlian ON public.doctor_profiles (keahlian_id);
CREATE INDEX IF NOT EXISTS idx_doctor_profiles_verified_by ON public.doctor_profiles (verified_by);
CREATE INDEX IF NOT EXISTS idx_doctor_profiles_status ON public.doctor_profiles (status);
CREATE OR REPLACE TRIGGER trg_doctor_profiles_updated_at BEFORE UPDATE ON public.doctor_profiles
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();

-- Permintaan kunjungan Romo. Status mengikuti siklus pelayanan: PENDING -> CONFIRMED (dokter menerima)
-- -> IN_PROGRESS (H+1) -> DONE (dokter menyelesaikan) / AUTO_CLOSED (H+2); PENDING lewat jadwal -> FAILED; CANCELLED oleh Romo.
CREATE TABLE IF NOT EXISTS public.health_visit_requests (
  id serial PRIMARY KEY,
  romo_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  keahlian_id integer NOT NULL REFERENCES public.doctor_keahlian(id),
  paroki_id integer REFERENCES public.paroki(id) ON DELETE SET NULL,
  kabupaten_kota_id integer REFERENCES public.kabupaten_kota(id) ON DELETE SET NULL,
  keluhan text NOT NULL,
  visit_date date NOT NULL,
  visit_time varchar(5) NOT NULL,
  alamat varchar(500) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS', 'DONE', 'AUTO_CLOSED', 'FAILED', 'CANCELLED')),
  doctor_id integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_romo ON public.health_visit_requests (romo_id);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_keahlian ON public.health_visit_requests (keahlian_id);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_paroki ON public.health_visit_requests (paroki_id);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_kota ON public.health_visit_requests (kabupaten_kota_id);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_doctor ON public.health_visit_requests (doctor_id);
CREATE INDEX IF NOT EXISTS idx_health_visit_requests_status ON public.health_visit_requests (status, visit_date);
CREATE OR REPLACE TRIGGER trg_health_visit_requests_updated_at BEFORE UPDATE ON public.health_visit_requests
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();

-- Pemberitahuan yang menaut ke permintaan kunjungan (ketukan membuka detailnya).
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS health_visit_id integer REFERENCES public.health_visit_requests(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_notifications_health_visit ON public.notifications (health_visit_id);
