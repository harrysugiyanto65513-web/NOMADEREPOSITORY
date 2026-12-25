const $ = (id) => document.getElementById(id);
const tokenKey = 'nomaden_admin_session';
let licenses = [];

function authToken(){ return sessionStorage.getItem(tokenKey) || ''; }
async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(authToken() ? { Authorization: 'Bearer ' + authToken() } : {}),
      ...(options.headers || {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Request gagal (' + response.status + ')');
  return body;
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function date(value) {
  if (!value) return '—';
  return new Date(value).toLocaleString('id-ID', { dateStyle:'medium', timeStyle:'short' });
}
function showDashboard(show) {
  $('loginPanel').classList.toggle('hidden', show);
  $('dashboard').classList.toggle('hidden', !show);
  $('logoutBtn').classList.toggle('hidden', !show);
}
async function loadDashboard() {
  $('dashboardError').textContent = '';
  try {
    const [rows, logs] = await Promise.all([
      api('/admin/licenses'),
      api('/admin/licenses/logs?limit=100'),
    ]);
    licenses = rows;
    const active = rows.filter(x => x.status === 'ACTIVE').length;
    $('totalCount').textContent = rows.length;
    $('activeCount').textContent = active;
    $('boundCount').textContent = rows.filter(x => x.device).length;
    $('inactiveCount').textContent = rows.length - active;
    $('licenseRows').innerHTML = rows.length ? rows.map(row => {
      const status = row.status;
      const device = row.device ? escapeHtml(row.device.deviceLabel || 'Android') : 'Belum terikat';
      const actions = [
        row.device ? '<button class="small-button" data-action="unbind" data-id="'+escapeHtml(row.id)+'">Lepas perangkat</button>' : '',
        status === 'ACTIVE' ? '<button class="small-button danger" data-action="revoke" data-id="'+escapeHtml(row.id)+'">Cabut token</button>' : '',
      ].join('');
      return '<tr><td><code>'+escapeHtml(row.tokenHint)+'</code></td><td>'+escapeHtml(row.label || '—')+'</td><td><span class="pill '+escapeHtml(status)+'">'+escapeHtml(status)+'</span></td><td>'+device+(row.device?'<small class="muted"><br>Terakhir: '+escapeHtml(date(row.device.lastSeenAt))+'</small>':'')+'</td><td>'+escapeHtml(date(row.expiresAt))+'</td><td><div class="actions">'+(actions || '—')+'</div></td></tr>';
    }).join('') : '<tr><td colspan="6" class="empty">Belum ada token.</td></tr>';
    $('logRows').innerHTML = logs.length ? logs.map(log => '<tr><td>'+escapeHtml(date(log.createdAt))+'</td><td>'+escapeHtml(log.event)+'</td><td><span class="pill '+(log.success?'success':'failed')+'">'+(log.success?'BERHASIL':'GAGAL')+'</span></td><td>'+escapeHtml(log.ip || '—')+'</td><td>'+escapeHtml(log.message || '—')+'</td></tr>').join('') : '<tr><td colspan="5" class="empty">Belum ada aktivitas.</td></tr>';
  } catch (error) {
    $('dashboardError').textContent = error.message;
    if (/Token tidak valid|Akun tidak ditemukan/i.test(error.message)) logout();
  }
}
function logout() {
  sessionStorage.removeItem(tokenKey);
  showDashboard(false);
  $('password').value = '';
}
$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('loginError').textContent = '';
  try {
    const result = await api('/auth/login', { method:'POST', body:JSON.stringify({username:$('username').value,password:$('password').value}) });
    if (result.user?.role !== 'admin') throw new Error('Akun ini bukan admin.');
    sessionStorage.setItem(tokenKey, result.accessToken);
    showDashboard(true);
    await loadDashboard();
  } catch (error) { $('loginError').textContent = error.message; }
});
$('createForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const expires = $('expiresAt').value;
  try {
    const result = await api('/admin/licenses', { method:'POST', body:JSON.stringify({
      label:$('licenseLabel').value,
      expiresAt:expires ? new Date(expires).toISOString() : null,
    })});
    $('newToken').textContent = result.token;
    $('tokenDialog').showModal();
    $('licenseLabel').value = '';
    $('expiresAt').value = '';
    await loadDashboard();
  } catch (error) { $('dashboardError').textContent = error.message; }
});
$('licenseRows').addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const confirmText = action === 'revoke'
    ? 'Cabut token ini? Pengguna tidak akan bisa validasi lagi.'
    : 'Lepas perangkat? Token aktif bisa diikat ke perangkat baru.';
  if (!confirm(confirmText)) return;
  try {
    await api(action === 'revoke' ? '/admin/licenses/'+encodeURIComponent(id)+'/revoke' : '/admin/licenses/'+encodeURIComponent(id)+'/device', {
      method: action === 'revoke' ? 'POST' : 'DELETE',
    });
    await loadDashboard();
  } catch (error) { $('dashboardError').textContent = error.message; }
});
$('refreshBtn').addEventListener('click', loadDashboard);
$('logoutBtn').addEventListener('click', logout);
$('copyTokenBtn').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('newToken').textContent);
  $('copyTokenBtn').textContent = 'Tersalin';
});
$('closeTokenBtn').addEventListener('click', () => $('tokenDialog').close());
if (authToken()) { showDashboard(true); loadDashboard(); }
