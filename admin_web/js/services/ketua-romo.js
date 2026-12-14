// ── Aturan "hanya 1 Ketua Romo per paroki / per ordo" (sama dengan backend ketua-romo-guard.ts) ──

// Ketua: nilai lama 'KETUA_ROMO', label 'Kepala/Ketua Romo …', atau Superior ordo.
function isKetuaRomoPos(pos) {
  const p = String(pos || '').toUpperCase();
  return p === 'KETUA_ROMO' || p.includes('KETUA') || p.includes('KEPALA') || p.includes('SUPERIOR');
}

function jabatanRomoEndYear(o) {
  const y = parseInt(o.jabatan_end_year || o.jabatanEndYear, 10);
  if (!isNaN(y)) return y;
  const m = String(o.jabatan_end_date || o.jabatanEndDate || '').match(/(\d{4})/);
  return m ? parseInt(m[1], 10) : null;
}

// Ketua yang berlaku: akun disetujui & aktif, jabatan aktif, belum berakhir.
function isKetuaRomoBerlaku(o) {
  const role = (o.role_code || o.roleCode || '').toUpperCase();
  if (role !== 'ROMO_PAROKI' && role !== 'ROMO_ORDO') return false;
  if (!isKetuaRomoPos(o.romo_position || o.romoPosition)) return false;
  if ((o.account_status || o.accountStatus || '').toUpperCase() !== 'APPROVED') return false;
  if ((o.is_active ?? o.isActive) === false) return false;
  if (o.is_jabatan_active === false || o.isJabatanActive === false) return false;
  const endY = jabatanRomoEndYear(o);
  return !endY || endY >= new Date().getFullYear();
}

function ketuaRomoScopeId(o, roleCode) {
  return roleCode === 'ROMO_PAROKI' ? (o.paroki_id || o.parokiId) : (o.ordo_id || o.ordoId);
}

// Ketua lain yang masih berlaku di paroki/ordo yang sama (null bila tidak ada).
function findKetuaRomoLain(roleCode, scopeId, excludeUserId) {
  const role = String(roleCode || '').toUpperCase();
  if (!scopeId || (role !== 'ROMO_PAROKI' && role !== 'ROMO_ORDO')) return null;
  return (state.users || []).find(o =>
    String(o.id) !== String(excludeUserId) &&
    (o.role_code || o.roleCode || '').toUpperCase() === role &&
    String(ketuaRomoScopeId(o, role)) === String(scopeId) &&
    isKetuaRomoBerlaku(o)
  ) || null;
}

// Id Romo yang menjadi Ketua ganda (data lama sebelum aturan ini dipasang): perlu dirapikan Admin.
function ketuaRomoGandaIds(roleCode) {
  const role = String(roleCode || '').toUpperCase();
  const byScope = {};
  (state.users || []).forEach(o => {
    if ((o.role_code || o.roleCode || '').toUpperCase() !== role || !isKetuaRomoBerlaku(o)) return;
    const key = String(ketuaRomoScopeId(o, role) || '');
    if (!key) return;
    (byScope[key] = byScope[key] || []).push(String(o.id));
  });
  const ids = new Set();
  Object.values(byScope).forEach(list => { if (list.length > 1) list.forEach(id => ids.add(id)); });
  return ids;
}
