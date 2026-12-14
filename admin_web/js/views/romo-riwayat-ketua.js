// ── Riwayat Ketua Romo (hanya Super Admin): Romo yang pernah menjabat Ketua Romo Paroki / Ketua Romo Ordo ──

const ALASAN_AKHIR_KETUA = {
  MASA_BERAKHIR: 'Masa jabatan habis',
  DINONAKTIFKAN: 'Dinonaktifkan sebelum masanya habis',
  DIAKHIRI_ADMIN: 'Diakhiri oleh admin',
  DIGANTI_ROMO_BIASA: 'Diganti menjadi Romo biasa',
  PINDAH_TEMPAT: 'Pindah ke tempat lain',
  AKUN_TIDAK_AKTIF: 'Akun tidak lagi disetujui',
};

async function loadRiwayatKetuaRomo() {
  if (!isSuperAdminUser() || state.riwayatKetuaLoading) return;
  state.riwayatKetuaLoading = true;
  state.riwayatKetuaError = '';
  renderApp();
  try {
    const res = await fetch(`${API_BASE}/auth/admin/romo/riwayat-ketua`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Gagal memuat riwayat Ketua Romo.');
    state.riwayatKetua = Array.isArray(data.data) ? data.data : [];
  } catch (e) {
    state.riwayatKetuaError = e.message || 'Gagal memuat riwayat Ketua Romo.';
  }
  state.riwayatKetuaLoading = false;
  renderApp();
}

function toggleRiwayatKetua(roleCode) {
  const key = `riwayatKetuaOpen_${roleCode}`;
  state[key] = !state[key];
  if (state[key]) loadRiwayatKetuaRomo(); // selalu ambil terbaru saat dibuka
  else renderApp();
}

function formatTanggalRiwayat(ts) {
  const d = new Date(ts);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
}

// scopeFilter: nilai filter Paroki / Ordo yang sedang dipilih di tab (id atau nama), kosong = semua.
function renderRiwayatKetuaSection(roleCode, scopeFilter) {
  if (!isSuperAdminUser()) return '';
  const isParoki = roleCode === 'ROMO_PAROKI';
  const tempat = isParoki ? 'Paroki' : 'Ordo';
  const open = !!state[`riwayatKetuaOpen_${roleCode}`];
  const rows = (state.riwayatKetua || []).filter(h => {
    if ((h.role_code || '').toUpperCase() !== roleCode) return false;
    if (!scopeFilter) return true;
    const id = isParoki ? h.paroki_id : h.ordo_id;
    const name = isParoki ? h.paroki_name : h.ordo_name;
    return String(id) === String(scopeFilter) || name === scopeFilter;
  });

  let body = '';
  if (open) {
    if (state.riwayatKetuaLoading) {
      body = '<p class="px-6 py-8 text-center text-xs font-semibold text-slate-500">Memuat riwayat…</p>';
    } else if (state.riwayatKetuaError) {
      body = `<div class="px-6 py-6 text-center space-y-2">
          <p class="text-xs font-semibold text-rose-700">${escapeHtml(state.riwayatKetuaError)}</p>
          <button onclick="loadRiwayatKetuaRomo()" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">Coba lagi</button>
        </div>`;
    } else if (rows.length === 0) {
      body = `<p class="px-6 py-8 text-center text-xs font-semibold text-slate-500">Belum ada riwayat Ketua Romo ${tempat}${scopeFilter ? ' untuk filter ini' : ''}.</p>`;
    } else {
      body = `<div class="overflow-x-auto">
          <table class="w-full min-w-[860px] text-left text-xs">
            <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
              <tr>
                <th class="px-6 py-3">NAMA ROMO</th>
                <th class="px-6 py-3">${tempat.toUpperCase()}</th>
                <th class="px-6 py-3">MASA JABATAN</th>
                <th class="px-6 py-3">BERAKHIR</th>
                <th class="px-6 py-3">ALASAN</th>
                <th class="px-6 py-3">DIUBAH OLEH</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
              ${rows.map(h => `
                <tr class="hover:bg-slate-50/80 cursor-pointer" onclick="viewUserProfileModal('${Number(h.user_id) || 0}')">
                  <td class="px-6 py-3 font-bold text-slate-900">${escapeHtml(h.full_name || '-')}</td>
                  <td class="px-6 py-3">${escapeHtml((isParoki ? h.paroki_name : h.ordo_name) || '-')}</td>
                  <td class="px-6 py-3 whitespace-nowrap">${escapeHtml(h.jabatan_start_date || h.jabatan_end_date || h.jabatan_start_year || h.jabatan_end_year ? jabatanPeriodText(h) : '-')}</td>
                  <td class="px-6 py-3 whitespace-nowrap">${escapeHtml(formatTanggalRiwayat(h.ended_at))}</td>
                  <td class="px-6 py-3">${escapeHtml(ALASAN_AKHIR_KETUA[h.ended_reason] || h.ended_reason || '-')}</td>
                  <td class="px-6 py-3">${escapeHtml(h.ended_by_name || (h.ended_by_user_id ? '-' : 'Otomatis (sistem)'))}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>`;
    }
  }

  return `
    <div class="mt-6 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button onclick="toggleRiwayatKetua('${roleCode}')" class="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition text-left">
        <span class="flex items-center gap-2">
          <i data-lucide="history" class="w-4 h-4 text-blue-700"></i>
          <span class="font-extrabold text-slate-900 text-sm">Riwayat Ketua Romo ${tempat}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700 border border-indigo-200">SUPER ADMIN</span>
          ${open && state.riwayatKetua ? `<span class="text-[11px] font-bold text-slate-500">${rows.length} catatan</span>` : ''}
        </span>
        <i data-lucide="${open ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-slate-500"></i>
      </button>
      ${open ? `<div class="border-t border-slate-100">${body}</div>` : ''}
    </div>`;
}
