import * as THREE from 'three';

// --- FOV Limiter Constants (matches ArtemisSimulation) ---
const VIEW_DIST = 1.0; // meters from eye to mask plane
const DEG2RAD = Math.PI / 180;
const FOV_WIDTH_DEG = 46; // ArtemisSimulation default
const FOV_HEIGHT_DEG = 38;
const CORNER_FACET_DEG = 3;
const GAZE_OFFSET_V_DEG = -6; // vertical gaze offset (negative = down)
const MASK_SCALE = 5;

// --- Latency Simulator Constants ---
const DEFAULT_LATENCY_MS = 0;
const LATENCY_STEP = 25;
const LATENCY_MIN = 0;
const LATENCY_MAX = 300;
const MAX_BUFFER_FRAMES = 600; // ~8s at 72fps

// All 25 WebXR hand joint names — explicit list since for-in may not enumerate XRHand joints
const JOINT_NAMES = [
  'wrist',
  'thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip',
  'index-finger-metacarpal', 'index-finger-phalanx-proximal', 'index-finger-phalanx-intermediate', 'index-finger-phalanx-distal', 'index-finger-tip',
  'middle-finger-metacarpal', 'middle-finger-phalanx-proximal', 'middle-finger-phalanx-intermediate', 'middle-finger-phalanx-distal', 'middle-finger-tip',
  'ring-finger-metacarpal', 'ring-finger-phalanx-proximal', 'ring-finger-phalanx-intermediate', 'ring-finger-phalanx-distal', 'ring-finger-tip',
  'pinky-finger-metacarpal', 'pinky-finger-phalanx-proximal', 'pinky-finger-phalanx-intermediate', 'pinky-finger-phalanx-distal', 'pinky-finger-tip',
];

/**
 * ArtemisSimulator — FOV limiter and hand-tracking latency simulator.
 *
 * FOV Limiter: inverted mesh with octagonal hole (matches ArtemisSimulation).
 * Latency Simulator: ring buffer that delays hand joint positions by N ms.
 */
export class ArtemisSimulator {
  constructor(scene) {
    this.scene = scene;
    this.fovEnabled = true;
    this.latencyMs = DEFAULT_LATENCY_MS;

    // FOV mask
    this._createFOVMask();

    // Latency ring buffer (pre-allocated slots)
    this._buffer = new Array(MAX_BUFFER_FRAMES);
    this._writeIdx = 0;
    this._count = 0;

    // Proxy hand objects returned when latency is active
    this._proxyHands = [{ joints: {} }, { joints: {} }];

    // Temp vectors for FOV positioning
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._forward = new THREE.Vector3();
  }

  // --- FOV Limiter ---

  _createFOVMask() {
    // Custom blending: where the mask renders, multiply destination by zero
    // → clears to rgba(0,0,0,0) → transparent → shows passthrough in AR.
    // Renders LAST (renderOrder 9999) so it erases virtual content outside FOV.
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.ZeroFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.ZeroFactor,
      depthTest: false,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    this._fovMask = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this._fovMask.renderOrder = 9999; // render after all scene objects
    this._fovMask.visible = true;
    this._fovMask.frustumCulled = false;
    this.scene.add(this._fovMask);

    // Build mesh once (single FOV config)
    this._buildFOVMesh();
  }

  /** Build inverted mesh: outer quad with octagonal hole (matches ArtemisSimulation). */
  _buildFOVMesh() {
    const halfW = Math.tan((FOV_WIDTH_DEG / 2) * DEG2RAD) * VIEW_DIST;
    const halfH = Math.tan((FOV_HEIGHT_DEG / 2) * DEG2RAD) * VIEW_DIST;
    const facet = Math.tan(CORNER_FACET_DEG * DEG2RAD) * VIEW_DIST;
    const gazeOffsetY = Math.tan(GAZE_OFFSET_V_DEG * DEG2RAD) * VIEW_DIST;
    const outerHalfW = halfW * MASK_SCALE;
    const outerHalfH = halfH * MASK_SCALE;

    // 4 outer corners + 8 inner octagonal vertices = 12 verts
    // Inner verts offset by gazeOffsetY to match ArtemisSimulation gaze offset
    const verts = new Float32Array([
      // Outer quad (0-3) — large enough to cover full view
      -outerHalfW, -outerHalfH, 0,
       outerHalfW, -outerHalfH, 0,
       outerHalfW,  outerHalfH, 0,
      -outerHalfW,  outerHalfH, 0,
      // Inner octagon (4-11) with gaze offset
      -halfW + facet, -halfH + gazeOffsetY, 0,
       halfW - facet, -halfH + gazeOffsetY, 0,
       halfW, -halfH + facet + gazeOffsetY, 0,
       halfW,  halfH - facet + gazeOffsetY, 0,
       halfW - facet,  halfH + gazeOffsetY, 0,
      -halfW + facet,  halfH + gazeOffsetY, 0,
      -halfW,  halfH - facet + gazeOffsetY, 0,
      -halfW, -halfH + facet + gazeOffsetY, 0,
    ]);

    const indices = new Uint16Array([
      0, 4, 11,  0, 1, 4,  1, 5, 4,  1, 6, 5,
      1, 2, 6,   2, 7, 6,  2, 8, 7,  2, 3, 8,
      3, 9, 8,   3, 10, 9, 3, 0, 10, 0, 11, 10,
    ]);

    const geom = this._fovMask.geometry;
    geom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
    geom.computeVertexNormals();
  }

  /** Toggle FOV limiter ON/OFF. Single preset: 46×38° (ArtemisSimulation). */
  toggleFOV() {
    this.fovEnabled = !this.fovEnabled;
    this._fovMask.visible = this.fovEnabled;
  }

  /** Return current FOV in degrees, or null if FOV limiting is off. */
  getFOVDeg() {
    if (!this.fovEnabled) return null;
    return { width: FOV_WIDTH_DEG, height: FOV_HEIGHT_DEG };
  }

  /** Display label for the current FOV state. */
  get fovLabel() {
    return this.fovEnabled ? '46×38°' : 'OFF';
  }

  /** Position the FOV mask in front of the XR camera each frame. */
  updateFOVPosition(renderer) {
    if (!this.fovEnabled) return;
    if (!renderer.xr.isPresenting) return;

    const xrCam = renderer.xr.getCamera();
    xrCam.getWorldPosition(this._tmpPos);
    xrCam.getWorldQuaternion(this._tmpQuat);

    this._forward.set(0, 0, -VIEW_DIST);
    this._forward.applyQuaternion(this._tmpQuat);

    this._fovMask.position.copy(this._tmpPos).add(this._forward);
    this._fovMask.quaternion.copy(this._tmpQuat);
  }

  // --- Latency Simulator ---

  incrementLatency() {
    this.latencyMs = Math.min(LATENCY_MAX, this.latencyMs + LATENCY_STEP);
  }

  decrementLatency() {
    this.latencyMs = Math.max(LATENCY_MIN, this.latencyMs - LATENCY_STEP);
  }

  /** Record current hand joint positions into the ring buffer. */
  bufferHands(hands) {
    const now = performance.now();
    const frame = { time: now, joints: [{}, {}] };

    for (let h = 0; h < 2; h++) {
      const hand = hands[h];
      if (!hand || !hand.joints) continue;
      for (const name of JOINT_NAMES) {
        const joint = hand.joints[name];
        if (joint && joint.getWorldPosition) {
          const pos = new THREE.Vector3();
          joint.getWorldPosition(pos);
          frame.joints[h][name] = pos;
        }
      }
    }

    this._buffer[this._writeIdx] = frame;
    this._writeIdx = (this._writeIdx + 1) % MAX_BUFFER_FRAMES;
    if (this._count < MAX_BUFFER_FRAMES) this._count++;
  }

  /** Return proxy hand objects with delayed joint positions. */
  getDelayedHands(hands) {
    if (this.latencyMs <= 0 || this._count === 0) return hands;

    const targetTime = performance.now() - this.latencyMs;

    // Search from newest to oldest for the first frame at or before targetTime
    let frame = this._buffer[(this._writeIdx - this._count + MAX_BUFFER_FRAMES) % MAX_BUFFER_FRAMES];
    for (let i = 0; i < this._count; i++) {
      const idx = (this._writeIdx - 1 - i + MAX_BUFFER_FRAMES) % MAX_BUFFER_FRAMES;
      if (this._buffer[idx].time <= targetTime) {
        frame = this._buffer[idx];
        break;
      }
    }

    // Build proxy hands with delayed positions
    for (let h = 0; h < 2; h++) {
      const storedJoints = frame.joints[h];
      const proxyJoints = this._proxyHands[h].joints;

      for (const name in storedJoints) {
        if (!proxyJoints[name]) {
          const pos = storedJoints[name];
          proxyJoints[name] = {
            _pos: pos,
            getWorldPosition(target) { return target.copy(this._pos); },
          };
        } else {
          proxyJoints[name]._pos = storedJoints[name];
        }
      }
    }

    return this._proxyHands;
  }

  // --- Cleanup ---

  destroy() {
    if (this._fovMask) {
      this.scene.remove(this._fovMask);
    }
    this._buffer = [];
    this._count = 0;
    this._writeIdx = 0;
  }
}
