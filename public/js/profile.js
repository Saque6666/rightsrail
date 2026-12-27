'use strict';
(() => {
  const { $, toast, showError, store, api } = window.RR;
  // --- account (server-side, real) ---
  const stateEl = $('#accountState'), outEl = $('#accountSignedOut'), inEl = $('#accountSignedIn');
  async function refreshAccount() {
    try {
      const me = await api('/api/auth/me');
      if (me.authenticated) {
        stateEl.textContent = `Signed in — private catalogue for ${me.user.name}.`;
        $('#accountEmail').textContent = `${me.user.name} (${me.user.email})`;
        outEl.hidden = true; inEl.hidden = false;
      } else {
        stateEl.textContent = 'Not signed in — you are using the shared demo workspace.';
        outEl.hidden = false; inEl.hidden = true;
      }
    } catch (e) { stateEl.textContent = 'Could not check sign-in state.'; }
  }
  refreshAccount();
  $('#accountForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { name: $('#acctName').value.trim(), email: $('#acctEmail').value.trim(),
      password: $('#acctPassword').value };
    try {
      await api('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
      toast('Account created — welcome to your private catalogue');
      $('#acctPassword').value = '';
      await refreshAccount(); location.reload();
    } catch (err) { showError(err); }
  });
  $('#loginBtn').addEventListener('click', async () => {
    const body = { email: $('#acctEmail').value.trim(), password: $('#acctPassword').value };
    if (!body.email || !body.password) { toast('Enter your email and password to sign in'); return; }
    try {
      await api('/api/auth/login', { method: 'POST', body: JSON.stringify(body) });
      toast('Signed in');
      await refreshAccount(); location.reload();
    } catch (err) { showError(err); }
  });
  $('#logoutBtn').addEventListener('click', async () => {
    try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); toast('Signed out'); location.reload(); }
    catch (err) { showError(err); }
  });
  $('#deleteAccountBtn').addEventListener('click', async () => {
    if (!confirm('Delete your account and its whole catalogue? This cannot be undone. Export a CSV first if you want to keep it.')) return;
    try {
      const r = await fetch('/api/auth/me', { method: 'DELETE' });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Delete failed');
      toast('Account deleted'); location.href = '/';
    } catch (err) { showError(err); }
  });
  // --- local creator profile (this device only) ---
  const p = store.get('profile', {});
  for (const id of ['name', 'role', 'email', 'society', 'bio']) if (p[id]) $('#' + id).value = p[id];
  $('#profileForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const profile = Object.fromEntries(['name', 'role', 'email', 'society', 'bio'].map((id) => [id, $('#' + id).value.trim()]));
    store.set('profile', profile);
    toast('Profile saved on this device');
    setTimeout(() => location.reload(), 500);
  });
})();
