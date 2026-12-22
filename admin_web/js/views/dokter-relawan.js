// ── Menu "Dokter Relawan" (Layanan Kesehatan Romo): verifikasi STR umat yang berprofesi dokter, kelola keahlian, ringkasan ──
// Admin hanya melihat statistik kunjungan; keluhan Romo tidak pernah tampil di web admin (Matriks Akses Data).

const DOKTER_STATUS = {
  PENDING: { label: 'Menunggu Verifikasi', cls: 'bg-amber-50 text-amber-800 border-amber-200' },
  APPROVED: { label: 'Terverifikasi', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  REJECTED: { label: 'Ditolak', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const KUNJUNGAN_STATUS_LABEL = {
  PENDING: 'Menunggu dokter', CONFIRMED: 'Dikonfirmasi', IN_PROGRESS: 'Berlangsung', DONE: 'Selesai',
  AUTO_CLOSED: 'Ditutup otomatis', FAILED: 'Gagal', CANCELLED: 'Dibatalkan',
};

async function loadDokterRelawan(diam = false) {
  if (state.dokterLoading) return;
  state.dokterLoading = true;
  if (!diam) renderApp();
  try {
    const [dokter, keahlian, ringkasan] = await Promise.all([
      fetchJsonOrThrow(`${API_BASE}/kesehatan/admin/dokter`),
      fetchJsonOrThrow(`${API_BASE}/kesehatan/admin/keahlian`),
      fetchJsonOrThrow(`${API_BASE}/kesehatan/admin/ringkasan`),
    ]);
    state.dokterRelawan = dokter.data || [];
    state.keahlianDokter = Array.isArray(keahlian) ? keahlian : [];
    state.ringkasanKesehatan = ringkasan;
    state.dokterError = '';
  } catch (e) {
    state.dokterError = 'Data dokter relawan gagal dimuat. Coba lagi.';
  }
  state.dokterLoading = false;
  if (!diam) renderApp();
}

function jumlahDokterMenunggu() {
  return (state.dokterRelawan || []).filter(d => d.status === 'PENDING').length;
}

function renderDokterRelawanTab() {
  if (!state.dokterRelawan && !state.dokterError) {
    if (!state.dokterLoading) setTimeout(() => loadDokterRelawan(), 0);
    return renderTabLoading();
  }
  if (state.dokterError && !state.dokterRelawan) {
    return `<div class="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
      <p class="text-sm font-bold text-rose-700">${escapeHtml(state.dokterError)}</p>
      <button type="button" onclick="loadDokterRelawan()" class="px-4 py-2 bg-blue-950 text-white rounded-xl text-xs font-bold">Coba lagi</button></div>`;
  }
  const semua = state.dokterRelawan || [];
  const filter = state.dokterFilter || 'PENDING';
  const q = (state.dokterSearch || '').toLowerCase().trim();
  const rows = semua.filter(d => d.status === filter &&
    (!q || [d.nama, d.keahlian, d.strNumber, d.lokasiDinas, d.paroki, d.lingkungan, d.kota].some(v => (v || '').toLowerCase().includes(q))));
  const hitung = s => semua.filter(d => d.status === s).length;
  const tab = (code) => `
    <button type="button" onclick="state.dokterFilter = '${code}'; renderApp();"
      class="px-4 py-2.5 text-xs font-extrabold border-b-2 transition ${filter === code ? 'border-blue-900 text-blue-950' : 'border-transparent text-slate-500 hover:text-slate-800'}">
      ${escapeHtml(DOKTER_STATUS[code].label)} <span class="ml-1 px-2 py-0.5 rounded-full text-[10px] ${filter === code ? 'bg-blue-950 text-white' : 'bg-slate-100 text-slate-600'}">${hitung(code)}</span>
    </button>`;

  return `
    <div class="space-y-6 animate-fade-in">
      ${renderRingkasanKesehatan()}
      <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
        <div class="px-4 sm:px-6 pt-2 border-b border-slate-200 flex flex-wrap gap-1">${tab('PENDING')}${tab('APPROVED')}${tab('REJECTED')}</div>
        <div class="p-4 sm:p-6 border-b border-slate-200/80 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div class="relative w-full max-w-md">
            <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i>
            <input type="text" id="dokterSearchInput" placeholder="Cari nama, keahlian, STR, rumah sakit, paroki..." value="${escapeHtml(state.dokterSearch || '')}"
              oninput="state.dokterSearch = this.value; renderApp();"
              class="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm" />
          </div>
          <p class="text-xs font-semibold text-slate-500">Periksa keaslian nomor STR sebelum menyetujui.</p>
        </div>
        ${rows.length === 0 ? `<p class="p-12 text-center text-sm font-semibold text-slate-500">${semua.length ? 'Tidak ada data pada tab ini.' : 'Belum ada umat yang mendaftar sebagai Dokter Relawan.'}</p>` : `
        <div class="overflow-x-auto">
          <table class="w-full min-w-[980px] text-left text-xs">
            <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
              <tr><th class="px-6 py-4">Dokter</th><th class="px-6 py-4">Keahlian</th><th class="px-6 py-4">Nomor STR</th><th class="px-6 py-4">Lokasi Dinas</th>
                <th class="px-6 py-4">Paroki / Lingkungan</th><th class="px-6 py-4">${filter === 'PENDING' ? 'Diajukan' : 'Diverifikasi'}</th><th class="px-6 py-4 text-right">Aksi</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
              ${rows.map(d => `
                <tr class="hover:bg-slate-50/80">
                  <td class="px-6 py-4"><p class="font-bold text-slate-900 text-sm">${escapeHtml(d.nama || '-')}</p><p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(d.telepon || '')}</p></td>
                  <td class="px-6 py-4 font-semibold">${escapeHtml(d.keahlian || '-')}</td>
                  <td class="px-6 py-4 font-mono font-bold text-slate-900">${escapeHtml(d.strNumber || '-')}</td>
                  <td class="px-6 py-4">${escapeHtml(d.lokasiDinas || '-')}</td>
                  <td class="px-6 py-4">${escapeHtml([d.lingkungan, d.paroki].filter(Boolean).join(' · ') || d.kota || '-')}</td>
                  <td class="px-6 py-4 whitespace-nowrap">${escapeHtml(formatTanggalRiwayat(filter === 'PENDING' ? d.diajukan : d.diverifikasi))}
                    ${filter !== 'PENDING' && d.diverifikasiOleh ? `<p class="text-[11px] text-slate-500">oleh ${escapeHtml(d.diverifikasiOleh)}</p>` : ''}
                    ${filter === 'REJECTED' && d.alasanDitolak ? `<p class="text-[11px] text-rose-700 mt-0.5 max-w-[220px]">${escapeHtml(d.alasanDitolak)}</p>` : ''}
                    ${filter === 'APPROVED' ? `<p class="text-[11px] text-slate-500">${Number(d.kunjunganSelesai || 0)} kunjungan selesai</p>` : ''}</td>
                  <td class="px-6 py-4 text-right whitespace-nowrap">
                    ${filter !== 'APPROVED' ? `<button type="button" onclick="verifikasiDokter(${Number(d.userId)}, true)" class="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Setujui</button>` : ''}
                    ${filter !== 'REJECTED' ? `<button type="button" onclick="verifikasiDokter(${Number(d.userId)}, false)" class="ml-1.5 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold">${filter === 'APPROVED' ? 'Cabut' : 'Tolak'}</button>` : ''}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>`}
      </div>
      ${renderKelolaKeahlian()}
    </div>`;
}

function renderRingkasanKesehatan() {
  const r = state.ringkasanKesehatan || {};
  const k = r.kunjungan || {};
  const kartu = (label, n, cls) => `<div class="bg-white rounded-2xl border border-slate-200 p-4"><p class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">${escapeHtml(label)}</p><p class="mt-1 text-2xl font-extrabold ${cls}">${Number(n || 0)}</p></div>`;
  return `<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
    ${kartu('Dokter terverifikasi', (r.dokter || {}).APPROVED, 'text-emerald-700')}
    ${kartu('Menunggu verifikasi', (r.dokter || {}).PENDING, 'text-amber-700')}
    ${kartu('Kunjungan berjalan', (k.PENDING || 0) + (k.CONFIRMED || 0) + (k.IN_PROGRESS || 0), 'text-blue-800')}
    ${kartu('Kunjungan selesai', (k.DONE || 0) + (k.AUTO_CLOSED || 0), 'text-slate-900')}
  </div>`;
}

function verifikasiDokter(userId, setujui) {
  const d = (state.dokterRelawan || []).find(x => Number(x.userId) === Number(userId));
  if (!d) return;
  const nama = escapeHtml(d.nama || 'Dokter');
  const cabut = !setujui && d.status === 'APPROVED';
  state.actionConfirmModal = {
    title: setujui ? 'Setujui Dokter Relawan?' : cabut ? 'Cabut status Dokter Relawan?' : 'Tolak pengajuan?',
    subtitle: setujui
      ? `Pastikan STR <strong class="font-mono text-slate-900">${escapeHtml(d.strNumber)}</strong> atas nama <strong class="text-slate-900">${nama}</strong> sudah Anda cek. Setelah disetujui ia menerima permintaan kunjungan dari Romo di ${escapeHtml(d.paroki || 'parokinya')}.`
      : `${nama} ${cabut ? 'tidak akan menerima permintaan kunjungan lagi' : 'akan diberi tahu alasannya dan dapat mengajukan ulang'}.`,
    icon: setujui ? 'badge-check' : 'shield-x',
    iconBg: setujui ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200',
    confirmText: setujui ? 'Ya, Setujui' : cabut ? 'Ya, Cabut' : 'Ya, Tolak',
    confirmBtnClass: setujui ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700',
    reasonRequired: !setujui,
    reasonLabel: 'Alasan',
    reasonPlaceholder: 'Wajib diisi, akan dibaca dokter. Contoh: Nomor STR tidak ditemukan di situs Kemenkes.',
    onConfirm: async () => {
      const alasan = (state.actionConfirmModal?.reason || '').trim();
      if (!setujui && alasan.length < 5) { showToast('Alasan wajib diisi (minimal 5 huruf).', 'error', 'Alasan Wajib'); return; }
      state.actionConfirmModal = null;
      renderApp();
      try {
        const res = await fetch(`${API_BASE}/kesehatan/admin/dokter/${Number(userId)}/${setujui ? 'setujui' : 'tolak'}`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(setujui ? {} : { alasan }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Gagal menyimpan.');
        showToast(data.message || 'Tersimpan.', 'success', setujui ? 'Dokter Disetujui' : 'Pengajuan Ditolak');
        await loadDokterRelawan();
      } catch (e) {
        showToast(e.message || 'Gagal menyimpan.', 'error', 'Gagal');
      }
    },
  };
  renderApp();
}

function renderKelolaKeahlian() {
  const daftar = state.keahlianDokter || [];
  const jenisLabel = { UMUM: 'Umum', GIGI: 'Gigi', SPESIALIS: 'Spesialis' };
  return `
    <div class="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div><h3 class="text-sm font-extrabold text-slate-900">Keahlian Dokter</h3>
          <p class="text-xs text-slate-500 mt-0.5">Pilihan yang muncul saat umat mendaftar sebagai dokter. Keahlian nonaktif tidak bisa dipilih lagi.</p></div>
        <form onsubmit="event.preventDefault(); tambahKeahlian();" class="flex gap-2">
          <input id="keahlianBaruNama" type="text" maxlength="100" placeholder="mis. Spesialis Anak" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold w-48" />
          <select id="keahlianBaruJenis" class="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold"><option value="SPESIALIS">Spesialis</option><option value="UMUM">Umum</option><option value="GIGI">Gigi</option></select>
          <button type="submit" class="px-3 py-2 rounded-xl bg-blue-950 text-white text-xs font-bold">Tambah</button>
        </form>
      </div>
      <div class="p-4 flex flex-wrap gap-2">
        ${daftar.map(k => `
          <span class="inline-flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full border text-xs font-bold ${k.isActive ? 'bg-white border-slate-200 text-slate-800' : 'bg-slate-50 border-slate-200 text-slate-400 line-through'}">
            ${escapeHtml(k.nama)} <span class="text-[10px] font-semibold text-slate-400 no-underline">${escapeHtml(jenisLabel[k.jenis] || k.jenis)}</span>
            <button type="button" onclick="ubahKeahlian(${Number(k.id)}, ${k.isActive ? 'false' : 'true'})" title="${k.isActive ? 'Nonaktifkan' : 'Aktifkan'}"
              class="px-2 py-0.5 rounded-full text-[10px] ${k.isActive ? 'bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700' : 'bg-emerald-50 text-emerald-700'}">${k.isActive ? 'Nonaktifkan' : 'Aktifkan'}</button>
          </span>`).join('')}
      </div>
    </div>`;
}

async function tambahKeahlian() {
  const nama = (document.getElementById('keahlianBaruNama')?.value || '').trim();
  const jenis = document.getElementById('keahlianBaruJenis')?.value || 'SPESIALIS';
  if (nama.length < 3) { showToast('Nama keahlian minimal 3 huruf.', 'error', 'Belum Lengkap'); return; }
  try {
    const res = await fetch(`${API_BASE}/kesehatan/admin/keahlian`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nama, jenis }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Gagal menambah keahlian.');
    showToast(`Keahlian "${nama}" ditambahkan.`, 'success', 'Tersimpan');
    await loadDokterRelawan();
  } catch (e) {
    showToast(e.message, 'error', 'Gagal');
  }
}

async function ubahKeahlian(id, aktif) {
  try {
    const res = await fetch(`${API_BASE}/kesehatan/admin/keahlian/${Number(id)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ isActive: aktif }) });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).message || 'Gagal menyimpan.');
    await loadDokterRelawan();
  } catch (e) {
    showToast(e.message, 'error', 'Gagal');
  }
}
