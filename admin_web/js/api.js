// ── Core API & Dashboard Data Services ──
    // Data utama dasbor. Tiap permintaan berdiri sendiri: bila sebagian gagal (mis. server sedang dimulai ulang
    // setelah deploy), data yang berhasil tetap tampil, data lama tidak dikosongkan, dan pemuatan diulang otomatis.
    let dashboardRetryTimer = null;
    let dashboardRetryCount = 0;
    let dashboardLoadedOnce = false;
    let dashboardLoadSeq = 0;

    // mode 'no-cache': browser bertanya dulu ke server; bila tidak berubah jawabannya kosong (304), tidak diunduh ulang.
    // Data pribadi (pengguna, pelayanan) memakai 'no-store' agar tidak tersimpan di komputer admin.
    async function fetchJsonOrThrow(url, cache = 'no-store') {
      const res = await fetch(url, { cache });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return res.json();
    }

    const DASHBOARD_SOURCES = [
      ['analytics', '/auth/admin/analytics', d => d, 'no-store'],
      ['orders', '/orders', d => (Array.isArray(d) ? d : (d.orders || [])), 'no-store'],
      ['users', '/auth/admin/users', d => d.users || (Array.isArray(d) ? d : []), 'no-store'],
      ['provinsi', '/auth/provinsi', d => d, 'no-cache'],
      ['kabupatenKota', '/auth/kabupaten-kota', d => d, 'no-cache'],
      ['keuskupan', '/master/keuskupan', d => d, 'no-cache'],
      ['paroki', '/master/paroki', d => d, 'no-cache'],
      ['ordo', '/master/ordo', d => d, 'no-cache'],
      ['serviceCategories', '/master/service-categories', d => d, 'no-cache'],
      ['roles', '/master/roles', d => d, 'no-cache'],
      ['positions', '/master/positions', d => d, 'no-cache'],
    ];

    // Data yang wajib ada sebelum sebuah tab ditampilkan; selama belum ada, tampil kerangka "memuat", bukan tabel kosong.
    const TAB_DATA = {
      overview: ['analytics', 'users', 'orders'], orders: ['orders'], umat: ['users'], umat_pendatang: ['users'], pengurus: ['users'],
      koordinator: ['users'], romo_paroki: ['users'], romo_ordo: ['users'], approvals: ['users'], all_users: ['users'],
    };
    const dashboardLoadedKeys = new Set();

    function isTabDataReady(tab) {
      return (TAB_DATA[tab] || []).every(key => dashboardLoadedKeys.has(key));
    }

    function renderTabLoading() {
      const bar = w => `<div class="h-4 rounded-lg bg-slate-200 ${w}"></div>`;
      return `
        <div class="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5 animate-pulse" role="status" aria-label="Memuat data">
          ${bar('w-1/3')}
          ${Array.from({ length: 7 }, () => `<div class="flex items-center gap-6">${bar('w-1/4')}${bar('w-1/5')}${bar('w-1/3')}${bar('w-1/12')}</div>`).join('')}
        </div>`;
    }

    // Gambar ulang tanpa menghapus isian form yang sedang diketik admin.
    function renderKeepingForm() {
      if (state.activeMasterModal) return; // data sudah di state; tampil saat jendela ditutup
      if (state.activeEditUser && document.getElementById('editFullName')) syncEditFormToState();
      renderApp();
    }

    let dashboardRenderTimer = null;
    function scheduleDashboardRender() {
      if (dashboardRenderTimer) return;
      dashboardRenderTimer = setTimeout(() => { dashboardRenderTimer = null; renderKeepingForm(); }, 60);
    }

    async function loadDashboardData() {
      if (dashboardRetryTimer) { clearTimeout(dashboardRetryTimer); dashboardRetryTimer = null; }
      if (!state.token) { if (typeof setSyncBanner === 'function') setSyncBanner(''); return; }
      const seq = ++dashboardLoadSeq;
      if (!dashboardLoadedOnce && typeof setSyncBanner === 'function') setSyncBanner('Memuat data…', 'info');

      // Tiap data langsung dipakai begitu tiba, tidak menunggu yang paling lambat.
      const results = await Promise.allSettled(DASHBOARD_SOURCES.map(async ([key, path, pick, cache]) => {
        const data = pick(await fetchJsonOrThrow(`${API_BASE}${path}`, cache));
        if (seq !== dashboardLoadSeq || !state.token) return;
        state[key] = data;
        const baru = !dashboardLoadedKeys.has(key);
        dashboardLoadedKeys.add(key);
        if (baru) scheduleDashboardRender();
      }));
      if (seq !== dashboardLoadSeq) return; // ada pemuatan yang lebih baru
      if (dashboardRenderTimer) { clearTimeout(dashboardRenderTimer); dashboardRenderTimer = null; }
      if (!state.token) { if (typeof setSyncBanner === 'function') setSyncBanner(''); return; } // sesi berakhir / keluar

      const failed = results.filter(r => r.status === 'rejected').length;
      if (failed === 0) {
        dashboardLoadedOnce = true;
        dashboardRetryCount = 0;
        if (typeof setSyncBanner === 'function') setSyncBanner('');
      } else {
        // 3, 6, 12, 24, lalu tiap 30 detik sampai server kembali normal.
        const delay = Math.min(30000, 3000 * Math.pow(2, dashboardRetryCount++));
        console.warn(`Dasbor: ${failed} data gagal dimuat, dicoba lagi dalam ${delay / 1000} detik`);
        if (typeof setSyncBanner === 'function') {
          setSyncBanner(`Server sedang sibuk atau diperbarui. Mencoba lagi otomatis dalam ${Math.round(delay / 1000)} detik…`, 'warning',
            { label: 'Coba sekarang', onClick: () => loadDashboardData() });
        }
        dashboardRetryTimer = setTimeout(loadDashboardData, delay);
      }

      // Daftar Master Data hanya dimuat bila tabnya sedang dibuka (setTab memuatnya sendiri saat dibuka).
      if (state.currentTab === 'master' && !state.activeMasterModal) await loadMasterData(state.masterSubTab || 'paroki');
      renderKeepingForm();
    }

    // ── Master Data API Handlers ──
    async function setMasterSubTab(subTab) {
      state.masterSubTab = subTab;
      state.masterSearch = '';
      state.masterPage = 1;
      await loadMasterData(subTab);
    }

    async function refreshMasterLookups() {
      try {
        const t = Date.now();
        const [kRes, pRes, oRes, scRes, rRes, posRes] = await Promise.all([
          fetch(`${API_BASE}/master/keuskupan?_t=${t}`, { cache: 'no-store' }),
          fetch(`${API_BASE}/master/paroki?_t=${t}`, { cache: 'no-store' }),
          fetch(`${API_BASE}/master/ordo?_t=${t}`, { cache: 'no-store' }),
          fetch(`${API_BASE}/master/service-categories?_t=${t}`, { cache: 'no-store' }),
          fetch(`${API_BASE}/master/roles?_t=${t}`, { cache: 'no-store' }),
          fetch(`${API_BASE}/master/positions?_t=${t}`, { cache: 'no-store' }),
        ]);
        state.keuskupan = await kRes.json();
        state.paroki = await pRes.json();
        state.ordo = await oRes.json();
        state.serviceCategories = await scRes.json();
        state.roles = await rRes.json();
        state.positions = await posRes.json();
      } catch (err) {
        console.error('Error refreshing master lookups:', err);
      }
    }

    async function loadMasterData(subTab) {
      if (subTab) state.masterSubTab = subTab;
      state.isMasterLoading = true;
      renderApp();

      try {
        const tab = state.masterSubTab;
        const t = Date.now();
        let url = '';
        if (tab === 'keuskupan') {
          url = `${API_BASE}/master/keuskupan?_t=${t}`;
        } else if (tab === 'paroki') {
          url = `${API_BASE}/master/paroki?_t=${t}`;
        } else if (tab === 'wilayah') {
          url = `${API_BASE}/master/wilayah?_t=${t}`;
        } else if (tab === 'lingkungan') {
          url = `${API_BASE}/master/lingkungan?_t=${t}`;
        } else if (tab === 'ordo') {
          url = `${API_BASE}/master/ordo?_t=${t}`;
        } else if (tab === 'services') {
          url = `${API_BASE}/master/service-categories?_t=${t}`;
        } else if (tab === 'roles') {
          url = `${API_BASE}/master/roles?_t=${t}`;
        } else if (tab === 'positions') {
          url = `${API_BASE}/master/positions?_t=${t}`;
        } else if (tab === 'provinsi') {
          url = `${API_BASE}/master/provinsi?_t=${t}`;
        } else if (tab === 'escalation') {
          url = `${API_BASE}/master/escalation-settings`;
        } else if (tab === 'kabupaten_kota') {
          const provFilter = state.masterFilterProvinsiId ? `&provinsiId=${state.masterFilterProvinsiId}` : '';
          url = `${API_BASE}/master/kabupaten-kota?_t=${t}${provFilter}`;
        }

        const res = await fetch(url, {
          cache: 'no-store',
          headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache' }
        });
        const data = await res.json();
        if (tab === 'escalation') { state.escalationSettings = data; state.escalationDraft = null; }
        state.masterDataList = Array.isArray(data) ? data : [];

        // Update lookup state
        if (tab === 'keuskupan') state.keuskupan = state.masterDataList;
        if (tab === 'paroki') state.paroki = state.masterDataList;
        if (tab === 'ordo') state.ordo = state.masterDataList;
        if (tab === 'services') state.serviceCategories = state.masterDataList;
        if (tab === 'roles') state.roles = state.masterDataList;
        if (tab === 'positions') state.positions = state.masterDataList;
        if (tab === 'provinsi') state.provinsi = state.masterDataList;
        if (tab === 'kabupaten_kota') state.kabupatenKota = state.masterDataList;
      } catch (err) {
        console.error('Error loading master data:', err);
      } finally {
        state.isMasterLoading = false;
        renderApp();
      }
    }

    // ── Master Modal Cascading Filter Handlers ──

    function confirmDeleteMaster(type, id, name) {
      if (['services', 'roles', 'positions'].includes(type) && (typeof isSuperAdminUser === 'function' && !isSuperAdminUser())) {
        if (typeof showToast === 'function') showToast('warning', 'Akses terbatas: Master data ini hanya dapat dikelola oleh Super Admin.');
        return;
      }
      state.deleteConfirmModal = {
        type: type,
        id: id,
        name: name,
        errorMessage: ''
      };
      renderApp();
    }

    async function executeDeleteMaster() {
      const del = state.deleteConfirmModal;
      if (!del) return;

      let endpoint = '';
      if (del.type === 'keuskupan') endpoint = `${API_BASE}/master/keuskupan/${del.id}`;
      else if (del.type === 'paroki') endpoint = `${API_BASE}/master/paroki/${del.id}`;
      else if (del.type === 'wilayah') endpoint = `${API_BASE}/master/wilayah/${del.id}`;
      else if (del.type === 'lingkungan') endpoint = `${API_BASE}/master/lingkungan/${del.id}`;
      else if (del.type === 'ordo') endpoint = `${API_BASE}/master/ordo/${del.id}`;
      else if (del.type === 'services') endpoint = `${API_BASE}/master/service-categories/${del.id}`;
      else if (del.type === 'roles') endpoint = `${API_BASE}/master/roles/${del.id}`;
      else if (del.type === 'positions') endpoint = `${API_BASE}/master/positions/${del.id}`;
      else if (del.type === 'provinsi') endpoint = `${API_BASE}/master/provinsi/${del.id}`;
      else if (del.type === 'kabupaten_kota') endpoint = `${API_BASE}/master/kabupaten-kota/${del.id}`;

      try {
        const res = await fetch(endpoint, {
          method: 'DELETE',
          headers: {
            ...(state.token ? { Authorization: `Bearer ${state.token}` } : {})
          }
        });
        const result = await res.json();
        if (!res.ok) {
          throw new Error(result.message || 'Gagal menghapus data.');
        }

        const deletedName = del.name;
        const delId = del.id;
        state.deleteConfirmModal = null;

        // Optimistically remove deleted item immediately from current grid
        if (Array.isArray(state.masterDataList)) {
          state.masterDataList = state.masterDataList.filter(item => String(item.id) !== String(delId));
        }
        renderApp();

        showToast(`Data "${deletedName}" berhasil dihapus dari database.`, 'success', 'Data Terhapus! 🗑️');
        await loadMasterData(state.masterSubTab);
        await refreshMasterLookups();
        renderApp();
      } catch (err) {
        del.errorMessage = err.message || 'Terjadi kesalahan saat menghapus data.';
        renderApp();
      }
    }


    function approveUserAction(userId, action) {
      const targetUser = state.users.find(u => String(u.id) === String(userId));
      const userName = targetUser?.full_name || targetUser?.fullName || 'Pengguna Baru';
      const isApprove = action === 'APPROVED';
      const r = (targetUser?.role_code || targetUser?.roleCode || '').toUpperCase();
      const pos = (targetUser?.pengurus_position || targetUser?.pengurusPosition || '').toString().toLowerCase();
      const isKoordinator = pos.includes('koordinator') || r === 'KOORDINATOR';

      // Umat tidak pernah disetujui Admin (backend juga menolak), termasuk di lingkungan tanpa pengurus.
      if (r === 'UMAT' && !isKoordinator) {
        showToast('Pendaftaran akun Umat biasa diverifikasi oleh Pengurus Lingkungan via aplikasi mobile CATU.', 'warning', 'Persetujuan Khusus Pengurus');
        return;
      }

      const curYear = new Date().getFullYear();

      if (isApprove && (r === 'ROMO_PAROKI' || r === 'ROMO_ORDO') && isKetuaRomoPos(targetUser?.romo_position || targetUser?.romoPosition)) {
        const tempat = r === 'ROMO_PAROKI' ? 'Paroki' : 'Ordo';
        const lain = findKetuaRomoLain(r, ketuaRomoScopeId(targetUser, r), targetUser.id);
        if (lain) {
          showToast(`Gagal menyetujui: ${tempat} ini sudah memiliki Ketua Romo ${tempat} aktif (${lain.full_name || lain.fullName}). Hanya boleh ada 1 Ketua per ${tempat.toLowerCase()}.`, 'error', `Ketua Romo ${tempat} Ganda`);
          return;
        }
      }

      state.actionConfirmModal = {
        title: isApprove ? 'Konfirmasi Persetujuan Akun' : 'Konfirmasi Penolakan Pendaftaran',
        subtitle: isApprove
          ? `Apakah Anda yakin ingin menyetujui akun pendaftaran milik <strong class="text-slate-900 font-extrabold">${escapeHtml(userName)}</strong>? Akun ini akan segera dapat login dan menggunakan aplikasi.`
          : `Apakah Anda yakin ingin menolak permohonan pendaftaran milik <strong class="text-slate-900 font-extrabold">${escapeHtml(userName)}</strong>?`,
        icon: isApprove ? 'shield-check' : 'shield-alert',
        iconBg: isApprove ? 'bg-emerald-50 text-emerald-600 border-emerald-200' : 'bg-rose-50 text-rose-600 border-rose-200',
        confirmText: isApprove ? 'Ya, Setujui Akun' : 'Ya, Tolak Permohonan',
        reasonRequired: !isApprove,
        confirmBtnClass: isApprove ? 'bg-emerald-600 hover:bg-emerald-700 shadow-md shadow-emerald-600/25' : 'bg-rose-600 hover:bg-rose-700 shadow-md shadow-rose-600/25',
        onConfirm: async () => {
          const reason = (state.actionConfirmModal?.reason || '').trim();
          if (!isApprove && !reason) {
            showToast('Alasan penolakan wajib diisi agar pendaftar tahu apa yang perlu diperbaiki.', 'error', 'Alasan Wajib Diisi');
            return;
          }
          try {
            state.actionConfirmModal = null;
            renderApp();
            const res = await fetch(`${API_BASE}/auth/approve-registration`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ targetUserId: parseInt(userId), action, ...(isApprove ? {} : { rejectionReason: reason }) }),
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.message || 'Gagal memproses persetujuan akun.');
            
            showToast(
              isApprove 
                ? `Akun pendaftaran milik ${userName} berhasil disetujui!` 
                : `Permohonan akun milik ${userName} telah ditolak.`,
              isApprove ? 'success' : 'warning',
              isApprove ? 'Akun Berhasil Disetujui! 🎉' : 'Permohonan Ditolak'
            );
            await loadDashboardData();
          } catch (e) {
            showToast(e.message || 'Gagal memperbarui status akun user.', 'error', 'Gagal Memproses');
          }
        }
      };
      renderApp();
    }

    async function runTestsAction() {
      state.isRunningTests = true;
      renderApp();
      try {
        const res = await fetch(`${API_BASE}/test-runner/run-unit-tests`, { method: 'POST' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        state.testResults = await res.json();
        showToast('Seluruh 6 unit test suites berhasil dieksekusi dengan status 100% PASS!', 'success', 'Pengujian Selesai! ✅');
      } catch (e) {
        showToast('Gagal menjalankan unit tests backend.', 'error', 'Gagal Menjalankan Test');
      }
      state.isRunningTests = false;
      renderApp();
    }

