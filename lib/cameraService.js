/**
 * VitalSense Care Console - Camera Service
 * Controls the Python OpenCV / MediaPipe camera tracking process lifecycle.
 */

const { spawn, exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const eventLogger = require('./eventLogger');

class CameraService {
  constructor() {
    this.childProcess = null;
    this.isRunning = false;
    this.startedAt = null;
    this.lastError = null;
    this.streamPort = 5001;
    this.consolePort = process.env.PORT || 3000;
  }

  /**
   * Resolves the Python executable, preferring the vitalsense venv
   */
  resolvePythonPath() {
    const venvPaths = [
      path.resolve('c:/Users/PRAMOD/OneDrive/Desktop/vitalsense/venv/Scripts/python.exe'),
      path.resolve(__dirname, '../../vitalsense/venv/Scripts/python.exe'),
      path.resolve(__dirname, '../venv/Scripts/python.exe')
    ];

    for (const p of venvPaths) {
      if (fs.existsSync(p)) {
        return p;
      }
    }
    return 'python';
  }

  /**
   * Resolves the camera_tracker.py script path
   */
  resolveScriptPath() {
    const scriptPaths = [
      path.resolve('c:/Users/PRAMOD/OneDrive/Desktop/vitalsense/camera_tracker.py'),
      path.resolve(__dirname, '../camera_tracker.py'),
      path.resolve(__dirname, '../../camera_tracker.py')
    ];

    for (const p of scriptPaths) {
      if (fs.existsSync(p)) {
        return p;
      }
    }
    return path.resolve('c:/Users/PRAMOD/OneDrive/Desktop/vitalsense/camera_tracker.py');
  }

  /**
   * Starts the camera tracking subprocess
   */
  async start(vitalsManager) {
    if (this.isRunning && this.childProcess) {
      return {
        success: true,
        running: true,
        pid: this.childProcess.pid,
        message: 'Camera tracker is already active'
      };
    }

    const pythonBin = this.resolvePythonPath();
    const scriptPath = this.resolveScriptPath();

    console.log(`[cameraService] Starting camera tracker: ${pythonBin} ${scriptPath}`);

    const args = [
      scriptPath,
      '--console-port', String(this.consolePort),
      '--stream-port', String(this.streamPort)
    ];

    try {
      this.childProcess = spawn(pythonBin, args, {
        windowsHide: true,
        detached: false
      });

      this.isRunning = true;
      this.startedAt = new Date().toISOString();
      this.lastError = null;

      // Auto-switch vitalsManager to Live mode
      if (vitalsManager && typeof vitalsManager.setMode === 'function') {
        try {
          vitalsManager.setMode('live');
        } catch (e) {
          console.error('[cameraService] Mode switch warning:', e.message);
        }
      }

      eventLogger.logEvent('SYSTEM', 'camera_started', 'Camera Tracking Module started by operator (Webcam 0 - Contactless rPPG + Fall Pose)');

      this.childProcess.stdout.on('data', (data) => {
        const text = data.toString().trim();
        if (text) console.log(`[camera_tracker stdout] ${text}`);
      });

      this.childProcess.stderr.on('data', (data) => {
        const text = data.toString().trim();
        if (text) {
          console.warn(`[camera_tracker stderr] ${text}`);
          this.lastError = text;
        }
      });

      this.childProcess.on('exit', (code, signal) => {
        console.log(`[cameraService] Camera process exited with code ${code} signal ${signal}`);
        this.isRunning = false;
        this.childProcess = null;
        this.startedAt = null;
        eventLogger.logEvent('SYSTEM', 'camera_stopped', `Camera Tracking Module stopped (code: ${code || 0})`);
      });

      return {
        success: true,
        running: true,
        pid: this.childProcess.pid,
        streamUrl: `http://localhost:${this.streamPort}/video_feed`,
        message: 'Camera tracker started successfully'
      };
    } catch (err) {
      this.isRunning = false;
      this.childProcess = null;
      this.lastError = err.message;
      console.error('[cameraService] Failed to spawn camera process:', err);
      return {
        success: false,
        running: false,
        error: err.message
      };
    }
  }

  /**
   * Stops the camera tracking process and releases webcam hardware
   */
  async stop() {
    if (!this.isRunning || !this.childProcess) {
      this.isRunning = false;
      return {
        success: true,
        running: false,
        message: 'Camera tracker is already stopped'
      };
    }

    const pid = this.childProcess.pid;
    console.log(`[cameraService] Stopping camera process PID: ${pid}`);

    try {
      if (process.platform === 'win32') {
        // Force terminate child process tree on Windows to ensure camera release
        exec(`taskkill /PID ${pid} /T /F`, (err) => {
          if (err) {
            console.warn(`[cameraService] taskkill notice: ${err.message}`);
          }
        });
      } else {
        this.childProcess.kill('SIGTERM');
      }
    } catch (e) {
      console.warn(`[cameraService] Process kill error: ${e.message}`);
    }

    this.isRunning = false;
    this.childProcess = null;
    this.startedAt = null;

    eventLogger.logEvent('SYSTEM', 'camera_stopped', 'Camera Tracking Module stopped by operator (Webcam released)');

    return {
      success: true,
      running: false,
      message: 'Camera tracker stopped and hardware released'
    };
  }

  /**
   * Toggles camera tracking state
   */
  async toggle(vitalsManager) {
    if (this.isRunning) {
      return await this.stop();
    } else {
      return await this.start(vitalsManager);
    }
  }

  /**
   * Returns current camera service status
   */
  getStatus() {
    return {
      running: this.isRunning,
      pid: this.childProcess ? this.childProcess.pid : null,
      startedAt: this.startedAt,
      streamPort: this.streamPort,
      streamUrl: `http://localhost:${this.streamPort}/video_feed`,
      lastError: this.lastError
    };
  }
}

module.exports = new CameraService();
