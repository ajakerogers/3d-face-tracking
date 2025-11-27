import { SceneManager } from './scene.js';
import { FaceTracker } from './tracker.js';

const canvas = document.getElementById('canvas');
const video = document.getElementById('webcam');
const startBtn = document.getElementById('start-btn');
const calibrateBtn = document.getElementById('calibrate-btn');
const overlay = document.getElementById('overlay');
const status = document.getElementById('status');
const debugInfo = document.getElementById('debug-info');
const xVal = document.getElementById('x-val');
const yVal = document.getElementById('y-val');
const zVal = document.getElementById('z-val');

const sceneManager = new SceneManager(canvas);
const faceTracker = new FaceTracker(video);

sceneManager.animate();

startBtn.addEventListener('click', async () => {
  status.textContent = "Requesting camera access...";
  try {
    await faceTracker.init();
    status.textContent = "Loading model...";
    await faceTracker.startWebcam();

    status.textContent = "Tracking active";
    overlay.classList.add('active');
    debugInfo.style.display = 'block';
    document.getElementById('calibration-controls').style.display = 'block';
    startBtn.style.display = 'none';

    faceTracker.onPositionUpdate = (x, y, z) => {
      // Update debug info
      xVal.textContent = x.toFixed(2);
      yVal.textContent = y.toFixed(2);
      zVal.textContent = z.toFixed(2);

      // Update 3D scene
      sceneManager.updateCameraPosition(x, y, z);
    };

  } catch (error) {
    status.textContent = "Error: " + error.message;
    console.error(error);
  }
});

calibrateBtn.addEventListener('click', () => {
  faceTracker.calibrate();
  // Visual feedback
  const originalText = calibrateBtn.textContent;
  calibrateBtn.textContent = "Calibrated!";
  calibrateBtn.style.backgroundColor = "#4CAF50";

  setTimeout(() => {
    calibrateBtn.textContent = originalText;
    calibrateBtn.style.backgroundColor = "";
  }, 1000);
});
