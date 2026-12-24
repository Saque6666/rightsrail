'use strict';
(() => {
  const { $, api, toast, showError, store, promptInstall } = window.RR;
  const settings = store.get('settings', { theme: 'auto' });
  $('#theme').value = settings.theme || 'auto';
  const core = window.RightsRailInstallCore;
  const standalone = core && core.isStandalone(window);
  $('#installState').textContent = standalone
    ? 'RightsRail is installed and running as an app on this device.'
    : 'RightsRail is not installed yet on this device. Install for one-tap, offline-ready access.';
  $('#installNowBtn').addEventListener('click', promptInstall);
  $('#saveSettings').addEventListener('click', () => {
    const theme = $('#theme').value;
    store.set('settings', { theme });
    if (theme === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
    toast('Settings saved');
  });
  $('#seedBtn').addEventListener('click', async () => {
    try { await api('/api/demo/seed', { method: 'POST', body: '{}' }); toast('Sample data loaded'); }
    catch (e) { showError(e); }
  });
})();
