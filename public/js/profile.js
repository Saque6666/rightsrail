'use strict';
(() => {
  const { $, toast, store } = window.RR;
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
