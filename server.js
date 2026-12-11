/**
 * VitalSense Care Console - Main Server
 * Real-time contactless vitals monitoring & fall detection dashboard layer.
 */

const express = require('express');
const cors = require('cors');
const path = require('path');

const eventLogger = require('./lib/eventLogger');
const vitalsManager = require('./lib/vitalsManager');
const esp32Service = require('./lib/esp32Service');
const firebaseService = require('./lib/firebaseService');
const cameraService = require('./lib/cameraService');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static frontend files from /public
app.use(express.static(path.join(__dirname, 'public')));

// -------------------------------------------------------------
// 1. Vitals Endpoints (Functional Requirement 3A)
// -------------------------------------------------------------

/**
 * GET /api/vitals/reading
 * Returns current latest reading as JSON. Used by "Read now" and auto-refresh.
 */
app.get('/api/vitals/reading', (req, res) => {
  const current = vitalsManager.getCurrentReading();
  res.json(current);
});

/**
 * POST /api/vitals/reading
 * Endpoint for external Python rPPG / MediaPipe camera processor.
 */
app.post('/api/vitals/reading', (req, res) => {
  const { heartRate, breathingRate, fallAlert, confidence, cameraConnected, bufferFill } = req.body;

  // Basic type check
  if (heartRate !== undefined && heartRate !== null && typeof heartRate !== 'number') {
    return res.status(400).json({ error: 'heartRate must be a number or null' });
  }
  if (breathingRate !== undefined && breathingRate !== null && typeof breathingRate !== 'number') {
    return res.status(400).json({ error: 'breathingRate must be a number or null' });
  }

  const ingested = vitalsManager.ingestLiveReading({
    heartRate,
    breathingRate,
    fallAlert: Boolean(fallAlert),
    confidence: confidence || 'high',
    cameraConnected: cameraConnected !== undefined ? Boolean(cameraConnected) : true,
    bufferFill: bufferFill !== undefined ? Number(bufferFill) : 100
  });

  res.status(200).json({
    status: 'success',
    mode: vitalsManager.mode,
    reading: ingested
  });
});

// -------------------------------------------------------------
// 2. Mode Switching (Functional Requirement 3B)
// -------------------------------------------------------------

/**
 * POST /api/mode
 * Switch between "demo" and "live" mode
 */
app.post('/api/mode', (req, res) => {
  const { mode } = req.body;
  try {
    const result = vitalsManager.setMode(mode);
    const reading = vitalsManager.getCurrentReading();
    res.json({
      success: true,
      mode: result.mode,
      reading
    });
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// -------------------------------------------------------------
// 3. Operator Controls
// -------------------------------------------------------------

/**
 * POST /api/operator/reset-buffers
 * Clears server-side reading history and signal buffer.
 */
app.post('/api/operator/reset-buffers', (req, res) => {
  const result = vitalsManager.resetBuffers();
  res.json(result);
});

/**
 * POST /api/operator/test-fall-alert
 * Manually triggers the fall alert path for acceptance testing.
 */
app.post('/api/operator/test-fall-alert', (req, res) => {
  const result = vitalsManager.testFallAlert();
  res.json(result);
});

/**
 * POST /api/operator/clear-fall-alert
 * Clears active fall alert.
 */
app.post('/api/operator/clear-fall-alert', (req, res) => {
  const result = vitalsManager.clearFallAlert();
  res.json(result);
});

// -------------------------------------------------------------
// Camera Tracking Engine Endpoints
// -------------------------------------------------------------

/**
 * GET /api/camera/status
 * Returns current camera status
 */
app.get('/api/camera/status', (req, res) => {
  res.json(cameraService.getStatus());
});

/**
 * POST /api/camera/start
 * Activates camera tracking subprocess and auto-switches to Live mode
 */
app.post('/api/camera/start', async (req, res) => {
  const result = await cameraService.start(vitalsManager);
  res.json(result);
});

/**
 * POST /api/camera/stop
 * Halts camera tracking and releases webcam hardware
 */
app.post('/api/camera/stop', async (req, res) => {
  const result = await cameraService.stop();
  res.json(result);
});

/**
 * POST /api/camera/toggle
 * Toggles camera tracking ON/OFF
 */
app.post('/api/camera/toggle', async (req, res) => {
  const result = await cameraService.toggle(vitalsManager);
  res.json(result);
});

// -------------------------------------------------------------
// 4. Event History (Requirement 2B)
// -------------------------------------------------------------

/**
 * GET /api/events
 * Real chronological event history log.
 */
app.get('/api/events', (req, res) => {
  const { category, limit } = req.query;
  const events = eventLogger.getEvents({ category, limit });
  res.json({
    events,
    totalCount: events.length
  });
});

/**
 * POST /api/events/clear
 */
app.post('/api/events/clear', (req, res) => {
  const events = eventLogger.clear();
  res.json({ success: true, events });
});

// -------------------------------------------------------------
// 5. System Status & Integrations (Requirements 2C, 3C, 3D)
// -------------------------------------------------------------

/**
 * GET /api/system/status
 * Actual verified status of Processor, Camera, Alert Unit, and Cloud Sync.
 */
app.get('/api/system/status', (req, res) => {
  const readingState = vitalsManager.getCurrentReading();
  const esp32Status = esp32Service.getStatus();
  const firebaseStatus = firebaseService.getStatus();

  let processorStatus = 'ONLINE';
  if (vitalsManager.mode === 'demo') {
    processorStatus = 'DEMO SIMULATION';
  } else if (readingState.waiting) {
    processorStatus = 'WAITING FOR SIGNAL';
  } else if (readingState.isStale) {
    processorStatus = 'OFFLINE (STALE SIGNAL)';
  }

  let cameraStatus = 'DISCONNECTED';
  if (vitalsManager.mode === 'demo') {
    cameraStatus = 'SIMULATED FEED';
  } else if (readingState.waiting) {
    cameraStatus = 'WAITING FOR PROCESSOR';
  } else if (readingState.reading && readingState.reading.cameraConnected) {
    cameraStatus = 'CONNECTED';
  }

  res.json({
    mode: vitalsManager.mode,
    processor: {
      status: processorStatus,
      isDemo: vitalsManager.mode === 'demo',
      waiting: Boolean(readingState.waiting)
    },
    camera: {
      status: cameraStatus,
      connected: vitalsManager.mode === 'demo' ? true : (readingState.reading?.cameraConnected || false)
    },
    alertUnit: esp32Status,
    cloudSync: firebaseStatus,
    activeAlert: vitalsManager.activeAlert,
    lastUpdated: new Date().toISOString()
  });
});

/**
 * POST /api/config/alert-unit
 * Test & set ESP32 alert unit URL with live HTTP healthcheck
 */
app.post('/api/config/alert-unit', async (req, res) => {
  const { url } = req.body;
  const result = await esp32Service.testAndSetEndpoint(url);
  res.json(result);
});

/**
 * POST /api/config/cloud-sync
 * Test & set Firebase Realtime Database URL with live HTTP REST ping
 */
app.post('/api/config/cloud-sync', async (req, res) => {
  const { url } = req.body;
  const result = await firebaseService.testAndSetDatabaseUrl(url);
  res.json(result);
});

// -------------------------------------------------------------
// 6. Built-in Local Mock Endpoints (for acceptance testing)
// -------------------------------------------------------------

/**
 * POST /api/mock/esp32
 * Built-in mock ESP32 receiver endpoint for local acceptance testing
 */
app.post('/api/mock/esp32', (req, res) => {
  console.log('[MOCK ESP32] Hardware beacon received command:', req.body);
  res.status(200).json({
    device: 'ESP32-Beacon-Mock',
    status: 'acknowledged',
    alertReceived: req.body.event || 'ping',
    timestamp: new Date().toISOString()
  });
});

/**
 * ALL /api/mock/firebase/*
 * Built-in mock Firebase RTDB REST endpoint for local acceptance testing
 */
app.all('/api/mock/firebase/*', (req, res) => {
  res.status(200).json({
    firebase: 'Mock Realtime Database',
    method: req.method,
    path: req.path,
    status: 'ok',
    timestamp: new Date().toISOString()
  });
});

// Fallback to index.html for SPA client navigation
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start listening
app.listen(PORT, () => {
  console.log(`====================================================`);
  console.log(`  VitalSense Care Console listening on port ${PORT}`);
  console.log(`  Local URL: http://localhost:${PORT}`);
  console.log(`  Mode: ${vitalsManager.mode.toUpperCase()}`);
  console.log(`  Privacy: Zero raw video stored or transmitted`);
  console.log(`====================================================`);
});
