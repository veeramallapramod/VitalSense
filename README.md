# VitalSense Care Console

> **Contactless Vitals Monitoring & Fall Detection Dashboard Layer**  
> *Privacy-First, Local-First Healthcare Monitoring Web Application*

VitalSense Care Console is the dedicated monitoring dashboard for a contactless vitals and fall detection system. It connects to an external camera processor (Python + OpenCV + MediaPipe + rPPG) via HTTP REST telemetry.

**Key Architecture Principles:**
- **Zero Raw Video Storage/Streaming:** Raw video never leaves volatile camera memory on the edge device. Only computed numeric readings (`heartRate`, `breathingRate`, `fallAlert`) leave the processor and are ingested by this console.
- **Genuine Functional States:** Status indicators for Processor, Camera, Alert Unit (ESP32), and Cloud Sync (Firebase) reflect verified network states — no false "ONLINE" badges.
- **Real Mode Switching:** In Demo mode, a server-side biometric generator runs. In Live mode, the generator is completely halted, and the dashboard strictly displays only data received via `POST /api/vitals/reading`.

---

## 📁 Folder Structure

```
vitalsense-care-console/
├── package.json              # Standard npm configuration (no vendor lock-in)
├── server.js                 # Express server & REST API endpoints
├── lib/
│   ├── eventLogger.js        # Session-based chronological event logging
│   ├── vitalsManager.js      # Live/Demo state, buffer management, operator controls
│   ├── esp32Service.js       # Live HTTP verification & dispatch to ESP32 alarm beacons
│   └── firebaseService.js    # Live HTTP REST validation & sync to Firebase Realtime DB
├── public/
│   ├── index.html            # Semantic SPA layout (Monitor, Events, System & Privacy)
│   ├── css/
│   │   ├── styles.css        # Clinical-but-warm care console aesthetic
│   │   └── components.css    # High-contrast mode banner, gauges, cards, pulse animations
│   ├── js/
│   │   ├── app.js            # Router, 5-second auto-refresh engine, mode banner sync
│   │   ├── monitor.js        # Live vitals rendering, confidence handling, waveform canvas
│   │   ├── events.js         # Chronological event log & filtering (All/Alerts/Readings/System)
│   │   └── system.js         # Verified status matrix, mode toggle, hardware config forms
│   └── assets/
│       └── logo.svg          # VitalSense radar & pulse brand mark
└── README.md
```

---

## 🚀 Getting Started

### 1. Open in VS Code
Open the `vitalsense-care-console` folder directly in VS Code or your terminal:
```bash
cd vitalsense-care-console
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Start Server
```bash
npm start
```
The console will start at **`http://localhost:3000`**.

---

## 🔌 Connecting External Python Processor

Your external Python processor (OpenCV + MediaPipe face/body tracking + green-channel rPPG) should send computed numeric readings to:

**`POST http://localhost:3000/api/vitals/reading`**

### Request Payload Format:
```json
{
  "heartRate": 74,
  "breathingRate": 16,
  "fallAlert": false,
  "confidence": "high",
  "cameraConnected": true,
  "bufferFill": 95
}
```

### Fields:
- `heartRate` (number | null): Beats per minute
- `breathingRate` (number | null): Breaths per minute
- `fallAlert` (boolean): `true` if sudden vertical descent/impact detected
- `confidence` (string): `"high" | "low" | "unavailable"`
- `cameraConnected` (boolean): Optical sensor operational status
- `bufferFill` (number): 0 to 100 percentage of rPPG FFT temporal window filled

### Python Example Code:
```python
import requests
import json

CONSOLE_URL = "http://localhost:3000/api/vitals/reading"

def dispatch_telemetry(hr, rr, fall_detected, conf, buffer_pct):
    payload = {
        "heartRate": hr,
        "breathingRate": rr,
        "fallAlert": fall_detected,
        "confidence": conf,
        "cameraConnected": True,
        "bufferFill": buffer_pct
    }
    try:
        resp = requests.post(CONSOLE_URL, json=payload, timeout=2.0)
        print(f"Ingested: {resp.status_code}")
    except Exception as e:
        print(f"Transmission error: {e}")

# Call periodically from processing loop:
# dispatch_telemetry(72, 16, False, "high", 95)
```

---

## 🛡️ Operator Controls & Verification Features

1. **Explicit Mode Banner:**
   Top of the dashboard prominently displays `[DEMO MODE ACTIVE]` or `[LIVE MODE ACTIVE]`.
2. **"Waiting for live signal..."**:
   In Live mode, if no reading has been received from the processor, the dashboard displays an explicit waiting state with instructions.
3. **Verified Hardware Integrations:**
   - **ESP32 Beacon:** Enters a URL (e.g. `http://192.168.1.50/alert` or the built-in mock `http://localhost:3000/api/mock/esp32`). It makes a real HTTP healthcheck call and only turns `ONLINE` if the ping succeeds.
   - **Firebase Cloud Sync:** Tests REST write/read and only turns `CONFIGURED` if the connection succeeds.
4. **Acceptance Testing:**
   - Click **"Test Fall Alert"** from Operator Controls to trigger the alert pathway, dispatch the hardware signal, and view the real logged event in Event History.
   - Click **"Reset Buffers"** to wipe server-side reading buffers.

   ## Project Status

Phase 1 – Completed

The initial implementation includes contactless vital signs
monitoring, real-time fall detection, a web-based monitoring
dashboard, and ESP32-based emergency alerts.

Phase 2 – Planned

Further enhancements and system improvements are planned
for future development.

## Privacy

Project screenshots and demonstration recordings are not
publicly shared to protect personal information and privacy.

## Disclaimer

VitalSense is an academic research prototype and is not
intended to replace clinically validated medical devices.
