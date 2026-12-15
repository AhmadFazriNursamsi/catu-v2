// ── Pembaruan otomatis & status sambungan ──
// 1) Setelah deploy, halaman yang sedang terbuka memuat ulang sendiri (tanpa hard refresh): versi build dibaca dari
//    build-version.txt (dibuat Dockerfile tiap build; alamat relatif agar /dev/ membaca versinya sendiri) tiap 60 detik dan saat tab kembali aktif.
//    Bila admin sedang mengisi form / membuka jendela, muat ulang ditunda dan muncul tombol "Muat ulang".
// 2) Pita status di atas layar: "Memuat data…" dan "Server sedang diperbarui, mencoba lagi…" (lihat loadDashboardData).

const APP_UPDATE_CHECK_MS = 60 * 1000;
let appBuildVersion = null;

function appSyncBannerEl() {
  let el = document.getElementById('catu-sync-banner');
  if (!el) {
    el = document.createElement('div');
    el.id = 'catu-sync-banner';
    el.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[9999] hidden';
    document.body.appendChild(el);
  }
  return el;
}

// tone: 'info' | 'warning'. action: { label, onClick } opsional.
function setSyncBanner(message, tone, action) {
  const el = appSyncBannerEl();
  if (!message) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const color = tone === 'warning' ? 'bg-amber-50 text-amber-900 border-amber-300' : 'bg-blue-50 text-blue-900 border-blue-200';
  el.classList.remove('hidden');
  el.innerHTML = `
    <div class="flex items-center gap-3 px-4 py-2.5 rounded-xl border shadow-lg text-xs font-bold ${color}">
      <span>${escapeHtml(message)}</span>
      ${action ? `<button type="button" id="catu-sync-banner-btn" class="px-3 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold">${escapeHtml(action.label)}</button>` : ''}
    </div>`;
  if (action) document.getElementById('catu-sync-banner-btn').onclick = action.onClick;
}

// Admin sedang bekerja: jangan dimuat ulang paksa (isian form bisa hilang).
function isAdminBusy() {
  if (state.activeEditUser || state.activeMasterModal || state.actionConfirmModal || state.deleteConfirmModal ||
      state.activeUserProfile || state.activeOrderDetail || state.activeChatOrder || state.activeLogDetailModal || state.activeRiwayat) return true;
  const a = document.activeElement;
  return !!(a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && a.value);
}

async function fetchBuildVersion() {
  try {
    const res = await fetch(`build-version.txt?_t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null; // lokal (vite dev) tidak punya berkas ini: fitur diam saja
    const v = (await res.text()).trim();
    return v && v.length < 64 ? v : null;
  } catch (_) {
    return null; // server sedang dimulai ulang: coba lagi di putaran berikutnya
  }
}

async function checkAppUpdate() {
  const v = await fetchBuildVersion();
  if (!v) return;
  if (!appBuildVersion) { appBuildVersion = v; return; }
  if (v === appBuildVersion) return;
  if (!isAdminBusy()) { window.location.reload(); return; }
  setSyncBanner('Versi baru CATU Admin sudah tersedia.', 'info', { label: 'Muat ulang', onClick: () => window.location.reload() });
}

(function installAppUpdate() {
  checkAppUpdate();
  setInterval(checkAppUpdate, APP_UPDATE_CHECK_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkAppUpdate(); });
})();
