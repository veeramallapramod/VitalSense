/**
 * VitalSense Care Console - Main Application Controller
 * Handles view routing, global 5-second auto-refresh cycle, and mode banner synchronization.
 */

const App = (() => {
  let currentMode = 'demo';
  const REFRESH_INTERVAL_MS = 5000;
  let refreshTimerId = null;
  let progressIntervalId = null;
  let refreshStartTime = Date.now();

  function init() {
    // 1. Setup view tab switching
    setupNavigation();

    // 2. Setup mode banner quick switch button
    const btnBannerSwitch = document.getElementById('btnBannerSwitchMode');
    if (btnBannerSwitch) {
      btnBannerSwitch.addEventListener('click', async () => {
        const nextMode = currentMode === 'demo' ? 'live' : 'demo';
        await SystemModule.switchMode(nextMode);
      });
    }

    // 3. Initialize feature modules
    MonitorModule.init();
    EventsModule.init();
    SystemModule.init();

    // 4. Initial mode sync & status fetch
    syncModeBanner();

    // 5. Start auto-refresh cycle (every 5 seconds)
    startAutoRefresh();
  }

  function setupNavigation() {
    const navButtons = document.querySelectorAll('.nav-tab-btn');
    const viewPanels = document.querySelectorAll('.view-panel');

    function switchView(targetHash) {
      const hash = targetHash || window.location.hash || '#monitor';
      const cleanHash = hash.startsWith('#') ? hash : `#${hash}`;

      navButtons.forEach(btn => {
        if (btn.getAttribute('data-target') === cleanHash) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      });

      viewPanels.forEach(panel => {
        if (`#${panel.id}` === cleanHash || (cleanHash === '#monitor' && panel.id === 'viewMonitor') || (cleanHash === '#history' && panel.id === 'viewHistory') || (cleanHash === '#system' && panel.id === 'viewSystem')) {
          panel.classList.add('active');
        } else {
          panel.classList.remove('active');
        }
      });

      // Trigger view-specific refresh
      if (cleanHash === '#history') {
        EventsModule.refresh();
      } else if (cleanHash === '#system') {
        SystemModule.refresh();
      } else {
        MonitorModule.refresh();
      }
    }

    navButtons.forEach(btn => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-target');
        window.location.hash = target;
        switchView(target);
      });
    });

    window.addEventListener('hashchange', () => {
      switchView(window.location.hash);
    });

    // Initial view based on hash
    switchView(window.location.hash);
  }

  function startAutoRefresh() {
    if (refreshTimerId) clearInterval(refreshTimerId);
    if (progressIntervalId) clearInterval(progressIntervalId);

    refreshStartTime = Date.now();

    // Visual progress bar fill
    const progressBar = document.getElementById('refreshProgressFill');
    progressIntervalId = setInterval(() => {
      if (!progressBar) return;
      const elapsed = Date.now() - refreshStartTime;
      const pct = Math.min(100, (elapsed / REFRESH_INTERVAL_MS) * 100);
      progressBar.style.width = `${pct}%`;
    }, 100);

    // 5-second interval execution
    refreshTimerId = setInterval(async () => {
      refreshStartTime = Date.now();
      await performGlobalRefresh();
    }, REFRESH_INTERVAL_MS);
  }

  async function performGlobalRefresh() {
    await syncModeBanner();
    await MonitorModule.refresh();

    // Check which panel is currently visible to avoid unnecessary work
    const activePanel = document.querySelector('.view-panel.active');
    if (activePanel && activePanel.id === 'viewHistory') {
      EventsModule.refresh();
    } else if (activePanel && activePanel.id === 'viewSystem') {
      SystemModule.refresh();
    }
  }

  async function syncModeBanner() {
    try {
      const res = await fetch('/api/vitals/reading');
      const data = await res.json();
      currentMode = data.mode || 'demo';

      const banner = document.getElementById('globalModeBanner');
      const tag = document.getElementById('bannerModeTag');
      const text = document.getElementById('bannerModeText');
      const btn = document.getElementById('btnBannerSwitchMode');

      if (!banner) return;

      if (currentMode === 'live') {
        banner.className = 'mode-banner live-mode';
        if (tag) tag.textContent = 'LIVE MODE ACTIVE';
        if (text) {
          text.innerHTML = `<strong>Live Processor Telemetry:</strong> Dashboard displays real numeric data received on <code>POST /api/vitals/reading</code>.`;
        }
        if (btn) {
          btn.textContent = 'Switch to Demo Mode';
          btn.className = 'btn btn-secondary btn-sm';
        }
      } else {
        banner.className = 'mode-banner demo-mode';
        if (tag) tag.textContent = 'DEMO MODE ACTIVE';
        if (text) {
          text.innerHTML = `<strong>Synthetic Biometrics:</strong> Plausible simulation values for acceptance demonstration. Not connected to live patient.`;
        }
        if (btn) {
          btn.textContent = 'Switch to Live Mode';
          btn.className = 'btn btn-primary btn-sm';
        }
      }
    } catch (err) {
      console.error('Mode banner sync error:', err);
    }
  }

  function onModeChanged(newMode) {
    currentMode = newMode;
    syncModeBanner();
  }

  return {
    init,
    onModeChanged,
    syncModeBanner
  };
})();

// Initialize on DOM Ready
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
