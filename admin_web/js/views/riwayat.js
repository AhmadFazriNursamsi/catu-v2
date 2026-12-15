// ── Menu "Riwayat Perubahan" (Super Admin): akun dihapus / dinonaktifkan / diubah statusnya, dan jabatan yang berakhir ──

const RIWAYAT_AKSI = {
  HAPUS: { label: 'Dihapus', chip: 'Akun dihapus', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  HAPUS_SENDIRI: { label: 'Dihapus sendiri', chip: 'Dihapus sendiri', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  NONAKTIF: { label: 'Dinonaktifkan', chip: 'Dinonaktifkan', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  AKTIF_KEMBALI: { label: 'Diaktifkan kembali', chip: 'Diaktifkan kembali', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  STATUS: { label: 'Status diubah', chip: 'Status diubah', cls: 'bg-blue-50 text-blue-800 border-blue-200' },
  JABATAN: { label: 'Jabatan berakhir', chip: 'Jabatan berakhir', cls: 'bg-violet-50 text-violet-800 border-violet-200' },
};

const RIWAYAT_STATUS = { APPROVED: 'Aktif', PENDING_APPROVAL: 'Menunggu persetujuan', REJECTED: 'Ditolak', NONAKTIF: 'Nonaktif', DIHAPUS: 'Dihapus' };

function riwayatStatusLabel(s) {
  return RIWAYAT_STATUS[s] || s || '-';
}

async function loadRiwayatPerubahan() {
  if (!isSuperAdminUser() || state.riwayatLoading) return;
  state.riwayatLoading = true;
  state.riwayatError = '';
  renderApp();
  try {
    const [akun, romo, pengurus] = await Promise.all(
      ['/auth/admin/riwayat-akun', '/auth/admin/romo/riwayat-ketua', '/auth/admin/pengurus/riwayat-jabatan'].map(p => fetchJsonOrThrow(`${API_BASE}${p}`)),
    );
    state.riwayatRows = gabungRiwayat(akun.data || [], romo.data || [], pengurus.data || []);
  } catch (e) {
    state.riwayatError = 'Riwayat gagal dimuat. Periksa koneksi lalu coba lagi.';
  }
  state.riwayatLoading = false;
  renderApp();
}

// Tiga sumber disatukan menjadi bentuk baris yang sama, terbaru di atas.
function gabungRiwayat(akun, romo, pengurus) {
  const rows = akun.map(h => ({
    key: `akun-${h.id}`, aksi: h.action, waktu: h.created_at, nama: h.full_name, peran: h.role_code, tempat: h.wilayah,
    alasan: h.reason, oleh: h.actor_name || (h.action === 'HAPUS_SENDIRI' ? 'Pemilik akun' : '-'),
    dari: riwayatStatusLabel(h.from_status), ke: riwayatStatusLabel(h.to_status), userId: h.user_id, detail: h.detail || null,
  }));
  const jabatan = (h, label, tempat, alasan, ke) => ({
    key: `${h.role_code}-${h.id}`, aksi: 'JABATAN', waktu: h.ended_at, nama: h.full_name, peran: h.role_code, tempat,
    alasan: alasan[h.ended_reason] || h.ended_reason, oleh: h.ended_by_name || (h.ended_by_user_id ? '-' : 'Otomatis (sistem)'),
    dari: label, ke: h.ended_reason === 'PINDAH_TEMPAT' ? 'Pindah tempat' : h.ended_reason === 'GANTI_JABATAN' ? 'Jabatan lain' : ke, userId: h.user_id,
    masa: h.jabatan_start_date || h.jabatan_end_date || h.jabatan_start_year || h.jabatan_end_year ? jabatanPeriodText(h) : null,
  });
  romo.forEach(h => rows.push(jabatan(h, h.role_code === 'ROMO_ORDO' ? 'Ketua Romo Ordo' : 'Ketua Romo Paroki', h.paroki_name || h.ordo_name, ALASAN_AKHIR_KETUA, 'Romo biasa')));
  pengurus.forEach(h => rows.push(jabatan(h, h.jabatan || 'Pengurus', [h.lingkungan_name, h.paroki_name, h.lingkungan_name ? '' : h.keuskupan_name].filter(Boolean).join(' · '), ALASAN_AKHIR_PENGURUS, 'Umat biasa')));
  return rows.sort((a, b) => new Date(b.waktu) - new Date(a.waktu));
}

function formatWaktuRiwayat(ts) {
  const d = new Date(ts);
  if (!ts || isNaN(d.getTime())) return '-';
  return `${d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB`;
}

function riwayatBadge(aksi) {
  const a = RIWAYAT_AKSI[aksi] || { label: aksi, cls: 'bg-slate-100 text-slate-700 border-slate-200' };
  return `<span class="inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border whitespace-nowrap ${a.cls}">${escapeHtml(a.label || '-')}</span>`;
}

function riwayatPeran(code) {
  return ALL_USERS_ROLE_LABELS[(code || '').toUpperCase()] || code || '-';
}

function renderRiwayatTab() {
  const semua = state.riwayatRows || [];
  const filter = state.riwayatFilter || '';
  const q = (state.riwayatSearch || '').toLowerCase().trim();
  const hitung = semua.reduce((m, r) => { m[r.aksi] = (m[r.aksi] || 0) + 1; return m; }, {});
  const rows = semua.filter(r => (!filter || r.aksi === filter) &&
    (!q || [r.nama, riwayatPeran(r.peran), r.tempat, r.alasan, r.oleh].some(v => (v || '').toLowerCase().includes(q))));

  const chip = (code, label, n) => `
    <button type="button" onclick="state.riwayatFilter = '${code}'; renderApp();"
      class="px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${filter === code ? 'bg-blue-950 text-white border-blue-950' : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'}">
      ${escapeHtml(label)} <span class="ml-1 ${filter === code ? 'text-blue-200' : 'text-slate-500'}">${n}</span>
    </button>`;

  let body;
  if (state.riwayatLoading && !state.riwayatRows) body = renderTabLoading();
  else if (state.riwayatError && !state.riwayatRows) {
    body = `<div class="p-12 text-center space-y-3"><p class="text-sm font-bold text-rose-700">${escapeHtml(state.riwayatError)}</p>
      <button type="button" onclick="loadRiwayatPerubahan()" class="px-4 py-2 bg-blue-950 text-white rounded-xl text-xs font-bold">Coba lagi</button></div>`;
  } else if (rows.length === 0) {
    body = `<p class="p-12 text-center text-sm font-semibold text-slate-500">${semua.length ? 'Tidak ada riwayat yang cocok dengan filter ini.' : 'Belum ada riwayat perubahan.'}</p>`;
  } else {
    body = `<div class="overflow-x-auto">
        <table class="w-full min-w-[980px] text-left text-xs">
          <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
            <tr><th class="px-6 py-4">Waktu</th><th class="px-6 py-4">Nama</th><th class="px-6 py-4">Tindakan</th><th class="px-6 py-4">Alasan</th><th class="px-6 py-4">Oleh</th><th class="px-6 py-4 text-right">Aksi</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
            ${rows.map(r => `
              <tr onclick="bukaRiwayat(${jsArg(r.key)})" class="hover:bg-slate-50/80 transition cursor-pointer">
                <td class="px-6 py-4 whitespace-nowrap">${escapeHtml(formatWaktuRiwayat(r.waktu))}</td>
                <td class="px-6 py-4"><p class="font-bold text-slate-900 text-sm">${escapeHtml(r.nama || '-')}</p>
                  <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml([riwayatPeran(r.peran), r.tempat].filter(Boolean).join(' · '))}</p></td>
                <td class="px-6 py-4">${riwayatBadge(r.aksi)}<p class="text-[11px] text-slate-500 mt-1">${escapeHtml(r.dari)} → ${escapeHtml(r.ke)}</p></td>
                <td class="px-6 py-4 max-w-[260px]"><span class="line-clamp-2">${escapeHtml(r.alasan || '-')}</span></td>
                <td class="px-6 py-4">${escapeHtml(r.oleh)}</td>
                <td class="px-6 py-4 text-right"><span class="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-blue-700"><i data-lucide="eye" class="w-3.5 h-3.5"></i>Detail</span></td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  return `
    <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
      <div class="p-4 sm:p-6 border-b border-slate-200/80 bg-slate-50/50 space-y-3">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative w-full max-w-md">
            <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input type="text" id="riwayatSearchInput" placeholder="Cari nama, peran, paroki, alasan, admin..." value="${escapeHtml(state.riwayatSearch || '')}"
              oninput="state.riwayatSearch = this.value; renderApp();"
              class="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm transition" />
          </div>
          <button type="button" onclick="loadRiwayatPerubahan()" class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700">
            <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>${state.riwayatLoading ? 'Memuat…' : 'Segarkan'}</button>
        </div>
        <div class="flex flex-wrap gap-2">
          ${chip('', 'Semua', semua.length)}
          ${Object.entries(RIWAYAT_AKSI).filter(([k]) => k === 'HAPUS' || hitung[k] || filter === k).map(([k, a]) => chip(k, a.chip, hitung[k] || 0)).join('')}
        </div>
      </div>
      ${body}
    </div>`;
}

function bukaRiwayat(key) {
  state.activeRiwayat = (state.riwayatRows || []).find(r => r.key === key) || null;
  renderApp();
}

function tutupRiwayat() {
  state.activeRiwayat = null;
  renderApp();
}

function renderRiwayatDetailModal() {
  const r = state.activeRiwayat;
  if (!r) return '';
  const d = r.detail;
  const kosong = '<span class="text-slate-400 font-medium">Tidak tercatat</span>';
  const baris = (label, value) => `
    <div class="flex items-start justify-between gap-6 py-2.5">
      <dt class="text-slate-500 font-semibold flex-shrink-0">${escapeHtml(label)}</dt>
      <dd class="text-slate-900 font-bold text-right break-words min-w-0">${value === null || value === undefined || value === '' ? kosong : escapeHtml(value)}</dd>
    </div>`;
  const isAkun = r.aksi !== 'JABATAN';
  return `
    <div onclick="if (event.target === this) tutupRiwayat()" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60">
      <div role="dialog" aria-label="Detail riwayat" class="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88vh]">
        <div class="p-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div class="min-w-0"><h3 class="text-base font-extrabold text-slate-900 break-words">${escapeHtml(r.nama || '-')}</h3><div class="mt-2">${riwayatBadge(r.aksi)}</div></div>
          <button type="button" onclick="tutupRiwayat()" aria-label="Tutup" class="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"><i data-lucide="x" class="w-5 h-5"></i></button>
        </div>
        <div class="px-5 py-3 overflow-y-auto text-xs">
          <dl class="divide-y divide-slate-100">
            ${baris('Waktu', formatWaktuRiwayat(r.waktu))}
            ${baris('Dilakukan oleh', r.oleh)}
            ${baris('Alasan', r.alasan)}
            ${baris('Perubahan', `${r.dari} → ${r.ke}`)}
            ${baris('Peran', riwayatPeran(r.peran))}
            ${baris('Lingkungan / Paroki / Ordo', r.tempat)}
            ${isAkun ? `
              ${baris('Jabatan saat itu', d ? d.jabatan || 'Tidak menjabat' : null)}
              ${baris('Nomor WhatsApp', d && d.nomorWa)}
              ${baris('Terdaftar sejak', d && d.terdaftar ? formatTanggalRiwayat(d.terdaftar) : null)}
              ${baris('Pelayanan yang pernah diminta', d ? String(d.jumlahPermintaan ?? 0) : null)}
              ${(r.peran || '').startsWith('ROMO') ? baris('Pelayanan yang pernah dilayani', d ? String(d.jumlahDilayani ?? 0) : null) : ''}` : baris('Masa jabatan', r.masa)}
            ${baris('ID pengguna', r.userId ? `#${r.userId}` : null)}
          </dl>
          ${r.aksi === 'HAPUS' ? '<p class="mt-3 p-3 rounded-xl bg-slate-50 text-slate-600 leading-relaxed">Data pribadi akun ini sudah dihapus, jadi nomor WhatsApp hanya disimpan sebagian. Riwayat pelayanannya tetap ada dengan nama "Pengguna terhapus".</p>' : ''}
        </div>
        <div class="p-4 bg-slate-50 border-t border-slate-100 text-right">
          <button type="button" onclick="tutupRiwayat()" class="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-xs">Tutup</button>
        </div>
      </div>
    </div>`;
}
