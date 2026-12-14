// ── Romo Paroki & Romo Ordo Management Views ──
function getRomoParokiPositionLabel(pos) {
  const p = (pos || '').trim();
  if (isKetuaRomoPos(p)) {
    return 'Ketua Romo Paroki';
  }
  if (p === 'ROMO_BIASA') return 'Romo Paroki';
  return p || 'Romo Paroki';
}

function getRomoOrdoPositionLabel(pos) {
  const p = (pos || '').trim();
  if (isKetuaRomoPos(p)) {
    return 'Ketua Romo Ordo';
  }
  return 'Romo Ordo';
}

function romoBadge(text, tone) {
  const c = { green: 'bg-emerald-50 text-emerald-800 border-emerald-200|bg-emerald-500', red: 'bg-rose-50 text-rose-700 border-rose-200|bg-rose-500', amber: 'bg-amber-50 text-amber-800 border-amber-300|bg-amber-500' }[tone].split('|');
  return `<span class="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full ${c[0]} border font-bold text-[10.5px]"><span class="w-1.5 h-1.5 rounded-full ${c[1]}"></span><span>${text}</span></span>`;
}

// Status AKUN: dapat masuk & dipakai (disetujui dan tidak dinonaktifkan admin).
function renderRomoAccountBadge(u) {
  const active = u.is_active ?? u.isActive;
  return active === false ? romoBadge('NONAKTIF', 'red') : romoBadge('AKTIF', 'green');
}

// Status JABATAN: hanya untuk Ketua Romo (punya masa jabatan); Romo biasa tidak punya masa jabatan.
// Ketua ganda (data lama): ditandai agar Admin mengakhiri salah satu jabatan.
function renderRomoStatusBadge(u, isLeader, gandaIds) {
  if (!isLeader) return '<span class="text-slate-400 font-semibold text-xs" title="Romo biasa tidak memiliki masa jabatan">—</span>';
  const currentYear = new Date().getFullYear();
  const endY = jabatanRomoEndYear(u);
  const isExpired = (endY && endY < currentYear) || u.is_jabatan_active === false;
  if (isExpired) return romoBadge('BERAKHIR', 'red');
  const ganda = gandaIds && gandaIds.has(String(u.id))
    ? `<div class="mt-1" title="Ada lebih dari 1 Ketua aktif di tempat yang sama. Akhiri jabatan salah satunya.">${romoBadge('KETUA GANDA', 'amber')}</div>` : '';
  return romoBadge('AKTIF', 'green') + ganda;
}

function renderRomoParokiTable(filtered) {
      const gandaP = ketuaRomoGandaIds('ROMO_PAROKI');
      return `<div class="overflow-x-auto">
              <table class="w-full min-w-[860px] text-left text-xs">
                <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
                  <tr>
                    <th class="px-6 py-4">NAMA ROMO</th>
                    <th class="px-6 py-4">KOTA / DOMISILI</th>
                    <th class="px-6 py-4">PAROKI</th>
                    <th class="px-6 py-4">JABATAN PASTORAL</th>
                    <th class="px-6 py-4 text-center">STATUS AKUN</th>
                    <th class="px-6 py-4 text-center">STATUS JABATAN</th>
                    <th class="px-6 py-4">NO. WHATSAPP</th>
                    <th class="px-6 py-4 text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
                  ${filtered.length === 0 ? `
                    <tr>
                      <td colspan="8" class="text-center py-16 text-slate-400 space-y-3">
                        <div class="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                          <i data-lucide="church" class="w-7 h-7"></i>
                        </div>
                        <p class="font-bold text-slate-700 text-sm">Tidak ada Romo Paroki yang sesuai filter</p>
                      </td>
                    </tr>
                  ` : filtered.map(u => `
                    <tr onclick="viewUserProfileModal('${u.id}')" class="hover:bg-slate-50/80 transition duration-150 cursor-pointer group">
                      <td class="px-6 py-4">
                        <p class="font-bold text-slate-900 text-sm tracking-tight group-hover:text-blue-900 transition">${escapeHtml(u.full_name || 'Romo Paroki')}</p>
                        <p class="text-[11px] text-slate-400 font-medium truncate max-w-xs mt-0.5">${escapeHtml(u.email || '-')}</p>
                      </td>
                      <td class="px-6 py-4 text-slate-700 font-medium text-xs">
                        <span class="truncate block max-w-[170px]">${escapeHtml(u.kota_name || u.address || '-')}</span>
                      </td>
                      <td class="px-6 py-4 text-slate-700 font-medium text-xs">
                        <span class="truncate block max-w-[180px]">${escapeHtml(u.paroki_name || '-')}</span>
                      </td>
                      <td class="px-6 py-4 font-semibold text-slate-800 text-xs">
                        <span>${escapeHtml(getRomoParokiPositionLabel(u.romo_position))}</span>
                      </td>
                      <td class="px-6 py-4 text-center">
                        ${renderRomoAccountBadge(u)}
                      </td>
                      <td class="px-6 py-4 text-center">
                        ${renderRomoStatusBadge(u, isKetuaRomoPos(u.romo_position), gandaP)}
                      </td>
                      <td class="px-6 py-4 font-semibold text-slate-700">
                        <span class="inline-flex items-center space-x-1.5 text-xs">
                          <i data-lucide="phone" class="w-3.5 h-3.5 text-slate-400"></i>
                          <span>${escapeHtml(u.phone_number)}</span>
                        </span>
                      </td>
                      <td class="px-6 py-4 text-right">
                        <div class="inline-flex items-center justify-end space-x-2">
                          <button onclick="event.stopPropagation(); openEditUserModal('${u.id}')"
                            class="inline-flex items-center space-x-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition py-1 px-1.5 rounded hover:bg-slate-100">
                            <i data-lucide="edit-3" class="w-3.5 h-3.5 text-slate-500"></i>
                            <span>Edit</span>
                          </button>
                          <span class="text-slate-300">·</span>
                          <button onclick="event.stopPropagation(); viewUserProfileModal('${u.id}')"
                            class="inline-flex items-center space-x-1 text-xs font-semibold text-blue-700 hover:text-blue-900 transition py-1 px-1.5 rounded hover:bg-blue-50">
                            <i data-lucide="eye" class="w-3.5 h-3.5 text-blue-600"></i>
                            <span>Detail</span>
                          </button>
                          ${isKetuaRomoPos(u.romo_position) ? renderTombolAkhiriJabatan(u) : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>`;
    }

    function renderRomoParokiTab() {
      const q = (state.romoParokiSearch || '').toLowerCase().trim();
      const hasFilter = state.romoParokiSearch || state.romoParokiFilterPosition || state.romoParokiFilterParoki;

      const allRomoParokiUsers = state.users.filter(u => (u.role_code || u.roleCode || '').toUpperCase() === 'ROMO_PAROKI');
      const parokiList = state.paroki?.length > 0 ? state.paroki : Array.from(new Set(allRomoParokiUsers.map(u => u.paroki_name).filter(Boolean))).map(name => ({ id: name, name }));
      const positionList = ['Ketua Romo Paroki', 'Romo Paroki'];

      const list = state.users.filter(u => {
        const role = (u.role_code || u.roleCode || '').toUpperCase();
        const status = (u.account_status || u.accountStatus || '').toUpperCase();
        if (role !== 'ROMO_PAROKI' || status !== 'APPROVED') return false;

        if (state.romoParokiFilterPosition) {
          if (getRomoParokiPositionLabel(u.romo_position) !== state.romoParokiFilterPosition) return false;
        }

        if (state.romoParokiFilterParoki) {
          const matchPar = String(u.paroki_id) === String(state.romoParokiFilterParoki) || (u.paroki_name === state.romoParokiFilterParoki);
          if (!matchPar) return false;
        }

        if (q) {
          const name = (u.full_name || u.fullName || '').toLowerCase();
          const email = (u.email || '').toLowerCase();
          const phone = (u.phone_number || u.phoneNumber || '').toLowerCase();
          const pos = getRomoParokiPositionLabel(u.romo_position).toLowerCase();
          const par = (u.paroki_name || u.parokiName || '').toLowerCase();
          const kota = (u.kota_name || u.address || '').toLowerCase();
          const prov = (u.provinsi_name || '').toLowerCase();
          if (!name.includes(q) && !email.includes(q) && !phone.includes(q) && !pos.includes(q) && !par.includes(q) && !kota.includes(q) && !prov.includes(q)) return false;
        }
        return true;
      });

      return `
        <div class="space-y-6 animate-fade-in">
          <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
            <div class="p-4 sm:p-6 border-b border-slate-200/80 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
              <div class="relative w-full max-w-md">
                <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i>
                <input type="text" id="romoParokiSearchInput" placeholder="Cari Romo Paroki, nama, kota, email, paroki..." value="${escapeHtml(state.romoParokiSearch)}"
                  oninput="state.romoParokiSearch = this.value; renderApp();"
                  class="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm transition" />
              </div>

              <div class="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
                <div class="relative w-full sm:w-auto">
                  <select onchange="state.romoParokiFilterPosition = this.value; renderApp();"
                    class="w-full sm:w-auto pl-3.5 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm">
                    <option value="">Semua Posisi Pastoral</option>
                    ${positionList.map(pos => `
                      <option value="${escapeHtml(pos)}" ${state.romoParokiFilterPosition === pos ? 'selected' : ''}>${escapeHtml(pos)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="relative w-full sm:w-auto">
                  <select onchange="state.romoParokiFilterParoki = this.value; renderApp();"
                    class="w-full sm:w-auto pl-3.5 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm max-w-none sm:max-w-[210px] truncate">
                    <option value="">Semua Paroki</option>
                    ${parokiList.map(p => `
                      <option value="${escapeHtml(p.id || p.name)}" ${String(state.romoParokiFilterParoki) === String(p.id || p.name) ? 'selected' : ''}>${escapeHtml(p.name)}</option>
                    `).join('')}
                  </select>
                </div>

                ${hasFilter ? `
                  <button onclick="state.romoParokiSearch = ''; state.romoParokiFilterPosition = ''; state.romoParokiFilterParoki = ''; renderApp();"
                    class="inline-flex items-center space-x-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 text-slate-500"></i>
                    <span>Reset</span>
                  </button>
                ` : ''}

                <span class="px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold whitespace-nowrap">
                  ${list.length} Romo Paroki
                </span>
              </div>
            </div>

            ${renderRomoParokiTable(list)}
            ${renderRiwayatKetuaSection('ROMO_PAROKI', state.romoParokiFilterParoki)}
      `;
    }

    // ── Tab: Romo Ordo ──
    function renderRomoOrdoTab() {
      const q = (state.romoOrdoSearch || '').toLowerCase().trim();
      const hasFilter = state.romoOrdoSearch || state.romoOrdoFilterOrdo || state.romoOrdoFilterPosition;

      const allRomoOrdoUsers = state.users.filter(u => (u.role_code || u.roleCode || '').toUpperCase() === 'ROMO_ORDO');
      const ordoList = state.ordo?.length > 0 ? state.ordo : Array.from(new Set(allRomoOrdoUsers.map(u => u.ordo_name).filter(Boolean))).map(name => ({ id: name, name }));
      const positionList = ['Ketua Romo Ordo', 'Romo Ordo'];
      const gandaO = ketuaRomoGandaIds('ROMO_ORDO');

      const list = state.users.filter(u => {
        const role = (u.role_code || u.roleCode || '').toUpperCase();
        const status = (u.account_status || u.accountStatus || '').toUpperCase();
        if (role !== 'ROMO_ORDO' || status !== 'APPROVED') return false;

        if (state.romoOrdoFilterOrdo) {
          const matchOrdo = String(u.ordo_id) === String(state.romoOrdoFilterOrdo) || (u.ordo_name === state.romoOrdoFilterOrdo);
          if (!matchOrdo) return false;
        }

        if (state.romoOrdoFilterPosition) {
          if (getRomoOrdoPositionLabel(u.romo_position) !== state.romoOrdoFilterPosition) return false;
        }

        if (q) {
          const name = (u.full_name || u.fullName || '').toLowerCase();
          const email = (u.email || '').toLowerCase();
          const phone = (u.phone_number || u.phoneNumber || '').toLowerCase();
          const pos = getRomoOrdoPositionLabel(u.romo_position).toLowerCase();
          const ordo = (u.ordo_name || '').toLowerCase();
          const kota = (u.kota_name || u.address || '').toLowerCase();
          const prov = (u.provinsi_name || '').toLowerCase();
          if (!name.includes(q) && !email.includes(q) && !phone.includes(q) && !pos.includes(q) && !ordo.includes(q) && !kota.includes(q) && !prov.includes(q)) return false;
        }
        return true;
      });

      return `
        <div class="space-y-6 animate-fade-in">
          <div class="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
            <div class="p-4 sm:p-6 border-b border-slate-200/80 bg-slate-50/50 flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4">
              <div class="relative w-full max-w-md">
                <i data-lucide="search" class="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"></i>
                <input type="text" id="romoOrdoSearchInput" placeholder="Cari Romo Ordo, nama, kota, email, ordo..." value="${escapeHtml(state.romoOrdoSearch)}"
                  oninput="state.romoOrdoSearch = this.value; renderApp();"
                  class="w-full pl-10 pr-9 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm transition" />
              </div>

              <div class="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto">
                <div class="relative w-full sm:w-auto">
                  <select onchange="state.romoOrdoFilterOrdo = this.value; renderApp();"
                    class="w-full sm:w-auto pl-3.5 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm max-w-none sm:max-w-[210px] truncate">
                    <option value="">Semua Ordo Religius</option>
                    ${ordoList.map(o => `
                      <option value="${escapeHtml(o.id || o.name)}" ${String(state.romoOrdoFilterOrdo) === String(o.id || o.name) ? 'selected' : ''}>${escapeHtml(o.name)}</option>
                    `).join('')}
                  </select>
                </div>

                <div class="relative w-full sm:w-auto">
                  <select onchange="state.romoOrdoFilterPosition = this.value; renderApp();"
                    class="w-full sm:w-auto pl-3.5 pr-8 py-2.5 bg-white border border-slate-200 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400 shadow-sm">
                    <option value="">Semua Jabatan Ordo</option>
                    ${positionList.map(pos => `
                      <option value="${escapeHtml(pos)}" ${state.romoOrdoFilterPosition === pos ? 'selected' : ''}>${escapeHtml(pos)}</option>
                    `).join('')}
                  </select>
                </div>

                ${hasFilter ? `
                  <button onclick="state.romoOrdoSearch = ''; state.romoOrdoFilterOrdo = ''; state.romoOrdoFilterPosition = ''; renderApp();"
                    class="inline-flex items-center space-x-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 text-slate-500"></i>
                    <span>Reset</span>
                  </button>
                ` : ''}

                <span class="px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold whitespace-nowrap">
                  ${list.length} Romo Ordo
                </span>
              </div>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full min-w-[860px] text-left text-xs">
                <thead class="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 tracking-wider uppercase text-[10.5px]">
                  <tr>
                    <th class="px-6 py-4">NAMA ROMO</th>
                    <th class="px-6 py-4">KOTA / DOMISILI</th>
                    <th class="px-6 py-4">ORDO RELIGIUS</th>
                    <th class="px-6 py-4">JABATAN STRUKTUR</th>
                    <th class="px-6 py-4 text-center">STATUS AKUN</th>
                    <th class="px-6 py-4 text-center">STATUS JABATAN</th>
                    <th class="px-6 py-4">NO. WHATSAPP</th>
                    <th class="px-6 py-4 text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 font-medium text-slate-700">
                  ${list.length === 0 ? `
                    <tr>
                      <td colspan="8" class="text-center py-16 text-slate-400 space-y-3">
                        <div class="w-14 h-14 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-center mx-auto text-slate-400">
                          <i data-lucide="cross" class="w-7 h-7"></i>
                        </div>
                        <p class="font-bold text-slate-700 text-sm">Tidak ada Romo Ordo yang sesuai filter</p>
                      </td>
                    </tr>
                  ` : list.map(u => `
                    <tr onclick="viewUserProfileModal('${u.id}')" class="hover:bg-slate-50/80 transition duration-150 cursor-pointer group">
                      <td class="px-6 py-4">
                        <p class="font-bold text-slate-900 text-sm tracking-tight group-hover:text-blue-900 transition">${escapeHtml(u.full_name || 'Romo Ordo')}</p>
                        <p class="text-[11px] text-slate-400 font-medium truncate max-w-xs mt-0.5">${escapeHtml(u.email || '-')}</p>
                      </td>
                      <td class="px-6 py-4 text-slate-700 font-medium text-xs">
                        <span class="truncate block max-w-[170px]">${escapeHtml(u.kota_name || u.address || '-')}</span>
                      </td>
                      <td class="px-6 py-4 text-slate-700 font-medium text-xs">
                        <span class="truncate block max-w-[180px]">${escapeHtml(u.ordo_name || 'Ordo Religius')}</span>
                      </td>
                      <td class="px-6 py-4 font-semibold text-slate-800 text-xs">
                        <span>${escapeHtml(getRomoOrdoPositionLabel(u.romo_position))}</span>
                      </td>
                      <td class="px-6 py-4 text-center">
                        ${renderRomoAccountBadge(u)}
                      </td>
                      <td class="px-6 py-4 text-center">
                        ${renderRomoStatusBadge(u, isKetuaRomoPos(u.romo_position), gandaO)}
                      </td>
                      <td class="px-6 py-4 font-semibold text-slate-700">
                        <span class="inline-flex items-center space-x-1.5 text-xs">
                          <i data-lucide="phone" class="w-3.5 h-3.5 text-slate-400"></i>
                          <span>${escapeHtml(u.phone_number)}</span>
                        </span>
                      </td>
                      <td class="px-6 py-4 text-right">
                        <div class="inline-flex items-center justify-end space-x-2">
                          <button onclick="event.stopPropagation(); openEditUserModal('${u.id}')"
                            class="inline-flex items-center space-x-1 text-xs font-semibold text-slate-600 hover:text-slate-900 transition py-1 px-1.5 rounded hover:bg-slate-100">
                            <i data-lucide="edit-3" class="w-3.5 h-3.5 text-slate-500"></i>
                            <span>Edit</span>
                          </button>
                          <span class="text-slate-300">·</span>
                          <button onclick="event.stopPropagation(); viewUserProfileModal('${u.id}')"
                            class="inline-flex items-center space-x-1 text-xs font-semibold text-blue-700 hover:text-blue-900 transition py-1 px-1.5 rounded hover:bg-blue-50">
                            <i data-lucide="eye" class="w-3.5 h-3.5 text-blue-600"></i>
                            <span>Detail</span>
                          </button>
                          ${isKetuaRomoPos(u.romo_position) ? renderTombolAkhiriJabatan(u) : ''}
                        </div>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        ${renderRiwayatKetuaSection('ROMO_ORDO', state.romoOrdoFilterOrdo)}
      `;
    }

    // ── Tab: Approvals ──
