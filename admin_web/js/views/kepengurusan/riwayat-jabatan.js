// ── Riwayat Jabatan Pengurus Lingkungan & Koordinator (hanya Super Admin) ──

const ALASAN_AKHIR_PENGURUS = {
  MASA_BERAKHIR: 'Masa jabatan habis',
  DINONAKTIFKAN: 'Dinonaktifkan sebelum masanya habis',
  DIAKHIRI_ADMIN: 'Diakhiri oleh admin',
  DIGANTI_UMAT: 'Diganti menjadi Umat biasa',
  GANTI_JABATAN: 'Pindah jabatan',
  PINDAH_TEMPAT: 'Pindah tempat',
  AKUN_TIDAK_AKTIF: 'Akun tidak lagi disetujui',
};

async function loadRiwayatJabatanPengurus() {
  if (!isSuperAdminUser() || state.riwayatJabatanLoading) return;
  state.riwayatJabatanLoading = true;
  state.riwayatJabatanError = '';
  renderApp();
  try {
    const res = await fetch(`${API_BASE}/auth/admin/pengurus/riwayat-jabatan`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Gagal memuat riwayat jabatan.');
    state.riwayatJabatan = Array.isArray(data.data) ? data.data : [];
  } catch (e) {
    state.riwayatJabatanError = e.message || 'Gagal memuat riwayat jabatan.';
  }
  state.riwayatJabatanLoading = false;
  renderApp();
}

function toggleRiwayatJabatan(roleCode) {
  const key = `riwayatJabatanOpen_${roleCode}`;
  state[key] = !state[key];
  if (state[key]) loadRiwayatJabatanPengurus(); // selalu ambil terbaru saat dibuka
  else renderApp();
}

// roleCode: 'PENGURUS_LINGKUNGAN' (filter paroki) atau 'KOORDINATOR' (filter keuskupan); scopeFilter = id atau nama.
function renderRiwayatJabatanSection(roleCode, scopeFilter) {
  if (!isSuperAdminUser()) return '';
  const isPengurus = roleCode === 'PENGURUS_LINGKUNGAN';
  const judul = isPengurus ? 'Riwayat Jabatan Pengurus Lingkungan' : 'Riwayat Jabatan Koordinator';
  const open = !!state[`riwayatJabatanOpen_${roleCode}`];
  const rows = (state.riwayatJabatan || []).filter(h => {
    if ((h.role_code || '').toUpperCase() !== roleCode) return false;
    if (!scopeFilter) return true;
    const id = isPengurus ? h.paroki_id : h.keuskupan_id;
    const name = isPengurus ? h.paroki_name : h.keuskupan_name;
    return String(id) === String(scopeFilter) || name === scopeFilter;
  });
  const tempat = h => (isPengurus
    ? [h.lingkungan_name, h.paroki_name].filter(Boolean).join(' · ')
    : h.keuskupan_name) || '-';
  const masa = h => (h.jabatan_start_date || h.jabatan_end_date || h.jabatan_start_year || h.jabatan_end_year ? jabatanPeriodText(h) : '-');

  let body = '';
  if (open) {
    if (state.riwayatJabatanLoading) {
      body = '<p class="px-6 py-8 text-center text-xs font-semibold text-slate-500">Memuat riwayat…</p>';
    } else if (state.riwayatJabatanError) {
      body = `<div class="px-6 py-6 text-center space-y-2">
          <p class="text-xs font-semibold text-rose-700">${escapeHtml(state.riwayatJabatanError)}</p>
          <button onclick="loadRiwayatJabatanPengurus()" class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700">Coba lagi</button>
        </div>`;
    } else if (rows.length === 0) {
      body = `<p class="px-6 py-8 text-center text-xs font-semibold text-slate-500">Belum ada riwayat jabatan${scopeFilter ? ' untuk filter ini' : ''}.</p>`;
    } else {
      body = `<div class="overflow-x-auto">
          <table class="w-full min-w-[900px] text-left text-xs">
            <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
              <tr>
                <th class="px-6 py-3">NAMA</th>
                <th class="px-6 py-3">JABATAN</th>
                <th class="px-6 py-3">${isPengurus ? 'LINGKUNGAN · PAROKI' : 'KEUSKUPAN'}</th>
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
                  <td class="px-6 py-3">${escapeHtml(h.jabatan || '-')}</td>
                  <td class="px-6 py-3">${escapeHtml(tempat(h))}</td>
                  <td class="px-6 py-3 whitespace-nowrap">${escapeHtml(masa(h))}</td>
                  <td class="px-6 py-3 whitespace-nowrap">${escapeHtml(formatTanggalRiwayat(h.ended_at))}</td>
                  <td class="px-6 py-3">${escapeHtml(ALASAN_AKHIR_PENGURUS[h.ended_reason] || h.ended_reason || '-')}</td>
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
      <button onclick="toggleRiwayatJabatan('${roleCode}')" class="w-full flex items-center justify-between px-6 py-4 hover:bg-slate-50 transition text-left">
        <span class="flex items-center gap-2">
          <i data-lucide="history" class="w-4 h-4 text-blue-700"></i>
          <span class="font-extrabold text-slate-900 text-sm">${judul}</span>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700 border border-indigo-200">SUPER ADMIN</span>
          ${open && state.riwayatJabatan ? `<span class="text-[11px] font-bold text-slate-500">${rows.length} catatan</span>` : ''}
        </span>
        <i data-lucide="${open ? 'chevron-up' : 'chevron-down'}" class="w-4 h-4 text-slate-500"></i>
      </button>
      ${open ? `<div class="border-t border-slate-100">${body}</div>` : ''}
    </div>`;
}
