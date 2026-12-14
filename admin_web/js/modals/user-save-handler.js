// ── User Edit Open & Save Handlers ──
function renderEditUserHeader(u, uName, status, roleCode) {
  return `<div class="p-6 border-b border-slate-100 flex items-start justify-between gap-4">
              <div class="flex items-center space-x-3.5 min-w-0">
                <div class="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center flex-shrink-0">
                  <i data-lucide="user-cog" class="w-5 h-5 text-slate-600"></i>
                </div>
                <div class="min-w-0">
                  <div class="flex flex-wrap items-center gap-2 mb-1">
                    <h3 class="text-base font-bold text-slate-900 tracking-tight">Perbarui Profil Pengguna</h3>
                    <span class="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${status === 'APPROVED' ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">
                      <span class="w-1.5 h-1.5 rounded-full ${status === 'APPROVED' ? 'bg-emerald-500' : 'bg-amber-500'}"></span>
                      <span>${status}</span>
                    </span>
                  </div>
                  <div class="flex items-center space-x-2 text-xs text-slate-500 font-medium">
                    <span class="font-bold text-slate-800 truncate">${escapeHtml(uName)}</span>
                    <span>•</span>
                    <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-bold text-[10px]">${roleCode}</span>
                  </div>
                </div>
              </div>
              <button onclick="state.activeEditUser = null; renderApp();" 
                class="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition"
                title="Tutup">
                <i data-lucide="x" class="w-5 h-5"></i>
              </button>`;
}

    function onEditPhoneInput(input) {
      let val = input.value.replace(/\D/g, '');
      if (val.startsWith('62')) val = val.substring(2);
      if (val.startsWith('0')) val = val.substring(1);
      if (val.length > 0 && !val.startsWith('8')) {
        val = '8' + val.replace(/^[^8]+/, '');
      }
      input.value = val;
    }

    function onEditRoleChanged(newRole) {
      if (!state.activeEditUser) return;
      state.activeEditUser.role_code = newRole;
      if (newRole === 'KOORDINATOR') {
        state.activeEditUser.pengurus_position = 'Koordinator';
      } else if (newRole === 'PENGURUS_LINGKUNGAN') {
        if (!state.activeEditUser.pengurus_position || state.activeEditUser.pengurus_position === 'Koordinator') {
          state.activeEditUser.pengurus_position = 'Ketua Lingkungan';
        }
      } else if (newRole === 'UMAT' || newRole === 'UMAT_PENDATANG') {
        state.activeEditUser.pengurus_position = null;
        state.activeEditUser.romo_position = null;
      } else if (newRole === 'ROMO_PAROKI') {
        if (!state.activeEditUser.romo_position) {
          state.activeEditUser.romo_position = 'Romo Paroki';
        }
        state.activeEditUser.pengurus_position = null;
      } else if (newRole === 'ROMO_ORDO') {
        if (!state.activeEditUser.romo_position) {
          state.activeEditUser.romo_position = 'Romo Ordo';
        }
        state.activeEditUser.pengurus_position = null;
      }
      renderApp();
    }


    async function openEditUserModal(userId) {
      const u = state.users.find(x => String(x.id) === String(userId));
      if (!u) return;
      state.activeEditUser = { ...u };
      state.editFormError = '';
      state.comboboxFilters = {};

      try {
        // Preload lookups if needed
        if (!state.provinsi || state.provinsi.length === 0) {
          const pRes = await fetch(`${API_BASE}/auth/provinsi`);
          state.provinsi = await pRes.json();
        }
        if (!state.keuskupan || state.keuskupan.length === 0) {
          const kRes = await fetch(`${API_BASE}/auth/keuskupan`);
          state.keuskupan = await kRes.json();
        }
        if (!state.ordo || state.ordo.length === 0) {
          const oRes = await fetch(`${API_BASE}/auth/ordo`);
          state.ordo = await oRes.json();
        }

        // Preload kabupaten-kota list
        const kkUrl = u.provinsi_id ? `${API_BASE}/auth/kabupaten-kota?provinsiId=${encodeURIComponent(u.provinsi_id)}` : `${API_BASE}/auth/kabupaten-kota`;
        const kkRes = await fetch(kkUrl);
        state.editKabupatenKotaList = await kkRes.json();

        // Preload paroki list
        const parUrl = u.keuskupan_id ? `${API_BASE}/auth/paroki?keuskupanId=${encodeURIComponent(u.keuskupan_id)}` : `${API_BASE}/auth/paroki`;
        const parRes = await fetch(parUrl);
        state.editParokiList = await parRes.json();

        // Load cascading wilayah
        if (u.paroki_id) {
          const wRes = await fetch(`${API_BASE}/auth/wilayah?parokiId=${encodeURIComponent(u.paroki_id)}`);
          state.editWilayahList = await wRes.json();
        } else {
          state.editWilayahList = [];
        }

        // Load cascading lingkungan
        if (u.wilayah_id) {
          const lRes = await fetch(`${API_BASE}/auth/lingkungan?wilayahId=${encodeURIComponent(u.wilayah_id)}`);
          state.editLingkunganList = await lRes.json();
        } else {
          state.editLingkunganList = [];
        }
      } catch (err) {
        console.error('Error preloading user profile dropdown lists:', err);
      }

      renderApp();
    }

    async function handleSaveProfile(e) {
      e.preventDefault();
      const u = state.activeEditUser;
      if (!u) return;

      const fullName = document.getElementById('editFullName').value.trim();
      const email = document.getElementById('editEmail').value.trim();
      const rawPhone = document.getElementById('editPhone').value.trim().replace(/\D/g, '');
      const roleCode = document.getElementById('editRoleCode').value;
      const accountStatus = document.getElementById('editAccountStatus').value;
      if (roleCode === 'SUPERADMIN' && (typeof isSuperAdminUser === 'function' && !isSuperAdminUser())) {
        state.editFormError = 'Hanya Super Admin yang dapat menetapkan peran Super Admin.';
        renderApp();
        return;
      }
      const origRole = (u.role_code || u.roleCode || '').toUpperCase();
      if (origRole === 'SUPERADMIN' && (typeof isSuperAdminUser === 'function' && !isSuperAdminUser())) {
        state.editFormError = 'Hanya Super Admin yang dapat mengubah data akun Super Admin.';
        renderApp();
        return;
      }
      const birthDateInput = document.getElementById('editBirthDate') ? document.getElementById('editBirthDate').value : '';
      const address = document.getElementById('editAddress') ? document.getElementById('editAddress').value.trim() : '';

      // Validate Phone Number (Must start with 8 and be 9-13 digits)
      if (!rawPhone || !rawPhone.startsWith('8')) {
        state.editFormError = 'Nomor WhatsApp wajib diawali angka 8 (setelah kode negara +62).';
        renderApp();
        return;
      }
      if (rawPhone.length < 9 || rawPhone.length > 13) {
        state.editFormError = 'Panjang nomor WhatsApp minimal 9 dan maksimal 13 digit angka.';
        renderApp();
        return;
      }
      const formattedPhone = rawPhone.startsWith('62') ? rawPhone : ('62' + rawPhone);

      // Check if phone number is already used by another user
      const isDuplicatePhone = state.users.some(other => {
        if (String(other.id) === String(u.id)) return false;
        const otherPhone = String(other.phone_number || other.phoneNumber || '').trim().replace(/\D/g, '');
        const cleanOther = otherPhone.startsWith('62') ? otherPhone : ('62' + otherPhone.replace(/^0/, ''));
        return cleanOther === formattedPhone;
      });
      if (isDuplicatePhone) {
        state.editFormError = 'Nomor WhatsApp ini sudah digunakan oleh pengguna lain. Silakan gunakan nomor yang berbeda.';
        renderApp();
        return;
      }

      const payload = {
        fullName,
        email: email || null,
        phoneNumber: formattedPhone,
        roleCode,
        // NONAKTIF (Romo pensiun) bukan status persetujuan: status persetujuan dibiarkan, akun dimatikan lewat endpoint aktif.
        ...(accountStatus === 'NONAKTIF' ? {} : { accountStatus }),
        address,
        birthDate: birthDateInput && birthDateInput.trim() ? birthDateInput.trim() : null,
      };

      const provElem = document.getElementById('editProvinsiId');
      payload.provinsiId = (provElem && provElem.value) ? parseInt(provElem.value) : null;

      const kkElem = document.getElementById('editKabupatenKotaId');
      payload.kabupatenKotaId = (kkElem && kkElem.value) ? parseInt(kkElem.value) : null;

      if (roleCode !== 'ROMO_ORDO') {
        const kElem = document.getElementById('editKeuskupanId');
        payload.keuskupanId = (kElem && kElem.value) ? parseInt(kElem.value) : null;

        const pElem = document.getElementById('editParokiId');
        payload.parokiId = (pElem && pElem.value) ? parseInt(pElem.value) : null;

        const wElem = document.getElementById('editWilayahId');
        payload.wilayahId = (wElem && wElem.value) ? parseInt(wElem.value) : null;

        const lElem = document.getElementById('editLingkunganId');
        payload.lingkunganId = (lElem && lElem.value) ? parseInt(lElem.value) : null;
      } else {
        const oElem = document.getElementById('editOrdoId');
        payload.ordoId = (oElem && oElem.value) ? parseInt(oElem.value) : null;
      }

      const curY = new Date().getFullYear();
      const isActOther = o => (o.is_jabatan_active !== false && o.isJabatanActive !== false) && (!(o.jabatan_end_year || o.jabatanEndYear) || parseInt(o.jabatan_end_year || o.jabatanEndYear) >= curY);

      const isKoor = roleCode === 'KOORDINATOR' || (payload.pengurusPosition || '').toLowerCase().includes('koordinator') || (u.pengurus_position && u.pengurus_position.toLowerCase().includes('koordinator'));

      if (roleCode === 'KOORDINATOR' || isKoor) {
        payload.roleCode = 'KOORDINATOR';
        payload.pengurusPosition = 'Koordinator';
        const dateErr = readJabatanDates(payload);
        if (dateErr) { state.editFormError = dateErr; renderApp(); return; }

        const checkKeuskupanId = payload.keuskupanId || u.keuskupan_id || u.keuskupanId;
        if (!checkKeuskupanId) {
          state.editFormError = 'Koordinator Keuskupan wajib memilih Keuskupan.';
          renderApp();
          return;
        }
        // Koordinator juga Umat: wajib tercatat di lingkungannya.
        if (!(payload.lingkunganId || u.lingkungan_id || u.lingkunganId)) {
          state.editFormError = 'Koordinator juga Umat: wajib memilih Paroki, Wilayah, dan Lingkungan tempat ia terdaftar.';
          renderApp();
          return;
        }
      } else if (roleCode === 'PENGURUS_LINGKUNGAN') {
        const pos = document.getElementById('editPengurusPosition');
        if (pos) payload.pengurusPosition = pos.value;
        const dateErr = readJabatanDates(payload);
        if (dateErr) { state.editFormError = dateErr; renderApp(); return; }

        // Check duplicate pengurus in lingkungan
        const checkLingkunganId = payload.lingkunganId || u.lingkungan_id;
        // Jabatan yang sedang diakhiri/dinonaktifkan tidak dicek, supaya jabatan ganda lama bisa dirapikan.
        if (checkLingkunganId && payload.pengurusPosition && payload.pengurusPosition !== 'Koordinator' && payload.isJabatanActive !== false) {
          const duplicatePengurus = state.users.find(other => {
            if (String(other.id) === String(u.id) || (other.account_status || other.accountStatus || '').toUpperCase() !== 'APPROVED' || (other.is_active ?? other.isActive) === false) return false;
            if (String(other.lingkungan_id || other.lingkunganId) !== String(checkLingkunganId)) return false;
            const oPos = (other.pengurus_position || other.pengurusPosition || '').toLowerCase();
            if (!oPos || oPos.includes('koordinator')) return false;
            const myPos = payload.pengurusPosition.toLowerCase();
            const match = (oPos === myPos) ||
              (myPos.includes('ketua') && !myPos.includes('wakil') && oPos.includes('ketua') && !oPos.includes('wakil')) ||
              (myPos.includes('wakil') && oPos.includes('wakil')) ||
              (myPos.includes('sekretaris') && oPos.includes('sekretaris')) ||
              (myPos.includes('bendahara') && oPos.includes('bendahara'));
            return match && isActOther(other);
          });
          if (duplicatePengurus) {
            state.editFormError = `Jabatan ${payload.pengurusPosition} pada lingkungan ini sudah diisi oleh ${duplicatePengurus.full_name || duplicatePengurus.fullName}. Pengurus dengan jabatan yang sama tidak boleh ganda dalam satu lingkungan.`;
            renderApp();
            return;
          }
        }
      } else if (roleCode === 'UMAT' || roleCode === 'UMAT_PENDATANG') {
        payload.pengurusPosition = null;
        payload.romoPosition = null;
        clearJabatan(payload);
      }

      if (roleCode === 'ROMO_PAROKI') {
        const rpos = document.getElementById('editRomoPosition');
        if (rpos) payload.romoPosition = rpos.value;
        const isKepala = isKetuaRomoPos(payload.romoPosition);
        if (isKepala) {
          const dateErr = readJabatanDates(payload);
          if (dateErr) { state.editFormError = dateErr; renderApp(); return; }
        } else {
          clearJabatan(payload);
        }
        // Jabatan yang sedang diakhiri/dinonaktifkan tidak dicek, supaya Ketua ganda lama bisa dirapikan.
        const dupKetuaP = isKepala && payload.isJabatanActive !== false
          ? findKetuaRomoLain('ROMO_PAROKI', payload.parokiId || u.paroki_id || u.parokiId, u.id) : null;
        if (dupKetuaP) {
          state.editFormError = `Paroki ini sudah memiliki Ketua Romo Paroki aktif (${dupKetuaP.full_name || dupKetuaP.fullName}). Setiap paroki hanya boleh memiliki 1 Ketua Romo Paroki. Akhiri dulu jabatan Ketua yang lama.`;
          renderApp();
          return;
        }
      }

      if (roleCode === 'ROMO_ORDO') {
        const ropos = document.getElementById('editRomoOrdoPosition') || document.getElementById('editRomoPosition');
        if (ropos) payload.romoPosition = ropos.value;
        const isKetuaOrdo = isKetuaRomoPos(payload.romoPosition);
        if (isKetuaOrdo) {
          const dateErr = readJabatanDates(payload);
          if (dateErr) { state.editFormError = dateErr; renderApp(); return; }
        } else {
          clearJabatan(payload);
        }
        const dupKetuaO = isKetuaOrdo && payload.isJabatanActive !== false
          ? findKetuaRomoLain('ROMO_ORDO', payload.ordoId || u.ordo_id || u.ordoId, u.id) : null;
        if (dupKetuaO) {
          state.editFormError = `Ordo ini sudah memiliki Ketua Romo Ordo aktif (${dupKetuaO.full_name || dupKetuaO.fullName}). Setiap ordo hanya boleh memiliki 1 Ketua Romo Ordo. Akhiri dulu jabatan Ketua yang lama.`;
          renderApp();
          return;
        }
      }

      state.isSavingProfile = true;
      state.editFormError = '';
      renderApp();

      try {
        const res = await fetch(`${API_BASE}/auth/profile/${u.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (res.ok || data.statusCode === 200) {
          let pesanAktif = null;
          try {
            pesanAktif = await terapkanStatusAktif(u, accountStatus);
          } catch (errAktif) {
            state.isSavingProfile = false;
            state.editFormError = `Profil tersimpan, tetapi status aktif belum berubah: ${errAktif.message}`;
            showToast(state.editFormError, 'error', 'Status Akun Belum Berubah');
            await loadDashboardData();
            return;
          }
          state.activeEditUser = null;
          state.isSavingProfile = false;
          state.editFormError = '';
          showToast(pesanAktif || `Data profil pengguna "${fullName}" berhasil diperbarui!`, 'success', 'Profil Diperbarui! ✨');
          await loadDashboardData();
        } else {
          const errMsg = Array.isArray(data.message) ? data.message.join(', ') : (data.message || 'Gagal menyimpan profil pengguna.');
          state.editFormError = errMsg;
          state.isSavingProfile = false;
          showToast(errMsg, 'error', 'Gagal Memperbarui Profil');
          renderApp();
        }
      } catch (err) {
        state.editFormError = 'Terjadi kesalahan saat menghubungi server backend.';
        state.isSavingProfile = false;
        showToast('Terjadi kesalahan jaringan atau server backend offline.', 'error', 'Koneksi Gagal');
        renderApp();
      }
    }
