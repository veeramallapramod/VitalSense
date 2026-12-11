/**
 * VitalSense Care Console - Event Logger
 * Real session-based chronological event logging.
 * Does NOT pre-populate with mock entries.
 */

class EventLogger {
  constructor() {
    this.events = [];
    this.counter = 1;
    this.sessionStartTime = new Date().toISOString();

    // Session initialization event
    this.logEvent('SYSTEM', 'session_start', 'Monitoring session initialized. Care console ready.');
  }

  logEvent(category, type, message, details = {}) {
    const entry = {
      id: this.counter++,
      timestamp: new Date().toISOString(),
      category: category.toUpperCase(), // 'ALERTS' | 'READINGS' | 'SYSTEM'
      type,                            // e.g. 'fall_alert_triggered', 'fall_alert_cleared', 'mode_change', 'config_change', etc.
      message,
      details
    };

    // Prepend so newest is at index 0
    this.events.unshift(entry);

    // Keep memory bounded to latest 500 events
    if (this.events.length > 500) {
      this.events.pop();
    }

    return entry;
  }

  getEvents(filter = {}) {
    let filtered = [...this.events];

    if (filter.category && filter.category.toUpperCase() !== 'ALL') {
      const cat = filter.category.toUpperCase();
      filtered = filtered.filter(e => e.category === cat);
    }

    if (filter.limit) {
      filtered = filtered.slice(0, parseInt(filter.limit, 10));
    }

    return filtered;
  }

  clear() {
    this.events = [];
    this.logEvent('SYSTEM', 'events_cleared', 'Operator cleared event history.');
    return this.events;
  }
}

module.exports = new EventLogger();
