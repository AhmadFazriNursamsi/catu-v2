// ── Status akun di form Edit, Nonaktifkan Romo (pensiun), dan Hapus Akun ── (riwayatnya: views/riwayat.js)
// Romo: Approved / Pending / Nonaktif (pensiun). Peran lain (Umat, Pengurus, Koordinator): Approved / Pending saja.
// Nonaktif = akun tidak bisa login & tidak menerima pelayanan (auth_users.is_active = false), bukan status persetujuan.

const ROMO_ROLE_CODES = ['ROMO_PAROKI', 'ROMO_ORDO'];

function isRomoAkun(u) {
  return ROMO_ROLE_CODES.includes((u.role_code || u.roleCode || '').toUpperCase());
}

function isAkunNonaktif(u) {
  return (u.is_active ?? u.isActive) === false;
}

// Pilihan yang sedang tampil di dropdown Status Akun.
function statusAkunTerpilih(u) {
  if (u.status_pilihan) return u.status_pilihan;
  if (isRomoAkun(u) && isAkunNonaktif(u)) return 'NONAKTIF';
  return (u.account_status || u.accountStatus || 'APPROVED').toUpperCase();
}

function renderStatusAkunSelect(u) {
  const pilihan = statusAkunTerpilih(u);
  const asli = (u.account_status || u.accountStatus || 'APPROVED').toUpperCase();
  const opsi = [
    ['APPROVED', 'APPROVED (Aktif & Terverifikasi)'],
    ['PENDING_APPROVAL', 'PENDING_APPROVAL (Menunggu Persetujuan)'],
  ];
  if (isRomoAkun(u)) opsi.push(['NONAKTIF', 'NONAKTIF (Pensiun / Tidak Melayani)']);
  // Data lama berstatus Ditolak/Diblokir tetap tampil apa adanya agar tidak berubah tanpa sengaja.
  if (!opsi.some(([v]) => v === asli) && !(isRomoAkun(u) && isAkunNonaktif(u))) opsi.push([asli, `${asli} (status lama)`]);
  const nonaktifBaru = pilihan === 'NONAKTIF' && !isAkunNonaktif(u);
  return `
    <select id="editAccountStatus" onchange="syncEditFormToState(); state.activeEditUser.status_pilihan = this.value; renderApp();" class="w-full px-4 py-2.5 bg-white border border-slate-200 rounded-xl font-black text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500 shadow-xs transition">
      ${opsi.map(([v, label]) => `<option value="${escapeHtml(v)}" ${pilihan === v ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
    </select>
    ${pilihan === 'NONAKTIF' ? `
      <p class="text-[11px] text-amber-800 font-semibold mt-1.5 leading-relaxed">
        Romo nonaktif tidak bisa login dan tidak menerima pelayanan. Jabatan Ketua (bila ada) diakhiri dan dicatat di riwayat.
      </p>` : ''}
    ${nonaktifBaru ? `
      <input id="editAlasanNonaktif" type="text" maxlength="500" value="${escapeHtml(u.alasan_nonaktif || '')}"
        oninput="state.activeEditUser.alasan_nonaktif = this.value"
        placeholder="Alasan (mis. Pensiun per 1 Januari 2027)"
        class="mt-2 w-full px-3.5 py-2 bg-white border border-amber-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400" />` : ''}`;
}

// Dipanggil setelah profil tersimpan: menyalakan / mematikan akun Romo sesuai pilihan dropdown.
async function terapkanStatusAktif(u, pilihan) {
  const nonaktifSekarang = isAkunNonaktif(u);
  let aktif = null;
  if (pilihan === 'NONAKTIF' && !nonaktifSekarang) aktif = false;
  if (pilihan !== 'NONAKTIF' && nonaktifSekarang && isRomoAkun(u)) aktif = true;
  if (aktif === null) return null;
  const res = await fetch(`${API_BASE}/auth/admin/users/${Number(u.id)}/aktif`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ aktif, alasan: (u.alasan_nonaktif || '').trim() || undefined }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || 'Gagal mengubah status aktif akun.');
  return data.message;
}

// ── Hapus Akun (Super Admin) ──
function bolehHapusAkun(u) {
  if (typeof isSuperAdminUser !== 'function' || !isSuperAdminUser()) return false;
  const role = (u.role_code || u.roleCode || '').toUpperCase();
  if (role === 'ADMIN' || role === 'SUPERADMIN') return false;
  return String(u.id) !== String(state.currentUser?.id);
}

function renderTombolHapusAkun(u) {
  if (!bolehHapusAkun(u)) return '<span></span>';
  return `
    <button type="button" onclick="konfirmasiHapusAkun(${Number(u.id) || 0})"
      class="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-extrabold text-xs flex items-center space-x-1.5 transition">
      <i data-lucide="trash-2" class="w-4 h-4"></i><span>Hapus Akun</span>
    </button>`;
}

function konfirmasiHapusAkun(userId) {
  const u = (state.users || []).find(o => String(o.id) === String(userId)) || state.activeEditUser;
  if (!u) return;
  const nama = escapeHtml(u.full_name || u.fullName || 'Pengguna');
  state.actionConfirmModal = {
    title: 'Hapus Akun?',
    subtitle: `Akun <strong class="text-slate-900 font-extrabold">${nama}</strong> akan dihapus: tidak bisa login lagi, data pribadinya
      dihapus, dan jabatannya (bila ada) diakhiri. Riwayat pelayanan tetap ada dengan nama "Pengguna terhapus".
      Penghapusan dicatat di menu Riwayat Perubahan. <strong class="text-rose-700">Tidak bisa dibatalkan.</strong>`,
    icon: 'trash-2',
    iconBg: 'bg-rose-50 text-rose-600 border-rose-200',
    confirmText: 'Ya, Hapus Akun',
    confirmBtnClass: 'bg-rose-600 hover:bg-rose-700 shadow-md shadow-rose-600/25',
    reasonRequired: true,
    reasonLabel: 'Alasan penghapusan',
    reasonPlaceholder: 'Wajib diisi. Contoh: Akun ganda, pendaftar salah nomor.',
    onConfirm: async () => {
      const alasan = (state.actionConfirmModal?.reason || '').trim();
      if (!alasan) { showToast('Alasan penghapusan wajib diisi.', 'error', 'Alasan Wajib Diisi'); return; }
      state.actionConfirmModal = null;
      renderApp();
      try {
        const res = await fetch(`${API_BASE}/auth/admin/users/${Number(userId)}/hapus`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ alasan }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.message || 'Gagal menghapus akun.');
        state.activeEditUser = null;
        showToast(data.message || 'Akun telah dihapus.', 'success', 'Akun Dihapus');
        await loadDashboardData();
      } catch (e) {
        showToast(e.message || 'Gagal menghapus akun.', 'error', 'Gagal Menghapus');
      }
    },
  };
  renderApp();
}
