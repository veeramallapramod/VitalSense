/**
 * VitalSense Care Console - ESP32 Alert Unit Service
 * Manages physical alarm/strobe beacon integration.
 * Performs real HTTP verification before marking configured.
 */

const eventLogger = require('./eventLogger');

class Esp32Service {
  constructor() {
    this.url = null;
    this.status = 'NOT CONFIGURED'; // 'ONLINE' | 'ERROR' | 'NOT CONFIGURED'
    this.lastVerified = null;
    this.lastError = null;
    this.lastAlertDispatched = null;
  }

  getStatus() {
    return {
      configured: this.status === 'ONLINE',
      status: this.status,
      url: this.url,
      lastVerified: this.lastVerified,
      lastError: this.lastError,
      lastAlertDispatched: this.lastAlertDispatched
    };
  }

  async testAndSetEndpoint(rawUrl) {
    const trimmed = (rawUrl || '').trim();

    if (!trimmed) {
      const prevUrl = this.url;
      this.url = null;
      this.status = 'NOT CONFIGURED';
      this.lastError = null;
      this.lastVerified = null;
      eventLogger.logEvent('SYSTEM', 'esp32_disconnected', 'ESP32 Alert Unit unconfigured/disconnected.', {
        previousUrl: prevUrl
      });
      return { success: true, status: this.status, message: 'Alert unit unconfigured.' };
    }

    // Validate URL structure
    let parsed;
    try {
      parsed = new URL(trimmed);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Protocol must be http:// or https://');
      }
    } catch (err) {
      this.status = 'ERROR';
      this.lastError = `Invalid URL format: ${err.message}`;
      eventLogger.logEvent('SYSTEM', 'esp32_config_failed', `ESP32 connection rejected: ${this.lastError}`, {
        url: trimmed
      });
      return { success: false, status: this.status, error: this.lastError };
    }

    // Actually attempt a live HTTP request to test connectivity
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(trimmed, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'VitalSense-Care-Console/1.0'
        },
        body: JSON.stringify({
          action: 'ping',
          client: 'VitalSense Care Console',
          timestamp: new Date().toISOString()
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok && response.status !== 200 && response.status !== 204) {
        throw new Error(`Endpoint returned HTTP status ${response.status} ${response.statusText}`);
      }

      // Connection succeeded! Mark as ONLINE
      this.url = trimmed;
      this.status = 'ONLINE';
      this.lastVerified = new Date().toISOString();
      this.lastError = null;

      eventLogger.logEvent('SYSTEM', 'esp32_configured', 'ESP32 Alert Unit successfully verified and online.', {
        url: trimmed,
        status: this.status
      });

      return {
        success: true,
        status: this.status,
        message: 'ESP32 Alert Unit verified online.'
      };
    } catch (err) {
      // Failed: Do NOT mark configured!
      const errorMsg = err.name === 'AbortError' ? 'Connection timed out (no response within 3.5s)' : (err.message || 'Connection refused');
      this.status = 'ERROR';
      this.lastError = errorMsg;

      eventLogger.logEvent('SYSTEM', 'esp32_config_failed', `ESP32 verification failed: ${errorMsg}`, {
        url: trimmed,
        status: this.status
      });

      return {
        success: false,
        status: this.status,
        error: errorMsg
      };
    }
  }

  async triggerFallAlert(alertContext) {
    if (this.status !== 'ONLINE' || !this.url) {
      return { dispatched: false, reason: 'Unit not online or not configured' };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event: 'FALL_ALERT',
          severity: 'CRITICAL',
          timestamp: new Date().toISOString(),
          context: alertContext
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);
      this.lastAlertDispatched = new Date().toISOString();

      eventLogger.logEvent('ALERTS', 'esp32_alert_dispatched', `Hardware alert signal dispatched to ESP32 (${this.url}).`, {
        httpStatus: response.status
      });

      return { dispatched: true, httpStatus: response.status };
    } catch (err) {
      const msg = err.message || 'Dispatch failed';
      this.status = 'ERROR';
      this.lastError = `Alert dispatch failed: ${msg}`;

      eventLogger.logEvent('ALERTS', 'esp32_dispatch_error', `Failed to deliver fall alert to ESP32: ${msg}`, {
        url: this.url
      });

      return { dispatched: false, error: msg };
    }
  }
}

module.exports = new Esp32Service();
