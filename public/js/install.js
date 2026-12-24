'use strict';
(() => {
  const { $, promptInstall } = window.RR;
  const core = window.RightsRailInstallCore;
  const standalone = core && core.isStandalone(window);
  const platform = core ? core.platform(navigator.userAgent, navigator.maxTouchPoints) : 'desktop';
  $('#installState').textContent = standalone
    ? 'RightsRail is already installed on this device.'
    : platform === 'ios-safari' ? 'On this iPhone/iPad: Share → Add to Home Screen.'
    : platform === 'ios-other' ? 'Open RightsRail in Safari to install on iOS.'
    : 'Install RightsRail on this device for one-tap access.';
  $('#installNowBtn').addEventListener('click', promptInstall);
})();
