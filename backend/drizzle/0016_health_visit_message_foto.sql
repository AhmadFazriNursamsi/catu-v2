-- 0016_health_visit_message_foto: lampiran foto di chat kunjungan dokter (sama seperti chat pelayanan: data URL gambar). Idempoten.
ALTER TABLE public.health_visit_messages ADD COLUMN IF NOT EXISTS attachment_url text;
