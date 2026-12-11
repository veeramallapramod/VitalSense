/**
 * VitalSense Care Console - Vitals Manager
 * Coordinates Demo vs Live mode, buffer management, operator actions,
 * and reading dispatch to external services (ESP32 / Firebase).
 */

const eventLogger = require('./eventLogger');
const esp32Service = require('./esp32Service');
const firebaseService = require('./firebaseService');

class VitalsManager {
  constructor() {
    this.mode = 'demo'; // 'demo' | 'live'
    this.demoIntervalId = null;

    // Demo state
    this.demoReading = {
      heartRate: 72,
      breathingRate: 16,
      fallAlert: false,
      confidence: 'high',
      cameraConnected: true,
      bufferFill: 95,
      timestamp: new Date().toISOString(),
      isDemo: true
    };

    // Live state
    this.latestLiveReading = null;
    this.lastLiveReadingReceivedAt = null;
    this.liveBufferFill = 0;

    // Active fall alert override/state
    this.activeAlert = false;
    this.alertSource = null; // 'test' | 'processor' | null
    this.previousFallAlertState = false;

    // Start in demo mode initially
    this.startDemoGenerator();
  }

  // --- Demo Generator ---
  startDemoGenerator() {
    if (this.demoIntervalId) return;

    this.demoIntervalId = setInterval(() => {
      // Plausible biometric fluctuations
      const hrDelta = Math.floor(Math.random() * 5) - 2; // -2 to +2
      const rrDelta = Math.floor(Math.random() * 3) - 1; // -1 to +1

      let hr = (this.demoReading.heartRate || 72) + hrDelta;
      if (hr < 65) hr = 65;
      if (hr > 82) hr = 82;

      let rr = (this.demoReading.breathingRate || 16) + rrDelta;
      if (rr < 12) rr = 12;
      if (rr > 20) rr = 20;

      const bufferFill = Math.min(100, Math.max(85, (this.demoReading.bufferFill || 90) + (Math.random() * 4 - 2)));

      this.demoReading = {
        heartRate: hr,
        breathingRate: rr,
        fallAlert: this.activeAlert,
        confidence: 'high',
        cameraConnected: true,
        bufferFill: Math.round(bufferFill),
        timestamp: new Date().toISOString(),
        isDemo: true
      };

      // If cloud sync is active in demo, optionally sync
      if (firebaseService.getStatus().configured) {
        firebaseService.syncReading({ ...this.demoReading, source: 'demo_simulation' });
      }
    }, 2500);
  }

  stopDemoGenerator() {
    if (this.demoIntervalId) {
      clearInterval(this.demoIntervalId);
      this.demoIntervalId = null;
    }
  }

  // --- Mode Switching ---
  setMode(targetMode) {
    const normalized = targetMode ? targetMode.toLowerCase() : 'demo';
    if (normalized !== 'demo' && normalized !== 'live') {
      throw new Error(`Invalid mode '${targetMode}'. Must be 'demo' or 'live'.`);
    }

    if (this.mode === normalized) {
      return { mode: this.mode, unchanged: true };
    }

    this.mode = normalized;

    if (this.mode === 'live') {
      this.stopDemoGenerator();
      eventLogger.logEvent('SYSTEM', 'mode_changed', 'Switched to LIVE mode. Demo generator stopped. Waiting for real processor telemetry.', {
        mode: 'live'
      });
    } else {
      this.startDemoGenerator();
      eventLogger.logEvent('SYSTEM', 'mode_changed', 'Switched to DEMO mode. Synthetic biometric generator active.', {
        mode: 'demo'
      });
    }

    return { mode: this.mode, changed: true };
  }

  // --- Reading Ingestion (from external Python rPPG processor) ---
  ingestLiveReading(payload) {
    const {
      heartRate,
      breathingRate,
      fallAlert,
      confidence,
      cameraConnected,
      bufferFill
    } = payload;

    // Validate confidence enum
    const validConfidences = ['high', 'low', 'unavailable'];
    const conf = validConfidences.includes((confidence || '').toLowerCase())
      ? confidence.toLowerCase()
      : 'unavailable';

    // Track fall alert transitions
    const currentFallAlert = Boolean(fallAlert) || (this.activeAlert && this.alertSource === 'test');
    const previousFallAlert = this.previousFallAlertState;
    this.previousFallAlertState = currentFallAlert;

    if (currentFallAlert && !previousFallAlert) {
      this.activeAlert = true;
      this.alertSource = 'processor';
      eventLogger.logEvent('ALERTS', 'fall_alert_triggered', 'CRITICAL: Fall detected by video processor!', {
        confidence: conf,
        heartRate,
        breathingRate
      });

      // Dispatch to ESP32 alarm beacon if online
      esp32Service.triggerFallAlert({
        source: 'processor',
        heartRate,
        breathingRate,
        confidence: conf
      });
    } else if (!currentFallAlert && previousFallAlert) {
      this.activeAlert = false;
      this.alertSource = null;
      eventLogger.logEvent('ALERTS', 'fall_alert_cleared', 'Fall alert status cleared / returned to normal.');
    }

    const reading = {
      heartRate: heartRate !== null && heartRate !== undefined ? Number(heartRate) : null,
      breathingRate: breathingRate !== null && breathingRate !== undefined ? Number(breathingRate) : null,
      fallAlert: currentFallAlert,
      confidence: conf,
      cameraConnected: cameraConnected !== undefined ? Boolean(cameraConnected) : true,
      bufferFill: bufferFill !== undefined ? Math.min(100, Math.max(0, Number(bufferFill))) : 100,
      timestamp: new Date().toISOString(),
      isDemo: false
    };

    this.latestLiveReading = reading;
    this.lastLiveReadingReceivedAt = new Date().toISOString();
    this.liveBufferFill = reading.bufferFill;

    // Log periodic or significant readings
    eventLogger.logEvent('READINGS', 'reading_ingested', `Telemetry received from processor (HR: ${reading.heartRate ?? '--'} bpm, RR: ${reading.breathingRate ?? '--'} br/min).`, {
      confidence: reading.confidence,
      bufferFill: reading.bufferFill
    });

    // Dispatch to Firebase if configured
    if (firebaseService.getStatus().configured) {
      firebaseService.syncReading({ ...reading, source: 'live_processor' });
    }

    return reading;
  }

  // --- Current State Getter ---
  getCurrentReading() {
    const isLive = this.mode === 'live';

    if (isLive) {
      if (!this.latestLiveReading) {
        return {
          mode: 'live',
          waiting: true,
          message: 'Waiting for live signal from video processor...',
          reading: null,
          processorStatus: 'WAITING',
          cameraConnected: false,
          bufferFill: this.liveBufferFill,
          timestamp: new Date().toISOString()
        };
      }

      // Check if data is stale (e.g. no POST in 15 seconds)
      const now = Date.now();
      const lastReceived = new Date(this.latestLiveReading.timestamp).getTime();
      const isStale = (now - lastReceived) > 15000;

      return {
        mode: 'live',
        waiting: false,
        isStale,
        reading: {
          ...this.latestLiveReading,
          fallAlert: this.activeAlert || this.latestLiveReading.fallAlert
        },
        processorStatus: isStale ? 'OFFLINE' : 'ONLINE',
        cameraConnected: this.latestLiveReading.cameraConnected,
        bufferFill: this.latestLiveReading.bufferFill,
        timestamp: this.latestLiveReading.timestamp
      };
    }

    // Demo Mode
    return {
      mode: 'demo',
      waiting: false,
      isStale: false,
      reading: {
        ...this.demoReading,
        fallAlert: this.activeAlert
      },
      processorStatus: 'DEMO SIMULATION',
      cameraConnected: true,
      bufferFill: this.demoReading.bufferFill,
      timestamp: this.demoReading.timestamp
    };
  }

  // --- Operator Controls ---
  resetBuffers() {
    this.liveBufferFill = 0;
    if (this.mode === 'live') {
      this.latestLiveReading = null; // Forces "Waiting for live signal" until new POST arrives
    } else {
      this.demoReading.bufferFill = 0;
      // In demo mode, gradually fill it back up
      setTimeout(() => {
        if (this.demoReading) this.demoReading.bufferFill = 45;
      }, 1000);
      setTimeout(() => {
        if (this.demoReading) this.demoReading.bufferFill = 90;
      }, 2500);
    }

    eventLogger.logEvent('READINGS', 'buffer_reset', 'Signal buffers cleared by operator. Processing history reset.');

    return {
      success: true,
      mode: this.mode,
      bufferFill: 0,
      timestamp: new Date().toISOString()
    };
  }

  testFallAlert() {
    this.activeAlert = true;
    this.alertSource = 'test';
    this.previousFallAlertState = true;

    eventLogger.logEvent('ALERTS', 'fall_alert_test_triggered', 'Acceptance test: Manual fall alert triggered by operator.', {
      operatorAction: 'test_fall_alert',
      active: true
    });

    // Dispatch to ESP32 beacon if configured
    esp32Service.triggerFallAlert({
      source: 'operator_acceptance_test',
      timestamp: new Date().toISOString()
    });

    return {
      success: true,
      fallAlert: true,
      message: 'Test fall alert active.'
    };
  }

  clearFallAlert() {
    this.activeAlert = false;
    this.alertSource = null;
    this.previousFallAlertState = false;

    eventLogger.logEvent('ALERTS', 'fall_alert_cleared', 'Fall alert cleared by operator. Safety state returned to NORMAL.');

    return {
      success: true,
      fallAlert: false,
      message: 'Fall alert cleared.'
    };
  }
}

module.exports = new VitalsManager();
