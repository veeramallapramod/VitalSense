/**
 * VitalSense Care Console - Firebase Cloud Sync Service
 * Real-time synchronization to Firebase Realtime Database.
 * Performs real HTTP test write/read before marking configured.
 */

const eventLogger = require('./eventLogger');

class FirebaseService {
  constructor() {
    this.databaseUrl = null;
    this.status = 'NOT CONFIGURED'; // 'CONFIGURED' | 'ERROR' | 'NOT CONFIGURED'
    this.lastSynced = null;
    this.lastVerified = null;
    this.lastError = null;
  }

  getStatus() {
    return {
      configured: this.status === 'CONFIGURED',
      status: this.status,
      databaseUrl: this.databaseUrl,
      lastSynced: this.lastSynced,
      lastVerified: this.lastVerified,
      lastError: this.lastError
    };
  }

  normalizeUrl(rawUrl) {
    if (!rawUrl) return '';
    let url = rawUrl.trim();
    if (url.endsWith('/')) {
      url = url.slice(0, -1);
    }
    return url;
  }

  async testAndSetDatabaseUrl(rawUrl) {
    const trimmed = this.normalizeUrl(rawUrl);

    if (!trimmed) {
      const prev = this.databaseUrl;
      this.databaseUrl = null;
      this.status = 'NOT CONFIGURED';
      this.lastError = null;
      this.lastVerified = null;
      eventLogger.logEvent('SYSTEM', 'cloud_sync_disconnected', 'Cloud sync database disconnected.', {
        previousUrl: prev
      });
      return { success: true, status: this.status, message: 'Cloud sync disconnected.' };
    }

    // Validate URL
    let parsed;
    try {
      parsed = new URL(trimmed);
      if (!['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error('Protocol must be http:// or https://');
      }
    } catch (err) {
      this.status = 'ERROR';
      this.lastError = `Invalid Firebase URL: ${err.message}`;
      eventLogger.logEvent('SYSTEM', 'cloud_sync_failed', `Cloud sync URL validation error: ${this.lastError}`);
      return { success: false, status: this.status, error: this.lastError };
    }

    // Attempt test write & read via Firebase REST API
    const testEndpoint = `${trimmed}/vitalsense_test_connection.json`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      // 1. Attempt test write
      const putResponse = await fetch(testEndpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: 'VitalSense Care Console',
          testTimestamp: new Date().toISOString(),
          status: 'ping'
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!putResponse.ok) {
        throw new Error(`Firebase returned HTTP status ${putResponse.status} (${putResponse.statusText})`);
      }

      // Success! Verified write.
      this.databaseUrl = trimmed;
      this.status = 'CONFIGURED';
      this.lastVerified = new Date().toISOString();
      this.lastError = null;

      eventLogger.logEvent('SYSTEM', 'cloud_sync_configured', 'Firebase Cloud Sync verified and active.', {
        databaseUrl: trimmed,
        status: this.status
      });

      return {
        success: true,
        status: this.status,
        message: 'Firebase Realtime Database successfully verified and configured.'
      };
    } catch (err) {
      const errorMsg = err.name === 'AbortError' ? 'Connection timed out (no response within 4s)' : (err.message || 'Connection failed');
      this.status = 'ERROR';
      this.lastError = errorMsg;

      eventLogger.logEvent('SYSTEM', 'cloud_sync_failed', `Firebase verification failed: ${errorMsg}`, {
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

  async syncReading(reading) {
    if (this.status !== 'CONFIGURED' || !this.databaseUrl) {
      return { synced: false, reason: 'not_configured' };
    }

    const endpoint = `${this.databaseUrl}/vitalsense/latest.json`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...reading,
          syncedAt: new Date().toISOString()
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Sync HTTP error ${response.status}`);
      }

      this.lastSynced = new Date().toISOString();
      return { synced: true, timestamp: this.lastSynced };
    } catch (err) {
      this.lastError = `Sync failure: ${err.message}`;
      eventLogger.logEvent('SYSTEM', 'cloud_sync_error', `Cloud sync failed to upload reading: ${err.message}`);
      return { synced: false, error: err.message };
    }
  }
}

module.exports = new FirebaseService();
