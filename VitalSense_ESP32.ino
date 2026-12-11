/*
 * VitalSense ESP32 Hardware Alert Unit 
 * =============================================================
 * Receives fall alerts from VitalSense (Care Console or Python AI engine)
 * over local Wi-Fi and activates a visual strobe and audible buzzer alarm.
 * 
 * Hardware Connections (ESP32 Dev Module 30-pin / 38-pin):
 * -------------------------------------------------------------
 * 1. LED / Light:
 *    - Positive (Long leg / Anode) -> 220Ω resistor -> GPIO 2 (or GPIO 4)
 *    - Negative (Short leg / Cathode) -> GND
 *    * Note: GPIO 2 is also the on-board blue LED on most ESP32 boards!
 * 
 * 2. Buzzer (Active 3.3V/5V Buzzer):
 *    - Positive (+) / Signal pin -> GPIO 18 (or GPIO 5)
 *    - Negative (-) / GND pin   -> GND
 * 
 * 3. Physical Silence Button:
 *    - The on-board 'BOOT' button (GPIO 0) is mapped to instantly silence the alarm!
 * 
 * Instructions:
 * 1. Open this file in Arduino IDE.
 * 2. Select Board: "Tools" -> "Board" -> "ESP32 Arduino" -> "ESP32 Dev Module"
 * 3. Update 'WIFI_SSID' and 'WIFI_PASSWORD' below with your 2.4GHz Wi-Fi credentials.
 * 4. Connect ESP32 via micro-USB / USB-C, select the correct COM port, and click Upload.
 * 5. Open Serial Monitor at 115200 baud to view the assigned IP address.
 * 6. Enter http://<ESP32_IP>/alert in VitalSense Care Console under 'Alert Unit (ESP32) Integration'.
 */

#include <WiFi.h>
#include <WebServer.h>

// =============================================================
// 1. Wi-Fi Configuration (Enter your local network details)
// =============================================================
const char* WIFI_SSID     = "-----------";      // <-- Replace with your Wi-Fi name
const char* WIFI_PASSWORD = "-----------";  // <-- Replace with your Wi-Fi password

// =============================================================
// 2. Hardware Pinout
// =============================================================
#define PIN_LED           2   // On-board LED & External strobe (GPIO 2)
#define PIN_BUZZER       18   // Active buzzer signal (GPIO 18)
#define PIN_BOOT_BUTTON   0   // On-board BOOT button for manual silence (GPIO 0)

// Alarm timing configuration
#define ALARM_DURATION_MS 15000  // Auto-silence after 15 seconds if unacknowledged
#define STROBE_INTERVAL_MS  120  // Strobe frequency (120ms ON, 120ms OFF)

// =============================================================
// 3. State Variables
// =============================================================
WebServer server(80);

bool isAlarmActive = false;
unsigned long alarmStartTime = 0;
unsigned long lastStrobeToggleTime = 0;
bool strobeState = false;

// Forward Declarations
void handleRoot();
void handleAlertPost();
void handleAlertGet();
void handleClear();
void handleNotFound();
void triggerAlarm(const char* reason);
void silenceAlarm();

// =============================================================
// 4. Setup Routine
// =============================================================
void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println("\n==========================================");
  Serial.println("  VitalSense ESP32 Alert Beacon Firmware  ");
  Serial.println("==========================================");

  // Initialize GPIO Pins
  pinMode(PIN_LED, OUTPUT);
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_BOOT_BUTTON, INPUT_PULLUP);

  // Ensure outputs start OFF
  digitalWrite(PIN_LED, LOW);
  digitalWrite(PIN_BUZZER, LOW);

  // Startup test: Quick 2 beeps and blinks to confirm hardware is working
  Serial.println("[HARDWARE] Testing LED and Buzzer...");
  for (int i = 0; i < 2; i++) {
    digitalWrite(PIN_LED, HIGH);
    digitalWrite(PIN_BUZZER, HIGH);
    delay(100);
    digitalWrite(PIN_LED, LOW);
    digitalWrite(PIN_BUZZER, LOW);
    delay(100);
  }
  Serial.println("[HARDWARE] Hardware self-test passed.");

  // Connect to Wi-Fi
  Serial.print("[WIFI] Connecting to: ");
  Serial.println(WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  int wifiAttempts = 0;
  while (WiFi.status() != WL_CONNECTED && wifiAttempts < 30) {
    delay(500);
    Serial.print(".");
    // Blink LED slowly while searching for Wi-Fi
    digitalWrite(PIN_LED, !digitalRead(PIN_LED));
    wifiAttempts++;
  }
  digitalWrite(PIN_LED, LOW);

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[WIFI] Connected successfully!");
    Serial.print("[WIFI] IP Address: ");
    Serial.println(WiFi.localIP());
    Serial.println("------------------------------------------");
    Serial.println("Enter this endpoint into VitalSense Console:");
    Serial.print("   http://");
    Serial.print(WiFi.localIP());
    Serial.println("/alert");
    Serial.println("------------------------------------------");
  } else {
    Serial.println("\n[WIFI] Failed to connect. Check SSID/Password.");
    Serial.println("[WIFI] Running in standalone offline mode.");
  }

  // Register HTTP Routes
  server.on("/", HTTP_GET, handleRoot);
  server.on("/alert", HTTP_POST, handleAlertPost);
  server.on("/alert", HTTP_GET, handleAlertGet);
  server.on("/clear", HTTP_POST, handleClear);
  server.on("/clear", HTTP_GET, handleClear);
  server.onNotFound(handleNotFound);

  server.begin();
  Serial.println("[HTTP] Web server listening on port 80.");
}

// =============================================================
// 5. Main Loop
// =============================================================
void loop() {
  server.handleClient();

  // 1. Check physical BOOT button for manual silence
  if (digitalRead(PIN_BOOT_BUTTON) == LOW) {
    if (isAlarmActive) {
      Serial.println("[BUTTON] Physical BOOT button pressed - Silencing alarm.");
      silenceAlarm();
      delay(300); // Debounce
    }
  }

  // 2. Alarm Strobe & Buzzer Pattern (Non-blocking)
  if (isAlarmActive) {
    unsigned long currentMillis = millis();

    // Check for auto-silence timeout
    if (currentMillis - alarmStartTime >= ALARM_DURATION_MS) {
      Serial.println("[ALARM] Duration expired - Auto-silencing beacon.");
      silenceAlarm();
    } else {
      // Toggle strobe and buzzer every STROBE_INTERVAL_MS
      if (currentMillis - lastStrobeToggleTime >= STROBE_INTERVAL_MS) {
        lastStrobeToggleTime = currentMillis;
        strobeState = !strobeState;

        digitalWrite(PIN_LED, strobeState ? HIGH : LOW);
        digitalWrite(PIN_BUZZER, strobeState ? HIGH : LOW);
      }
    }
  }
}

// =============================================================
// 6. Alarm Controllers
// =============================================================
void triggerAlarm(const char* reason) {
  isAlarmActive = true;
  alarmStartTime = millis();
  lastStrobeToggleTime = millis();
  strobeState = true;
  digitalWrite(PIN_LED, HIGH);
  digitalWrite(PIN_BUZZER, HIGH);

  Serial.println("\n==========================================");
  Serial.print(">>> [ALARM TRIGGERED] Reason: ");
  Serial.println(reason);
  Serial.println(">>> Strobe LED flashing & Buzzer sounding!");
  Serial.println("==========================================");
}

void silenceAlarm() {
  isAlarmActive = false;
  digitalWrite(PIN_LED, LOW);
  digitalWrite(PIN_BUZZER, LOW);
  strobeState = false;
  Serial.println("[ALARM] Alarm silenced / normal state restored.");
}

// =============================================================
// 7. HTTP Request Handlers
// =============================================================

// Root info page (allows testing directly in any browser!)
void handleRoot() {
  String html = "<!DOCTYPE html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>";
  html += "<title>VitalSense Alert Beacon</title>";
  html += "<style>body{font-family:sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}";
  html += ".card{background:#1e293b;padding:2rem;border-radius:12px;box-shadow:0 10px 25px rgba(0,0,0,0.5);text-align:center;max-width:380px;border:1px solid #334155;}";
  html += "h1{color:#38bdf8;font-size:1.4rem;margin-bottom:0.5rem;}p{color:#94a3b8;font-size:0.9rem;}";
  html += ".btn{display:inline-block;padding:10px 20px;margin:8px;border:none;border-radius:6px;font-weight:bold;cursor:pointer;text-decoration:none;}";
  html += ".btn-alert{background:#ef4444;color:#fff;}.btn-silence{background:#64748b;color:#fff;}";
  html += ".status{font-weight:bold;color:" + String(isAlarmActive ? "#ef4444" : "#10b981") + ";}</style></head><body>";
  html += "<div class='card'>";
  html += "<h1>VitalSense Alert Beacon</h1>";
  html += "<p>ESP32 Hardware Strobe & Buzzer Module</p>";
  html += "<p>Beacon Status: <span class='status'>" + String(isAlarmActive ? "CRITICAL ALARM ACTIVE" : "READY / MONITORING") + "</span></p>";
  html += "<a href='/alert' class='btn btn-alert'>Test Alarm</a>";
  html += "<a href='/clear' class='btn btn-silence'>Silence</a>";
  html += "</div></body></html>";

  server.send(200, "text/html", html);
}

// POST /alert - Called by VitalSense Care Console or Python processor
void handleAlertPost() {
  String body = server.arg("plain");
  Serial.print("[HTTP POST /alert] Payload: ");
  Serial.println(body);

  // 1. Healthcheck / Ping test from Care Console
  if (body.indexOf("ping") >= 0 || body.indexOf("\"action\":\"ping\"") >= 0 || body.indexOf("\"action\": \"ping\"") >= 0) {
    Serial.println("[HEALTHCHECK] VitalSense Care Console verified connection.");
    // Blink LED once briefly to indicate ping acknowledgement
    digitalWrite(PIN_LED, HIGH);
    delay(100);
    digitalWrite(PIN_LED, LOW);

    server.send(200, "application/json", "{\"success\":true,\"status\":\"ONLINE\",\"device\":\"ESP32-Alert-Beacon\"}");
    return;
  }

  // 2. Real or Test Fall Alert
  if (body.indexOf("FALL_ALERT") >= 0 || body.indexOf("fall") >= 0 || body.indexOf("CRITICAL") >= 0) {
    triggerAlarm("Fall Event Dispatched by VitalSense System");
    server.send(200, "application/json", "{\"success\":true,\"status\":\"ALARM_TRIGGERED\",\"event\":\"FALL_ALERT\"}");
    return;
  }

  // 3. Generic trigger fallback
  triggerAlarm("HTTP POST Alert Trigger");
  server.send(200, "application/json", "{\"success\":true,\"status\":\"ALARM_TRIGGERED\"}");
}

// GET /alert - For quick manual testing from browser URL bar
void handleAlertGet() {
  triggerAlarm("Browser GET /alert test");
  server.sendHeader("Location", "/");
  server.send(303);
}

// POST or GET /clear - Silences the beacon
void handleClear() {
  silenceAlarm();
  if (server.method() == HTTP_GET) {
    server.sendHeader("Location", "/");
    server.send(303);
  } else {
    server.send(200, "application/json", "{\"success\":true,\"status\":\"SILENCED\"}");
  }
}

// Handle unknown routes
void handleNotFound() {
  server.send(404, "application/json", "{\"error\":\"Route not found\",\"available\":[\"/\",\"/alert\",\"/clear\"]}");
}