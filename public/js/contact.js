'use strict';
(() => {
  const { $, toast } = window.RR;
  $('#contactForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = `RightsRail — ${$('#ctopic').value}\nFrom: ${$('#cname').value}\n\n${$('#cmsg').value}`;
    try { await navigator.clipboard.writeText(text); toast('Message copied — send it via GitHub or email'); }
    catch { toast('Copy failed — select and copy the message manually'); }
  });
})();
