/**
 * VitalSense Care Console - Live Monitor Module
 * Renders real-time vitals, signal quality, safety state, and operator controls.
 */

const MonitorModule = (() => {
  let lastUpdateTime = null;
  let canvasAnimationId = null;
  let wavePhase = 0;

  function init() {
    // Operator Controls
    const btnResetBuffers = document.getElementById('btnResetBuffers');
    if (btnResetBuffers) {
      btnResetBuffers.addEventListener('click', async () => {
        btnResetBuffers.disabled = true;
        try {
          const res = await fetch('/api/operator/reset-buffers', { method: 'POST' });
          if (res.ok) {
            await fetchAndRender();
            if (window.EventsModule) EventsModule.refresh();
          }
        } catch (err) {
          console.error('Reset buffers error:', err);
        } finally {
          btnResetBuffers.disabled = false;
        }
      });
    }

    const btnTestFallAlert = document.getElementById('btnTestFallAlert');
    if (btnTestFallAlert) {
      btnTestFallAlert.addEventListener('click', async () => {
        btnTestFallAlert.disabled = true;
        try {
          const res = await fetch('/api/operator/test-fall-alert', { method: 'POST' });
          if (res.ok) {
            await fetchAndRender();
            if (window.EventsModule) EventsModule.refresh();
          }
        } catch (err) {
          console.error('Test fall alert error:', err);
        } finally {
          btnTestFallAlert.disabled = false;
        }
      });
    }

    const btnClearFallAlert = document.getElementById('btnClearFallAlert');
    if (btnClearFallAlert) {
      btnClearFallAlert.addEventListener('click', async () => {
        btnClearFallAlert.disabled = true;
        try {
          const res = await fetch('/api/operator/clear-fall-alert', { method: 'POST' });
          if (res.ok) {
            await fetchAndRender();
            if (window.EventsModule) EventsModule.refresh();
          }
        } catch (err) {
          console.error('Clear fall alert error:', err);
        } finally {
          btnClearFallAlert.disabled = false;
        }
      });
    }

    const btnReadNow = document.getElementById('btnReadNow');
    if (btnReadNow) {
      btnReadNow.addEventListener('click', async () => {
        btnReadNow.disabled = true;
        btnReadNow.classList.add('loading');
        try {
          await fetchAndRender();
        } finally {
          btnReadNow.disabled = false;
          btnReadNow.classList.remove('loading');
        }
      });
    }

    // Camera Tracking Toggle (Hero Card & Operator Controls)
    const btnToggleCamera = document.getElementById('btnToggleCamera');
    const btnOperatorToggleCamera = document.getElementById('btnOperatorToggleCamera');
    const btnSystemToggleCamera = document.getElementById('btnSystemToggleCamera');

    async function handleCameraToggle(btn) {
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/camera/toggle', { method: 'POST' });
        await checkCameraStatus();
        await fetchAndRender();
        if (window.App && typeof window.App.refresh === 'function') {
          window.App.refresh();
        }
        if (window.EventsModule && typeof window.EventsModule.refresh === 'function') {
          window.EventsModule.refresh();
        }
      } catch (err) {
        console.error('Camera toggle error:', err);
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    if (btnToggleCamera) {
      btnToggleCamera.addEventListener('click', () => handleCameraToggle(btnToggleCamera));
    }
    if (btnOperatorToggleCamera) {
      btnOperatorToggleCamera.addEventListener('click', () => handleCameraToggle(btnOperatorToggleCamera));
    }
    if (btnSystemToggleCamera) {
      btnSystemToggleCamera.addEventListener('click', () => handleCameraToggle(btnSystemToggleCamera));
    }

    // Camera Live Preview Toggle
    const btnTogglePreview = document.getElementById('btnTogglePreview');
    const cameraPreviewWrapper = document.getElementById('cameraPreviewWrapper');
    const cameraStreamImg = document.getElementById('cameraStreamImg');
    const btnTogglePreviewText = document.getElementById('btnTogglePreviewText');

    if (btnTogglePreview) {
      btnTogglePreview.addEventListener('click', () => {
        const isHidden = !cameraPreviewWrapper || cameraPreviewWrapper.style.display === 'none';
        if (isHidden) {
          if (cameraPreviewWrapper) cameraPreviewWrapper.style.display = 'block';
          if (cameraStreamImg) cameraStreamImg.src = `http://${window.location.hostname || 'localhost'}:5001/video_feed`;
          if (btnTogglePreviewText) btnTogglePreviewText.textContent = 'Hide Live Feed';
          btnTogglePreview.classList.add('active');
        } else {
          if (cameraPreviewWrapper) cameraPreviewWrapper.style.display = 'none';
          if (cameraStreamImg) cameraStreamImg.src = '';
          if (btnTogglePreviewText) btnTogglePreviewText.textContent = 'Show Live Feed';
          btnTogglePreview.classList.remove('active');
        }
      });
    }

    // Relative time counter updater (every 1 sec)
    setInterval(updateSecondsAgo, 1000);

    // Start synthetic waveform canvas loop
    initWaveformCanvas();

    // Initial camera status check & fetch
    checkCameraStatus();
    fetchAndRender();
  }

  async function checkCameraStatus() {
    try {
      const res = await fetch('/api/camera/status');
      const data = await res.json();

      const cameraControlCard = document.getElementById('cameraControlCard');
      const cameraStatusPill = document.getElementById('cameraStatusPill');
      const cameraStatusText = document.getElementById('cameraStatusText');
      const cameraControlDesc = document.getElementById('cameraControlDesc');
      const btnToggleCamera = document.getElementById('btnToggleCamera');
      const btnToggleCameraText = document.getElementById('btnToggleCameraText');
      const btnOperatorToggleCamera = document.getElementById('btnOperatorToggleCamera');
      const btnOperatorToggleCameraText = document.getElementById('btnOperatorToggleCameraText');
      const btnTogglePreview = document.getElementById('btnTogglePreview');
      const statusBadgeCamera = document.getElementById('statusBadgeCamera');
      const statusDescCamera = document.getElementById('statusDescCamera');
      const btnSystemToggleCameraText = document.getElementById('btnSystemToggleCameraText');

      if (data.running) {
        if (cameraControlCard) cameraControlCard.classList.add('active');
        if (cameraStatusPill) {
          cameraStatusPill.className = 'camera-status-pill online';
        }
        if (cameraStatusText) cameraStatusText.textContent = 'CAMERA MODULE: ACTIVE (LIVE TRACKING)';
        if (cameraControlDesc) cameraControlDesc.textContent = 'Webcam 0 active. Contactless rPPG biometrics and MediaPipe fall pose are streaming live.';
        if (btnToggleCameraText) btnToggleCameraText.textContent = 'Turn Camera OFF';
        if (btnToggleCamera) {
          btnToggleCamera.classList.remove('btn-primary');
          btnToggleCamera.classList.add('btn-danger');
        }
        if (btnOperatorToggleCameraText) btnOperatorToggleCameraText.textContent = 'Stop Camera Tracking';
        if (btnOperatorToggleCamera) {
          btnOperatorToggleCamera.classList.add('btn-danger');
          btnOperatorToggleCamera.classList.remove('btn-secondary');
        }
        if (btnTogglePreview) btnTogglePreview.style.display = 'inline-flex';

        if (statusBadgeCamera) {
          statusBadgeCamera.className = 'status-badge status-online';
          statusBadgeCamera.textContent = 'LIVE (ACTIVE)';
        }
        if (statusDescCamera) statusDescCamera.textContent = 'Webcam 0 active and streaming contactless telemetry.';
        if (btnSystemToggleCameraText) btnSystemToggleCameraText.textContent = 'Turn Camera OFF';
      } else {
        if (cameraControlCard) cameraControlCard.classList.remove('active');
        if (cameraStatusPill) {
          cameraStatusPill.className = 'camera-status-pill offline';
        }
        if (cameraStatusText) cameraStatusText.textContent = 'CAMERA MODULE: OFF (STANDBY)';
        if (cameraControlDesc) cameraControlDesc.textContent = 'Webcam is offline. Turn ON to acquire camera hardware, extract contactless vitals, and detect falls in real time.';
        if (btnToggleCameraText) btnToggleCameraText.textContent = 'Turn Camera ON';
        if (btnToggleCamera) {
          btnToggleCamera.classList.add('btn-primary');
          btnToggleCamera.classList.remove('btn-danger');
        }
        if (btnOperatorToggleCameraText) btnOperatorToggleCameraText.textContent = 'Start Camera Tracking';
        if (btnOperatorToggleCamera) {
          btnOperatorToggleCamera.classList.remove('btn-danger');
          btnOperatorToggleCamera.classList.add('btn-secondary');
        }
        if (btnTogglePreview) {
          btnTogglePreview.style.display = 'none';
        }

        const cameraPreviewWrapper = document.getElementById('cameraPreviewWrapper');
        const cameraStreamImg = document.getElementById('cameraStreamImg');
        const btnTogglePreviewText = document.getElementById('btnTogglePreviewText');
        if (cameraPreviewWrapper && cameraPreviewWrapper.style.display !== 'none') {
          cameraPreviewWrapper.style.display = 'none';
          if (cameraStreamImg) cameraStreamImg.src = '';
          if (btnTogglePreviewText) btnTogglePreviewText.textContent = 'Show Live Feed';
        }

        if (statusBadgeCamera) {
          statusBadgeCamera.className = 'status-badge status-not-configured';
          statusBadgeCamera.textContent = 'STANDBY (OFF)';
        }
        if (statusDescCamera) statusDescCamera.textContent = 'Camera hardware is offline.';
        if (btnSystemToggleCameraText) btnSystemToggleCameraText.textContent = 'Turn Camera ON';
      }
    } catch (err) {
      console.warn('Check camera status failed:', err);
    }
  }

  async function fetchAndRender() {
    try {
      checkCameraStatus();
      const res = await fetch('/api/vitals/reading');
      const data = await res.json();
      render(data);
    } catch (err) {
      console.error('Failed to fetch vitals reading:', err);
    }
  }

  function render(data) {
    const isLive = data.mode === 'live';
    const isWaiting = Boolean(data.waiting);
    const reading = data.reading;

    // 1. Waiting for Live Signal state
    const waitingBanner = document.getElementById('waitingSignalBanner');
    const subjectCard = document.getElementById('subjectCard');

    if (waitingBanner) {
      if (isLive && isWaiting) {
        waitingBanner.classList.add('active');
      } else {
        waitingBanner.classList.remove('active');
      }
    }

    // 2. Telemetry Source Tag on Subject Card
    const sourceTag = document.getElementById('telemetrySourceBadge');
    if (sourceTag) {
      if (isLive) {
        sourceTag.className = 'brand-badge';
        sourceTag.style.background = 'rgba(16, 185, 129, 0.15)';
        sourceTag.style.color = '#34d399';
        sourceTag.style.borderColor = 'rgba(16, 185, 129, 0.4)';
        sourceTag.textContent = 'LIVE TELEMETRY';
      } else {
        sourceTag.className = 'brand-badge';
        sourceTag.style.background = 'rgba(245, 158, 11, 0.15)';
        sourceTag.style.color = '#fbbf24';
        sourceTag.style.borderColor = 'rgba(245, 158, 11, 0.4)';
        sourceTag.textContent = 'DEMO SIMULATION';
      }
    }

    // 3. Heart Rate & Breathing Rate
    const hrElement = document.getElementById('valHeartRate');
    const rrElement = document.getElementById('valBreathingRate');
    const heartIcon = document.getElementById('heartPulseIcon');

    let currentHR = null;
    let currentRR = null;
    let confidence = 'high';

    if (reading && !isWaiting) {
      currentHR = reading.heartRate;
      currentRR = reading.breathingRate;
      confidence = (reading.confidence || 'high').toLowerCase();

      if (hrElement) hrElement.textContent = currentHR !== null && currentHR !== undefined ? currentHR : '--';
      if (rrElement) rrElement.textContent = currentRR !== null && currentRR !== undefined ? currentRR : '--';

      if (heartIcon && currentHR) {
        // Adjust heart animation rate to match real BPM
        const periodSec = Math.max(0.4, Math.min(2.0, 60 / currentHR));
        heartIcon.style.animationDuration = `${periodSec.toFixed(2)}s`;
      }
    } else {
      if (hrElement) hrElement.textContent = '--';
      if (rrElement) rrElement.textContent = '--';
    }

    // 4. Confidence Badge & Degradation Handling (Requirement 3E)
    const confBadge = document.getElementById('confidenceBadge');
    const confWarningBox = document.getElementById('confidenceWarningBox');
    const confWarningText = document.getElementById('confidenceWarningText');

    if (subjectCard) {
      if (confidence === 'low' || confidence === 'unavailable' || isWaiting) {
        subjectCard.classList.add('vitals-degraded');
      } else {
        subjectCard.classList.remove('vitals-degraded');
      }
    }

    if (confBadge) {
      if (isWaiting) {
        confBadge.className = 'confidence-indicator confidence-unavailable';
        confBadge.textContent = 'SIGNAL WAITING';
      } else if (confidence === 'high') {
        confBadge.className = 'confidence-indicator confidence-high';
        confBadge.textContent = 'HIGH CONFIDENCE';
      } else if (confidence === 'low') {
        confBadge.className = 'confidence-indicator confidence-low';
        confBadge.textContent = 'LOW CONFIDENCE';
      } else {
        confBadge.className = 'confidence-indicator confidence-unavailable';
        confBadge.textContent = 'UNAVAILABLE';
      }
    }

    if (confWarningBox && confWarningText) {
      if (!isWaiting && confidence === 'low') {
        confWarningBox.className = 'confidence-warning-box active warning-amber';
        confWarningText.textContent = 'Signal confidence is low. Optical skin illumination or movement may compromise accuracy. Showing data with caution.';
      } else if (!isWaiting && confidence === 'unavailable') {
        confWarningBox.className = 'confidence-warning-box active warning-slate';
        confWarningText.textContent = 'Biometric signal unavailable. Facial/chest landmark tracking lost or subject out of frame. Values are suppressed.';
      } else {
        confWarningBox.className = 'confidence-warning-box';
      }
    }

    // 5. Last Updated Timestamp
    lastUpdateTime = data.timestamp ? new Date(data.timestamp) : new Date();
    const timeDisplay = document.getElementById('lastUpdatedTime');
    if (timeDisplay) {
      timeDisplay.textContent = lastUpdateTime.toLocaleTimeString();
    }
    updateSecondsAgo();

    // 6. Signal Quality Card (Buffer Fill %)
    const bufferFill = data.bufferFill !== undefined ? data.bufferFill : (reading?.bufferFill || 0);
    const bufferNumber = document.getElementById('valBufferFill');
    const bufferGauge = document.getElementById('bufferGaugeFill');
    const bufferDesc = document.getElementById('bufferStatusDesc');

    if (bufferNumber) bufferNumber.textContent = `${Math.round(bufferFill)}%`;
    if (bufferGauge) bufferGauge.style.width = `${Math.min(100, Math.max(0, bufferFill))}%`;

    if (bufferDesc) {
      if (bufferFill >= 80) {
        bufferDesc.innerHTML = `<span style="color: #34d399;">●</span> Optimal processing window — steady FFT resolution`;
      } else if (bufferFill >= 30) {
        bufferDesc.innerHTML = `<span style="color: #fbbf24;">●</span> Calibrating temporal window (${Math.round(bufferFill)}%)`;
      } else {
        bufferDesc.innerHTML = `<span style="color: #94a3b8;">●</span> Buffers cleared — repopulating frames...`;
      }
    }

    // 7. Safety State Card (Fall Alert)
    const isAlert = Boolean(reading?.fallAlert);
    const safetyCard = document.getElementById('safetyCard');
    const safetyTitle = document.getElementById('safetyStateTitle');
    const safetyDesc = document.getElementById('safetyStateDesc');
    const safetyIcon = document.getElementById('safetyIconWrapper');
    const btnClearAlert = document.getElementById('btnClearFallAlert');

    if (safetyCard) {
      if (isAlert) {
        safetyCard.classList.add('alert-active');
        if (safetyTitle) safetyTitle.textContent = 'CRITICAL: FALL DETECTED!';
        if (safetyDesc) safetyDesc.textContent = 'Immediate check required! Subject posture indicates sudden descent or impact.';
        if (btnClearAlert) btnClearAlert.style.display = 'inline-flex';
        if (safetyIcon) {
          safetyIcon.innerHTML = `
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
            </svg>
          `;
        }
      } else {
        safetyCard.classList.remove('alert-active');
        if (safetyTitle) safetyTitle.textContent = 'NORMAL — NO FALL DETECTED';
        if (safetyDesc) safetyDesc.textContent = 'Subject orientation and optical motion flow within secure baseline.';
        if (btnClearAlert) btnClearAlert.style.display = 'none';
        if (safetyIcon) {
          safetyIcon.innerHTML = `
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="M9 12l2 2 4-4"/>
            </svg>
          `;
        }
      }
    }
  }

  function updateSecondsAgo() {
    const el = document.getElementById('secondsAgoText');
    if (!el || !lastUpdateTime) return;
    const diffSec = Math.floor((Date.now() - lastUpdateTime.getTime()) / 1000);
    if (diffSec < 2) {
      el.textContent = 'just now';
    } else {
      el.textContent = `${diffSec}s ago`;
    }
  }

  // Lightweight mathematical waveform drawing (QRS + sine wave, strictly non-video)
  function initWaveformCanvas() {
    const canvas = document.getElementById('waveformCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    function resize() {
      canvas.width = canvas.parentElement.clientWidth || 400;
      canvas.height = 48;
    }
    resize();
    window.addEventListener('resize', resize);

    function draw() {
      const width = canvas.width;
      const height = canvas.height;
      const midY = height / 2;

      ctx.clearRect(0, 0, width, height);

      // Grid line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      // Wave path
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 2;
      ctx.shadowColor = '#06b6d4';
      ctx.shadowBlur = 6;
      ctx.beginPath();

      wavePhase += 0.04;
      const step = 2;

      for (let x = 0; x < width; x += step) {
        const t = (x / width) * 4 * Math.PI + wavePhase;
        // Periodic pulse peak
        const pulseCycle = (t % (2 * Math.PI));
        let yOffset = Math.sin(t * 0.5) * 3; // base breathing wave

        if (pulseCycle > 2.0 && pulseCycle < 2.3) {
          yOffset += -18 * Math.sin((pulseCycle - 2.0) / 0.3 * Math.PI); // QRS spike
        } else if (pulseCycle >= 2.3 && pulseCycle < 2.5) {
          yOffset += 6 * Math.sin((pulseCycle - 2.3) / 0.2 * Math.PI);
        }

        const y = midY + yOffset;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.stroke();
      ctx.shadowBlur = 0;

      canvasAnimationId = requestAnimationFrame(draw);
    }

    draw();
  }

  return {
    init,
    refresh: fetchAndRender
  };
})();
