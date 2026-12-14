// ── Tombol "Akhiri Jabatan" (tabel Romo Paroki, Romo Ordo, Pengurus Lingkungan, Koordinator) ──
// Ketua Romo -> Romo biasa; Pengurus / Koordinator -> Umat biasa. Jabatannya dicatat di riwayat (alasan: Diakhiri oleh admin).

function jenisJabatanUntukTombol(u) {
  const role = (u.role_code || u.roleCode || '').toUpperCase();
  const pos = String(u.pengurus_position || u.pengurusPosition || '').trim();
  if (role === 'ROMO_PAROKI' || role === 'ROMO_ORDO') {
    if (!isKetuaRomoPos(u.romo_position || u.romoPosition)) return null;
    return { label: role === 'ROMO_PAROKI' ? 'Ketua Romo Paroki' : 'Ketua Romo Ordo', jadi: 'Romo biasa' };
  }
  if (role.includes('KOORDINATOR') || pos.toLowerCase().includes('koordinator')) return { label: 'Koordinator', jadi: 'Umat biasa' };
  if (pos) return { label: pos, jadi: 'Umat biasa' };
  return null;
}

function renderTombolAkhiriJabatan(u) {
  if (!jenisJabatanUntukTombol(u)) return '';
  return `
    <span class="text-slate-300">·</span>
    <button onclick="event.stopPropagation(); konfirmasiAkhiriJabatan(${Number(u.id) || 0})"
      class="inline-flex items-center space-x-1 whitespace-nowrap text-xs font-semibold text-rose-700 hover:text-rose-900 transition py-1 px-1.5 rounded hover:bg-rose-50"
      title="Akhiri jabatan dan catat di riwayat">
      <i data-lucide="user-minus" class="w-3.5 h-3.5 text-rose-600"></i>
      <span>Akhiri Jabatan</span>
    </button>`;
}

function konfirmasiAkhiriJabatan(userId) {
  const u = (state.users || []).find(o => String(o.id) === String(userId));
  const jenis = u && jenisJabatanUntukTombol(u);
  if (!jenis) return;
  const nama = escapeHtml(u.full_name || u.fullName || 'Pengguna');
  state.actionConfirmModal = {
    title: 'Akhiri Jabatan?',
    subtitle: `Jabatan <strong class="text-slate-900 font-extrabold">${escapeHtml(jenis.label)}</strong> milik
      <strong class="text-slate-900 font-extrabold">${nama}</strong> akan diakhiri sekarang. Ia menjadi
      <strong class="text-slate-900 font-extrabold">${escapeHtml(jenis.jadi)}</strong> dan jabatannya tercatat di riwayat.
      Akunnya tetap aktif dan tetap bisa login.`,
    icon: 'user-minus',
    iconBg: 'bg-rose-50 text-rose-600 border-rose-200',
    confirmText: 'Ya, Akhiri Jabatan',
    confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 shadow-md shadow-rose-600/25',
    onConfirm: async () => {
      state.actionConfirmModal = null;
      renderApp();
      try {
        const res = await fetch(`${API_BASE}/auth/admin/users/${Number(userId)}/akhiri-jabatan`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Gagal mengakhiri jabatan.');
        showToast(data.message || 'Jabatan telah diakhiri.', 'success', 'Jabatan Diakhiri');
        await loadDashboardData();
      } catch (e) {
        showToast(e.message || 'Gagal mengakhiri jabatan.', 'error', 'Gagal');
      }
    },
  };
  renderApp();
}
