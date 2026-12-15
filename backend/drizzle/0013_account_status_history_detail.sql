-- 0013_account_status_history_detail: rincian akun saat tindakan dilakukan (jabatan, nomor WA disamarkan, tanggal daftar,
-- jumlah pelayanan) agar riwayat tetap jelas setelah akun dihapus/dianonimkan. Baris lama: NULL. Idempoten.
ALTER TABLE public.account_status_history ADD COLUMN IF NOT EXISTS detail jsonb;
