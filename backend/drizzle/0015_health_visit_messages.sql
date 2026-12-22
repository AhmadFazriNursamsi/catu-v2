-- 0015_health_visit_messages: chat privat Romo <-> dokter penerima untuk satu permintaan kunjungan (Layanan Kesehatan Romo).
-- Hanya dua pihak itu yang dapat membaca; pengurus & admin tidak. read_at = kapan dibaca penerima. Idempoten.
CREATE TABLE IF NOT EXISTS public.health_visit_messages (
  id serial PRIMARY KEY,
  visit_id integer NOT NULL REFERENCES public.health_visit_requests(id) ON DELETE CASCADE,
  sender_id integer NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  message text NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_health_visit_messages_visit ON public.health_visit_messages (visit_id, id);
CREATE INDEX IF NOT EXISTS idx_health_visit_messages_sender ON public.health_visit_messages (sender_id);
CREATE OR REPLACE TRIGGER trg_health_visit_messages_updated_at BEFORE UPDATE ON public.health_visit_messages
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();
