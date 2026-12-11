/**
 * VitalSense Care Console - System & Privacy Module
 * Handles hardware/network service statuses and verified configurations.
 */

const SystemModule = (() => {
  let isSubmittingEsp32 = false;
  let isSubmittingFirebase = false;

  function init() {
    // Mode Switch Toggle ("Use live processor")
    const liveToggle = document.getElementById('toggleUseLiveProcessor');
    if (liveToggle) {
      liveToggle.addEventListener('change', async (e) => {
        const targetMode = e.target.checked ? 'live' : 'demo';
        await switchMode(targetMode);
      });
    }

    // ESP32 Alert Unit Config Form
    const esp32Form = document.getElementById('esp32ConfigForm');
    if (esp32Form) {
      esp32Form.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveEsp32Config();
      });
    }

    // Built-in Mock ESP32 fill helper
    const btnFillMockEsp32 = document.getElementById('btnFillMockEsp32');
    if (btnFillMockEsp32) {
      btnFillMockEsp32.addEventListener('click', () => {
        const input = document.getElementById('inputEsp32Url');
        if (input) input.value = `${window.location.origin}/api/mock/esp32`;
      });
    }

    const btnClearEsp32 = document.getElementById('btnClearEsp32');
    if (btnClearEsp32) {
      btnClearEsp32.addEventListener('click', async () => {
        const input = document.getElementById('inputEsp32Url');
        if (input) input.value = '';
        await saveEsp32Config('');
      });
    }

    // Firebase Cloud Sync Config Form
    const firebaseForm = document.getElementById('firebaseConfigForm');
    if (firebaseForm) {
      firebaseForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        await saveFirebaseConfig();
      });
    }

    // Built-in Mock Firebase fill helper
    const btnFillMockFirebase = document.getElementById('btnFillMockFirebase');
    if (btnFillMockFirebase) {
      btnFillMockFirebase.addEventListener('click', () => {
        const input = document.getElementById('inputFirebaseUrl');
        if (input) input.value = `${window.location.origin}/api/mock/firebase`;
      });
    }

    const btnClearFirebase = document.getElementById('btnClearFirebase');
    if (btnClearFirebase) {
      btnClearFirebase.addEventListener('click', async () => {
        const input = document.getElementById('inputFirebaseUrl');
        if (input) input.value = '';
        await saveFirebaseConfig('');
      });
    }

    // System Reset Buffers button
    const btnSystemResetBuffers = document.getElementById('btnSystemResetBuffers');
    if (btnSystemResetBuffers) {
      btnSystemResetBuffers.addEventListener('click', async () => {
        try {
          const res = await fetch('/api/operator/reset-buffers', { method: 'POST' });
          if (res.ok) {
            alert('Signal buffers reset successfully.');
            refreshStatus();
            if (window.MonitorModule) MonitorModule.refresh();
          }
        } catch (err) {
          alert('Failed to reset buffers: ' + err.message);
        }
      });
    }

    refreshStatus();
  }

  async function switchMode(mode) {
    try {
      const res = await fetch('/api/mode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode })
      });
      const data = await res.json();
      if (data.success) {
        refreshStatus();
        if (window.App) App.onModeChanged(data.mode);
        if (window.MonitorModule) MonitorModule.refresh();
        if (window.EventsModule) EventsModule.refresh();
      } else {
        alert('Failed to switch mode: ' + data.error);
      }
    } catch (err) {
      alert('Mode switch failed: ' + err.message);
    }
  }

  async function saveEsp32Config(explicitUrl) {
    if (isSubmittingEsp32) return;
    const input = document.getElementById('inputEsp32Url');
    const feedback = document.getElementById('esp32Feedback');
    const btnSubmit = document.getElementById('btnSaveEsp32');
    const url = explicitUrl !== undefined ? explicitUrl : (input ? input.value : '');

    isSubmittingEsp32 = true;
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.textContent = 'Testing HTTP...';
    }

    if (feedback) {
      feedback.className = 'config-feedback active';
      feedback.style.background = 'rgba(14, 165, 233, 0.1)';
      feedback.style.color = '#38bdf8';
      feedback.textContent = 'Attempting live HTTP test connection to ESP32...';
    }

    try {
      const res = await fetch('/api/config/alert-unit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json();

      if (feedback) {
        if (data.success && data.status === 'ONLINE') {
          feedback.className = 'config-feedback active success';
          feedback.textContent = 'HTTP Test Successful! Alert unit verified and marked ONLINE.';
        } else if (data.status === 'NOT CONFIGURED') {
          feedback.className = 'config-feedback active';
          feedback.textContent = 'Alert unit unconfigured/disconnected.';
        } else {
          feedback.className = 'config-feedback active error';
          feedback.textContent = `Verification Failed: ${data.error || 'Connection refused'}. Status: ${data.status}`;
        }
      }

      refreshStatus();
      if (window.EventsModule) EventsModule.refresh();
    } catch (err) {
      if (feedback) {
        feedback.className = 'config-feedback active error';
        feedback.textContent = `Network error contacting server: ${err.message}`;
      }
    } finally {
      isSubmittingEsp32 = false;
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = 'Test & Save';
      }
    }
  }

  async function saveFirebaseConfig(explicitUrl) {
    if (isSubmittingFirebase) return;
    const input = document.getElementById('inputFirebaseUrl');
    const feedback = document.getElementById('firebaseFeedback');
    const btnSubmit = document.getElementById('btnSaveFirebase');
    const url = explicitUrl !== undefined ? explicitUrl : (input ? input.value : '');

    isSubmittingFirebase = true;
    if (btnSubmit) {
      btnSubmit.disabled = true;
      btnSubmit.textContent = 'Testing REST Ping...';
    }

    if (feedback) {
      feedback.className = 'config-feedback active';
      feedback.style.background = 'rgba(14, 165, 233, 0.1)';
      feedback.style.color = '#38bdf8';
      feedback.textContent = 'Attempting live HTTP write/read test to Firebase database...';
    }

    try {
      const res = await fetch('/api/config/cloud-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      const data = await res.json();

      if (feedback) {
        if (data.success && data.status === 'CONFIGURED') {
          feedback.className = 'config-feedback active success';
          feedback.textContent = 'Firebase Realtime Database successfully verified and marked CONFIGURED.';
        } else if (data.status === 'NOT CONFIGURED') {
          feedback.className = 'config-feedback active';
          feedback.textContent = 'Cloud sync disconnected.';
        } else {
          feedback.className = 'config-feedback active error';
          feedback.textContent = `Verification Failed: ${data.error || 'Connection refused'}. Status: ${data.status}`;
        }
      }

      refreshStatus();
      if (window.EventsModule) EventsModule.refresh();
    } catch (err) {
      if (feedback) {
        feedback.className = 'config-feedback active error';
        feedback.textContent = `Network error contacting server: ${err.message}`;
      }
    } finally {
      isSubmittingFirebase = false;
      if (btnSubmit) {
        btnSubmit.disabled = false;
        btnSubmit.textContent = 'Test & Save';
      }
    }
  }

  async function refreshStatus() {
    try {
      const res = await fetch('/api/system/status');
      const data = await res.json();

      // Sync "Use live processor" toggle
      const liveToggle = document.getElementById('toggleUseLiveProcessor');
      if (liveToggle) {
        liveToggle.checked = data.mode === 'live';
      }

      // 1. Processor Status Card
      const procBadge = document.getElementById('statusBadgeProcessor');
      const procDesc = document.getElementById('statusDescProcessor');
      if (procBadge && procDesc) {
        if (data.mode === 'demo') {
          procBadge.className = 'status-badge status-simulation';
          procBadge.textContent = 'DEMO SIMULATION';
          procDesc.textContent = 'Server-side biometric simulation generator active.';
        } else if (data.processor.waiting) {
          procBadge.className = 'status-badge status-waiting';
          procBadge.textContent = 'WAITING FOR SIGNAL';
          procDesc.textContent = 'Live mode active. Listening for incoming POST /api/vitals/reading.';
        } else if (data.processor.status.includes('OFFLINE')) {
          procBadge.className = 'status-badge status-error';
          procBadge.textContent = 'OFFLINE (STALE)';
          procDesc.textContent = 'No telemetry received from video processor in over 15 seconds.';
        } else {
          procBadge.className = 'status-badge status-online';
          procBadge.textContent = 'ONLINE (LIVE)';
          procDesc.textContent = 'Receiving real telemetry from camera processor.';
        }
      }

      // 2. Camera Signal Status Card
      const camBadge = document.getElementById('statusBadgeCamera');
      const camDesc = document.getElementById('statusDescCamera');
      if (camBadge && camDesc) {
        if (data.mode === 'demo') {
          camBadge.className = 'status-badge status-simulation';
          camBadge.textContent = 'SIMULATED FEED';
          camDesc.textContent = 'Simulated camera sensor connection.';
        } else if (data.camera.status === 'CONNECTED') {
          camBadge.className = 'status-badge status-online';
          camBadge.textContent = 'CONNECTED';
          camDesc.textContent = 'Live camera sensor reporting healthy optical stream to processor.';
        } else if (data.camera.status.includes('WAITING')) {
          camBadge.className = 'status-badge status-waiting';
          camBadge.textContent = 'WAITING';
          camDesc.textContent = 'Waiting for processor camera stream status.';
        } else {
          camBadge.className = 'status-badge status-error';
          camBadge.textContent = 'DISCONNECTED';
          camDesc.textContent = 'Processor reports camera hardware is disconnected or occluded.';
        }
      }

      // 3. Alert Unit (ESP32) Status Card
      const alertBadge = document.getElementById('statusBadgeAlertUnit');
      const alertDesc = document.getElementById('statusDescAlertUnit');
      if (alertBadge && alertDesc) {
        const espStatus = data.alertUnit.status;
        if (espStatus === 'ONLINE') {
          alertBadge.className = 'status-badge status-online';
          alertBadge.textContent = 'ONLINE';
          alertDesc.textContent = `Verified active at ${data.alertUnit.url}. Strobe beacon ready.`;
        } else if (espStatus === 'ERROR') {
          alertBadge.className = 'status-badge status-error';
          alertBadge.textContent = 'ERROR';
          alertDesc.textContent = `HTTP verification failed: ${data.alertUnit.lastError || 'Unreachable'}.`;
        } else {
          alertBadge.className = 'status-badge status-not-configured';
          alertBadge.textContent = 'NOT CONFIGURED';
          alertDesc.textContent = 'No physical ESP32 beacon configured. Alarm dispatch disabled.';
        }
      }

      // 4. Cloud Sync (Firebase) Status Card
      const cloudBadge = document.getElementById('statusBadgeCloudSync');
      const cloudDesc = document.getElementById('statusDescCloudSync');
      if (cloudBadge && cloudDesc) {
        const fbStatus = data.cloudSync.status;
        if (fbStatus === 'CONFIGURED') {
          cloudBadge.className = 'status-badge status-online';
          cloudBadge.textContent = 'CONFIGURED';
          cloudDesc.textContent = `Verified connected to ${data.cloudSync.databaseUrl}.`;
        } else if (fbStatus === 'ERROR') {
          cloudBadge.className = 'status-badge status-error';
          cloudBadge.textContent = 'ERROR';
          cloudDesc.textContent = `Connection test failed: ${data.cloudSync.lastError || 'Unreachable'}.`;
        } else {
          cloudBadge.className = 'status-badge status-not-configured';
          cloudBadge.textContent = 'NOT CONFIGURED';
          cloudDesc.textContent = 'No Firebase Realtime Database configured. Cloud sync inactive.';
        }
      }
    } catch (err) {
      console.error('Failed to refresh system status:', err);
    }
  }

  return {
    init,
    refresh: refreshStatus,
    switchMode
  };
})();
