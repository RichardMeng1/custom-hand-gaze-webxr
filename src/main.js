import * as THREE from 'three';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
import { PalmMenu } from './palm-menu.js';
import { VRGameMenu } from './vr-game-menu.js';
import { ArtemisSimulator } from './artemis-sim.js';
import { EyeTracking } from './eye-tracking.js';
import { GazeSlashGame } from './gaze-slash.js';
import { SpotTheCatGame } from './spot-the-cat.js';
import { FindDiffGame } from './find-diff.js';
import { GazeTraceGame } from './gaze-trace.js';
import { RedLightGreenLight } from './red-light-green-light.js';

// Scene setup
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.01, 100);
camera.position.set(0, 0, 3);

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(window.devicePixelRatio);
renderer.xr.enabled = true;
document.body.appendChild(renderer.domElement);

// Lighting
const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambientLight);

const directionalLight = new THREE.DirectionalLight(0xffffff, 1);
directionalLight.position.set(2, 5, 2);
scene.add(directionalLight);

const pointLight = new THREE.PointLight(0xffffff, 1.5, 10);
pointLight.position.set(0, 2, -1.67);
scene.add(pointLight);

// XR Controllers & Hand Tracking
const controllerModelFactory = new XRControllerModelFactory();
const handModelFactory = new XRHandModelFactory();
const hands = [];
const controllers = [];

const handIndex = { left: 0, right: 1 };

for (let i = 0; i < 2; i++) {
  const controller = renderer.xr.getController(i);
  scene.add(controller);
  controllers.push(controller);

  controller.addEventListener('connected', (event) => {
    const handedness = event.data.handedness;
    if (handedness === 'left' || handedness === 'right') {
      handIndex[handedness] = i;
    }
  });

  const grip = renderer.xr.getControllerGrip(i);
  grip.add(controllerModelFactory.createControllerModel(grip));
  scene.add(grip);

  const hand = renderer.xr.getHand(i);
  hand.add(handModelFactory.createHandModel(hand, 'spheres'));
  scene.add(hand);
  hands.push(hand);
}

function getOrderedHands() {
  return [hands[handIndex.left], hands[handIndex.right]];
}
function getOrderedControllers() {
  return [controllers[handIndex.left], controllers[handIndex.right]];
}

// Debug menu (palm-up gesture)
const palmMenu = new PalmMenu(scene);

// Artemis device simulator (FOV limiter + latency sim)
const artemisSim = new ArtemisSimulator(scene);

// VR menu (floating panel in AR space)
const vrGameMenu = new VRGameMenu(scene);

// --- Floating back button (visible during all games) ---
const backBtnCanvas = document.createElement('canvas');
backBtnCanvas.width = 256;
backBtnCanvas.height = 64;
const backBtnCtx = backBtnCanvas.getContext('2d');
backBtnCtx.fillStyle = 'rgba(10, 10, 30, 0.88)';
backBtnCtx.beginPath();
backBtnCtx.roundRect(2, 2, 252, 60, 12);
backBtnCtx.fill();
backBtnCtx.strokeStyle = 'rgba(136, 204, 255, 0.6)';
backBtnCtx.lineWidth = 2;
backBtnCtx.beginPath();
backBtnCtx.roundRect(2, 2, 252, 60, 12);
backBtnCtx.stroke();
backBtnCtx.font = 'bold 30px Arial';
backBtnCtx.textAlign = 'center';
backBtnCtx.textBaseline = 'middle';
backBtnCtx.fillStyle = '#88ccff';
backBtnCtx.fillText('\u2190 Menu', 128, 32);

const backBtnTexture = new THREE.CanvasTexture(backBtnCanvas);
const backBtn = new THREE.Mesh(
  new THREE.PlaneGeometry(0.22, 0.055),
  new THREE.MeshBasicMaterial({ map: backBtnTexture, transparent: true }),
);
backBtn.position.set(-0.35, 1.15, -1.5);
backBtn.visible = false;
scene.add(backBtn);

const _backTmpVec = new THREE.Vector3();
function checkBackBtnPoke(orderedHands) {
  if (!backBtn.visible) return false;
  for (const hand of orderedHands) {
    if (!hand || !hand.joints) continue;
    const tip = hand.joints['index-finger-tip'];
    if (!tip) continue;
    tip.getWorldPosition(_backTmpVec);
    const dx = _backTmpVec.x - backBtn.position.x;
    const dy = _backTmpVec.y - backBtn.position.y;
    const dz = _backTmpVec.z - backBtn.position.z;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) < 0.06) return true;
  }
  return false;
}
let backBtnCooldown = 0;
let _backBtnGazeHit = false;

function showBackBtn() { backBtn.visible = true; backBtnCooldown = 0.8; }
function hideBackBtn() { backBtn.visible = false; }

// --- UI gaze ray (eye tracking → head tracking fallback) ---
const _uiRay = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: -1, valid: false };
let uiControlMode = 'none'; // 'eye', 'head', or 'none'

function extractUIRay(frame, refSpace, session) {
  _uiRay.valid = false;
  if (!frame || !refSpace) return;

  // Try eye gaze first
  if (session) {
    for (const src of session.inputSources) {
      if (src.targetRayMode === 'gaze') {
        const pose = frame.getPose(src.targetRaySpace, refSpace);
        if (pose) {
          const m = pose.transform.matrix;
          _uiRay.ox = m[12]; _uiRay.oy = m[13]; _uiRay.oz = m[14];
          let dx = -m[8], dy = -m[9], dz = -m[10];
          const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (len > 0.001) { dx /= len; dy /= len; dz /= len; }
          _uiRay.dx = dx; _uiRay.dy = dy; _uiRay.dz = dz;
          _uiRay.valid = true;
          if (uiControlMode !== 'eye') {
            uiControlMode = 'eye';
            palmMenu.updateItemLabel(0, 'Ctrl: Eye');
          }
          return;
        }
        break;
      }
    }
  }

  // Fallback: head tracking (viewer pose forward direction)
  const viewerPose = frame.getViewerPose(refSpace);
  if (viewerPose) {
    const m = viewerPose.transform.matrix;
    _uiRay.ox = m[12]; _uiRay.oy = m[13]; _uiRay.oz = m[14];
    let dx = -m[8], dy = -m[9], dz = -m[10];
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len > 0.001) { dx /= len; dy /= len; dz /= len; }
    _uiRay.dx = dx; _uiRay.dy = dy; _uiRay.dz = dz;
    _uiRay.valid = true;
    if (uiControlMode !== 'head') {
      uiControlMode = 'head';
      palmMenu.updateItemLabel(0, 'Ctrl: Head');
    }
  }
}

function checkBackBtnGaze() {
  _backBtnGazeHit = false;
  if (!backBtn.visible || !_uiRay.valid) return;
  // Ray-plane intersection against back button
  const pz = backBtn.position.z;
  if (Math.abs(_uiRay.dz) < 0.001) return;
  const t = (pz - _uiRay.oz) / _uiRay.dz;
  if (t < 0 || t > 10) return;
  const hitX = _uiRay.ox + _uiRay.dx * t;
  const hitY = _uiRay.oy + _uiRay.dy * t;
  const hw = 0.11, hh = 0.0275; // half-width/height of back button
  if (Math.abs(hitX - backBtn.position.x) <= hw && Math.abs(hitY - backBtn.position.y) <= hh) {
    _backBtnGazeHit = true;
  }
}

// Active mode
let eyeTracking = null;
let gazeSlash = null;
let spotTheCat = null;
let findDiff = null;
let gazeTrace = null;
let redLightGreenLight = null;

function setupMenuItems() {
  vrGameMenu.title = 'Hand & Gaze Lab';
  vrGameMenu.clearItems();
  vrGameMenu.addItem('Eye Tracking', () => {
    cleanupMode();
    vrGameMenu.hide();
    eyeTracking = new EyeTracking(scene);
    info.textContent = 'Eye tracking — look at spheres';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Gaze ray + target spheres');
  vrGameMenu.addItem('Gaze Slash', () => {
    cleanupMode();
    vrGameMenu.hide();
    gazeSlash = new GazeSlashGame(scene);
    // Apply current FOV setting
    const fov = artemisSim.getFOVDeg();
    gazeSlash.setFOV(fov ? fov.width : 0, fov ? fov.height : 0);
    info.textContent = 'Gaze Slash — look + pinch to hit targets';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Eye gaze + pinch game');
  vrGameMenu.addItem('Spot the Cat', () => {
    cleanupMode();
    vrGameMenu.hide();
    spotTheCat = new SpotTheCatGame(scene);
    info.textContent = 'Spot the Cat — look + pinch to photograph';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Eye gaze photography game');
  vrGameMenu.addItem('Find the Diff', () => {
    cleanupMode();
    vrGameMenu.hide();
    findDiff = new FindDiffGame(scene);
    info.textContent = 'Find the Differences — look + pinch to select';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Spot differences + gaze select');
  vrGameMenu.addItem('Gaze Trace', () => {
    cleanupMode();
    vrGameMenu.hide();
    gazeTrace = new GazeTraceGame(scene);
    info.textContent = 'Gaze Trace — follow the ball with your eyes';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Eye tracking accuracy game');
  vrGameMenu.addItem('Red Light Green Light', () => {
    cleanupMode();
    vrGameMenu.hide();
    redLightGreenLight = new RedLightGreenLight(scene);
    info.textContent = 'Red Light Green Light — look straight to freeze enemies';
    info.style.display = '';
    showBackBtn();
    buildPalmMenuDev();
  }, 'Squid Game gaze challenge');
}
setupMenuItems();

function cleanupMode() {
  if (eyeTracking) {
    eyeTracking.destroy();
    eyeTracking = null;
  }
  if (gazeSlash) {
    gazeSlash.destroy();
    gazeSlash = null;
  }
  if (spotTheCat) {
    spotTheCat.destroy();
    spotTheCat = null;
  }
  if (findDiff) {
    findDiff.destroy();
    findDiff = null;
  }
  if (gazeTrace) {
    gazeTrace.destroy();
    gazeTrace = null;
  }
  if (redLightGreenLight) {
    redLightGreenLight.destroy();
    redLightGreenLight = null;
  }
  hideBackBtn();
  info.style.display = 'none';
}

function returnToMenu() {
  cleanupMode();
  setupMenuItems();
  vrGameMenu.show();
}

// Controller select events — pinch triggers gaze-hovered UI
for (const controller of controllers) {
  controller.addEventListener('select', () => {
    if (gazeTrace) {
      gazeTrace.onSelect(controller);
    }
    if (spotTheCat) {
      spotTheCat.onSelect();
    }
    vrGameMenu.onSelect();
    // Back button via pinch+gaze
    if (backBtn.visible && backBtnCooldown <= 0 && _backBtnGazeHit) {
      returnToMenu();
    }
  });
}

// Snapshot base scene children count
const baseChildrenCount = scene.children.length;

// AR button — eye-gaze-interaction needed for gaze input source on Quest Pro.
// Pinch/select may be redirected to gaze target — palm menu uses poke (finger
// proximity), so it still works.
const arButton = ARButton.createButton(renderer, {
  requiredFeatures: ['local-floor'],
  optionalFeatures: ['hand-tracking', 'eye-gaze-interaction'],
});
document.body.appendChild(arButton);

// Initialize dev palm menu
buildPalmMenuDev();

// HTML elements
const splash = document.getElementById('splash');
const info = document.getElementById('info');

// --- Dev palm menu ---

function buildPalmMenuDev() {
  palmMenu.clearItems();
  const modeLabel = uiControlMode === 'eye' ? 'Eye' : uiControlMode === 'head' ? 'Head' : '...';
  palmMenu.addItem(`Ctrl: ${modeLabel}`, () => {});
  palmMenu.addItem(`FOV: ${artemisSim.fovLabel}`, () => {
    artemisSim.toggleFOV();
    // Propagate FOV to active game
    if (gazeSlash && gazeSlash.setFOV) {
      const fov = artemisSim.getFOVDeg();
      gazeSlash.setFOV(fov ? fov.width : 0, fov ? fov.height : 0);
    }
    buildPalmMenuDev();
  });
  palmMenu.addItem(`Lag: ${artemisSim.latencyMs}ms`, () => {
    if (palmMenu.subPanel.visible) {
      palmMenu.clearSubMenu();
    } else {
      palmMenu.showSubMenu([
        { label: '+25ms', callback: () => {
          artemisSim.incrementLatency();
          palmMenu.updateItemLabel(2, `Lag: ${artemisSim.latencyMs}ms`);
        }},
        { label: '-25ms', callback: () => {
          artemisSim.decrementLatency();
          palmMenu.updateItemLabel(2, `Lag: ${artemisSim.latencyMs}ms`);
        }},
      ]);
    }
  });
  if (gazeSlash) {
    palmMenu.addItem('Easy', () => gazeSlash.setDifficulty(0));
    palmMenu.addItem('Medium', () => gazeSlash.setDifficulty(1));
    palmMenu.addItem('Hard', () => gazeSlash.setDifficulty(2));
  }
  if (gazeTrace) {
    palmMenu.addItem('Easy', () => gazeTrace.selectMode(0));
    palmMenu.addItem('Medium', () => gazeTrace.selectMode(1));
    palmMenu.addItem('Hard', () => gazeTrace.selectMode(2));
  }
  palmMenu.addItem('Menu', () => returnToMenu());
}

// --- XR session events ---

let showMenuNextFrame = false;

renderer.xr.addEventListener('sessionstart', () => {
  scene.background = null;
  if (splash) splash.style.display = 'none';
  showMenuNextFrame = true;
});

renderer.xr.addEventListener('sessionend', () => {
  scene.background = new THREE.Color(0x1a1a2e);
  cleanupMode();
  vrGameMenu.hide();
  setupMenuItems();
  if (splash) splash.style.display = '';
});

// Handle window resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Animation loop
const clock = new THREE.Clock();

renderer.setAnimationLoop((time, frame) => {
  const dt = clock.getDelta();

  if (showMenuNextFrame) {
    vrGameMenu.show();
    showMenuNextFrame = false;
  }

  const orderedHands = getOrderedHands();
  const orderedControllers = getOrderedControllers();

  // Buffer hand data for latency simulation
  artemisSim.bufferHands(orderedHands);

  // Eye tracking update — needs XR frame and reference space
  if (eyeTracking && frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    eyeTracking.update(dt, frame, refSpace, session);
  }

  // Gaze Slash game update — needs XR frame, hands, and reference space
  if (gazeSlash && frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    gazeSlash.update(dt, orderedHands, frame, refSpace, session);
  }

  // Spot the Cat update — needs XR frame, hands, and reference space
  if (spotTheCat && frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    spotTheCat.update(dt, orderedHands, frame, refSpace, session);
  }

  // Find the Differences update — needs XR frame, hands, and reference space
  if (findDiff && frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    findDiff.update(dt, orderedHands, frame, refSpace, session);
  }

  // Gaze Trace update — needs XR frame, hands, controllers, and reference space
  if (gazeTrace) {
    const session = frame ? renderer.xr.getSession() : null;
    const refSpace = frame ? renderer.xr.getReferenceSpace() : null;
    gazeTrace.update(dt, orderedHands, orderedControllers, frame, refSpace, session);
  }

  // Red Light Green Light update — needs XR frame and reference space
  if (redLightGreenLight && frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    redLightGreenLight.update(dt, getOrderedHands(), frame, refSpace, session);
  }

  // Extract UI gaze/head ray for menu + back button interaction
  if (frame) {
    const session = renderer.xr.getSession();
    const refSpace = renderer.xr.getReferenceSpace();
    extractUIRay(frame, refSpace, session);
  }

  // Pass gaze ray to menu for hover detection
  if (_uiRay.valid) {
    vrGameMenu.setGazeRay(_uiRay.ox, _uiRay.oy, _uiRay.oz, _uiRay.dx, _uiRay.dy, _uiRay.dz);
  }

  // VR menu interaction (only when no mode is active)
  if (!eyeTracking && !gazeSlash && !spotTheCat && !findDiff && !gazeTrace && !redLightGreenLight) {
    vrGameMenu.update(dt, orderedHands);
  }

  // Back button — poke or gaze+pinch detection
  if (backBtnCooldown > 0) backBtnCooldown -= dt;
  checkBackBtnGaze();
  if (backBtn.visible && backBtnCooldown <= 0 && checkBackBtnPoke(orderedHands)) {
    returnToMenu();
  }

  // Palm menu uses real hands
  palmMenu.update(dt, orderedHands);

  // Update FOV mask to follow headset
  artemisSim.updateFOVPosition(renderer);

  renderer.render(scene, camera);
});
