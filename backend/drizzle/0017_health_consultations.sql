-- 0017_health_consultations: Konsultasi Kesehatan (Layanan Kesehatan Romo v2).
-- Romo memilih dokter relawan terverifikasi mana pun lalu chat privat. Satu konsultasi terbuka per pasangan Romo–dokter.
-- Selesai: ditutup Romo/dokter (CLOSED) atau otomatis setelah 7 hari tanpa pesan (AUTO_CLOSED); sesudahnya chat hanya dibaca.
-- paroki_id / kabupaten_kota_id = wilayah Romo saat konsultasi dibuka (untuk pemberitahuan pengurus). Idempoten.
CREATE TABLE IF NOT EXISTS public.health_consultations (
  id serial PRIMARY KEY,
  romo_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  doctor_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  paroki_id integer REFERENCES public.paroki(id) ON DELETE SET NULL,
  kabupaten_kota_id integer REFERENCES public.kabupaten_kota(id) ON DELETE SET NULL,
  status varchar(20) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED', 'AUTO_CLOSED')),
  closed_by integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  closed_at timestamptz,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_health_consultations_open ON public.health_consultations (romo_id, doctor_id) WHERE status = 'OPEN';
CREATE INDEX IF NOT EXISTS idx_health_consultations_romo ON public.health_consultations (romo_id);
CREATE INDEX IF NOT EXISTS idx_health_consultations_doctor ON public.health_consultations (doctor_id);
CREATE INDEX IF NOT EXISTS idx_health_consultations_paroki ON public.health_consultations (paroki_id);
CREATE INDEX IF NOT EXISTS idx_health_consultations_kota ON public.health_consultations (kabupaten_kota_id);
CREATE INDEX IF NOT EXISTS idx_health_consultations_closed_by ON public.health_consultations (closed_by);
CREATE INDEX IF NOT EXISTS idx_health_consultations_status ON public.health_consultations (status, last_message_at);
CREATE OR REPLACE TRIGGER trg_health_consultations_updated_at BEFORE UPDATE ON public.health_consultations
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();

CREATE TABLE IF NOT EXISTS public.health_consultation_messages (
  id serial PRIMARY KEY,
  consultation_id integer NOT NULL REFERENCES public.health_consultations(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  attachment_url text,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_health_consultation_messages_konsultasi ON public.health_consultation_messages (consultation_id, id);
CREATE INDEX IF NOT EXISTS idx_health_consultation_messages_sender ON public.health_consultation_messages (sender_id);
CREATE OR REPLACE TRIGGER trg_health_consultation_messages_updated_at BEFORE UPDATE ON public.health_consultation_messages
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();

-- Pemberitahuan yang menaut ke konsultasi (ketukan membuka chat / status).
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS health_consultation_id integer REFERENCES public.health_consultations(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_notifications_health_consultation ON public.notifications (health_consultation_id);
