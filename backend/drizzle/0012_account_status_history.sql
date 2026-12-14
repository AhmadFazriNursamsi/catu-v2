-- 0012_account_status_history: riwayat perubahan status akun oleh admin — nonaktif (Romo pensiun), aktif kembali,
-- perubahan status persetujuan, dan penghapusan akun. Nama/peran/wilayah disalin (snapshot) sebelum perubahan, sehingga
-- tetap terbaca walau akun kemudian dianonimkan karena dihapus. Idempoten.
CREATE TABLE IF NOT EXISTS public.account_status_history (
  id serial PRIMARY KEY,
  user_id integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  full_name varchar(255),
  role_code varchar(30),
  wilayah varchar(500),
  action varchar(30) NOT NULL,
  from_status varchar(40),
  to_status varchar(40),
  reason varchar(500),
  actor_user_id integer REFERENCES public.auth_users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_account_status_history_user ON public.account_status_history (user_id);
CREATE INDEX IF NOT EXISTS idx_account_status_history_actor ON public.account_status_history (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_account_status_history_created ON public.account_status_history (created_at DESC);

CREATE OR REPLACE TRIGGER trg_account_status_history_updated_at BEFORE UPDATE ON public.account_status_history
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*) EXECUTE FUNCTION set_updated_at();
