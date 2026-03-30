import * as THREE from 'three';

// --- Constants ---

const PATH_Z = -1.5;
const PATH_Y = 0.0;
const BALL_RADIUS = 0.04;
const HIT_RADIUS = 0.10;
const CLOSE_RADIUS = 0.05;
const SAMPLE_INTERVAL = 0.05;
const COUNTDOWN_SECS = 3;
const GO_DURATION = 0.6;
const PATH_SEGMENTS = 200;
const TRAIL_MAX = 500;
const PINCH_THRESHOLD = 0.04;

// Selector panel
const PANEL_W = 0.5;
const ROW_H = 0.14;
const CANVAS_W = 512;
const ROW_PX = 140;
const POKE_R = 0.06;
const POKE_CD = 0.8;

const STATE = { SELECT: 0, COUNTDOWN: 1, PLAYING: 2, RESULTS: 3 };

const DIFFS = [
  { key: 'easy',   label: 'Easy',   desc: 'Gentle curves',   duration: 10.9, color: '#44ff66', hex: 0x44ff66 },
  { key: 'medium', label: 'Medium', desc: 'Curves & a loop', duration: 15, color: '#ffaa44', hex: 0xffaa44 },
  { key: 'hard',   label: 'Hard',   desc: 'Zigzag & loops',  duration: 14.7, color: '#ff4466', hex: 0xff4466 },
];

// --- Path definitions ---

function makePath(key) {
  const y = PATH_Y;
  const z = PATH_Z;
  let pts;
  switch (key) {
    case 'easy':
      pts = [
        [-0.6, y - 0.1, z], [-0.3, y + 0.25, z], [0, y - 0.15, z],
        [0.3, y + 0.25, z], [0.6, y - 0.1, z],
      ];
      break;
    case 'medium':
      pts = [
        [-0.7, y, z], [-0.45, y + 0.3, z], [-0.15, y - 0.2, z],
        [0.05, y + 0.15, z],
        [0.15, y + 0.35, z], [0.3, y + 0.2, z], [0.2, y, z], [0.05, y + 0.1, z],
        [0.3, y - 0.25, z], [0.55, y + 0.15, z], [0.7, y, z],
      ];
      break;
    case 'hard':
      pts = [
        [-0.7, y, z], [-0.5, y + 0.35, z], [-0.25, y - 0.3, z], [-0.05, y + 0.35, z],
        [0.1, y + 0.4, z], [0.22, y + 0.2, z], [0.08, y + 0.02, z], [-0.04, y + 0.2, z],
        [0.15, y - 0.3, z], [0.35, y + 0.3, z],
        [0.48, y + 0.4, z], [0.58, y + 0.2, z], [0.48, y + 0.02, z], [0.38, y + 0.2, z],
        [0.55, y - 0.15, z], [0.7, y + 0.1, z],
      ];
      break;
    default:
      return makePath('easy');
  }
  return new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], p[1], p[2])));
}

function getGrade(pct) {
  if (pct >= 95) return { letter: 'S', msg: 'PERFECT TRACE!', color: '#ffdd00' };
  if (pct >= 85) return { letter: 'A', msg: 'EXCELLENT!', color: '#44ff66' };
  if (pct >= 70) return { letter: 'B', msg: 'GREAT JOB!', color: '#44ccff' };
  if (pct >= 55) return { letter: 'C', msg: 'GOOD EFFORT!', color: '#ffaa44' };
  if (pct >= 40) return { letter: 'D', msg: 'KEEP PRACTICING!', color: '#ff8844' };
  return { letter: 'F', msg: 'TRY AGAIN!', color: '#ff4444' };
}

// --- GazeTraceGame ---

export class GazeTraceGame {
  constructor(scene) {
    this.scene = scene;
    this.state = STATE.SELECT;
    this.diffIndex = -1;
    this.stateTimer = 0;
    this._objects = [];

    // Gaze
    this.gazeOrigin = new THREE.Vector3();
    this.gazeDir = new THREE.Vector3(0, 0, -1);
    this.hasGaze = false;
    this.gazeOnPath = new THREE.Vector3();
    this._gazeValid = false;
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();

    // Pinch
    this.isPinching = false;
    this.wasPinching = false;

    // Path
    this.curve = null;
    this.pathDuration = 12;
    this.pathT = 0;
    this.ballPos = new THREE.Vector3();

    // Accuracy
    this.sampleTimer = 0;
    this.onTargetCount = 0;
    this.closeCount = 0;
    this.totalSamples = 0;
    this.onTargetNow = false;
    this._glowAmount = 0;
    this._sbTimer = 0; // scoreboard redraw throttle

    // --- Scene objects ---

    this._buildSelector();
    this._buildBall();
    this._buildGazeCursor();
    this._buildTether();
    this._buildTrails();
    this._buildScoreboard();
    this._buildAmbientSparkles();
  }

  // ========================
  // Construction helpers
  // ========================

  _buildSelector() {
    this._selCanvas = document.createElement('canvas');
    this._selCanvas.width = CANVAS_W;
    this._selCanvas.height = ROW_PX * 4;
    this._selCtx = this._selCanvas.getContext('2d');
    this._selTexture = new THREE.CanvasTexture(this._selCanvas);
    this._selPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_W, ROW_H * 4),
      new THREE.MeshStandardMaterial({ map: this._selTexture, transparent: true, opacity: 0.95 }),
    );
    this._selPanel.position.set(0, -0.1, -1.2);
    this._selPanel.visible = true;
    this.scene.add(this._selPanel);
    this._objects.push(this._selPanel);
    this._selHover = -1;
    this._selPrevHover = -1;
    this._pokeCooldown = POKE_CD;
    this._drawSelector(-1);
  }

  _buildBall() {
    this.ball = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS, 24, 24),
      new THREE.MeshStandardMaterial({ color: 0x44aaff, emissive: 0x44aaff, emissiveIntensity: 0.5 }),
    );
    this.ball.visible = false;
    this.scene.add(this.ball);
    this._objects.push(this.ball);

    this.ballGlow = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_RADIUS * 2.5, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x44ffaa, transparent: true, opacity: 0, side: THREE.BackSide }),
    );
    this.ballGlow.visible = false;
    this.scene.add(this.ballGlow);
    this._objects.push(this.ballGlow);
  }

  _buildGazeCursor() {
    this.gazeCursor = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffff00 }),
    );
    this.gazeCursor.visible = false;
    this.scene.add(this.gazeCursor);
    this._objects.push(this.gazeCursor);

    const crossMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    this.crossH = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.004, 0.004), crossMat);
    this.crossV = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.08, 0.004), crossMat);
    this.crossH.visible = false;
    this.crossV.visible = false;
    this.scene.add(this.crossH);
    this.scene.add(this.crossV);
    this._objects.push(this.crossH, this.crossV);
  }

  _buildTether() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(6), 3));
    this.tether = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: 0x00ff88, transparent: true, opacity: 0.5,
    }));
    this.tether.visible = false;
    this.scene.add(this.tether);
    this._objects.push(this.tether);
  }

  _buildTrails() {
    // Accuracy trail (colored path behind ball)
    this._trailPosArr = new Float32Array(TRAIL_MAX * 3);
    this._trailColArr = new Float32Array(TRAIL_MAX * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(this._trailPosArr, 3));
    trailGeo.setAttribute('color', new THREE.Float32BufferAttribute(this._trailColArr, 3));
    trailGeo.setDrawRange(0, 0);
    this.trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ vertexColors: true }));
    this.trailLine.visible = false;
    this.scene.add(this.trailLine);
    this._objects.push(this.trailLine);
    this._trailCount = 0;

    // Gaze trail (where eyes actually went)
    this._gazeTrailPosArr = new Float32Array(TRAIL_MAX * 3);
    const gazeGeo = new THREE.BufferGeometry();
    gazeGeo.setAttribute('position', new THREE.Float32BufferAttribute(this._gazeTrailPosArr, 3));
    gazeGeo.setDrawRange(0, 0);
    this.gazeTrailLine = new THREE.Line(gazeGeo, new THREE.LineBasicMaterial({
      color: 0xffff44, transparent: true, opacity: 0.35,
    }));
    this.gazeTrailLine.visible = false;
    this.scene.add(this.gazeTrailLine);
    this._objects.push(this.gazeTrailLine);

    this.pathLine = null;
    this._pathMarkers = []; // start/end + direction dots
  }

  _buildScoreboard() {
    this._sbCanvas = document.createElement('canvas');
    this._sbCanvas.width = 512;
    this._sbCanvas.height = 256;
    this._sbCtx = this._sbCanvas.getContext('2d');
    this._sbTexture = new THREE.CanvasTexture(this._sbCanvas);
    this.scoreboard = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: this._sbTexture, transparent: true }),
    );
    this.scoreboard.scale.set(0.8, 0.4, 1);
    this.scoreboard.position.set(0, PATH_Y + 0.55, PATH_Z);
    this.scoreboard.visible = false;
    this.scene.add(this.scoreboard);
    this._objects.push(this.scoreboard);
  }

  _buildAmbientSparkles() {
    const count = 30;
    const posArr = new Float32Array(count * 3);
    const colArr = new Float32Array(count * 3);
    this._sparkleData = [];

    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 2.0;
      const y = PATH_Y + (Math.random() - 0.5) * 1.0;
      const z = PATH_Z + (Math.random() - 0.5) * 0.5;
      posArr[i * 3] = x;
      posArr[i * 3 + 1] = y;
      posArr[i * 3 + 2] = z;
      colArr[i * 3] = 0.4 + Math.random() * 0.4;
      colArr[i * 3 + 1] = 0.6 + Math.random() * 0.3;
      colArr[i * 3 + 2] = 0.8 + Math.random() * 0.2;
      this._sparkleData.push({
        baseX: x, baseY: y, speed: 0.02 + Math.random() * 0.04,
        phase: Math.random() * Math.PI * 2,
      });
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.Float32BufferAttribute(posArr, 3);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3));

    this._sparklePoints = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.012, sizeAttenuation: true, vertexColors: true,
      transparent: true, opacity: 0.35,
    }));
    this.scene.add(this._sparklePoints);
    this._objects.push(this._sparklePoints);
    this._sparklePosAttr = posAttr;
    this._sparkleTime = 0;
  }

  _updateSparkles(dt) {
    this._sparkleTime += dt;
    for (let i = 0; i < this._sparkleData.length; i++) {
      const d = this._sparkleData[i];
      const x = d.baseX + Math.sin(this._sparkleTime * 0.8 + d.phase) * 0.06;
      let y = this._sparklePosAttr.getY(i) + d.speed * dt;
      if (y > PATH_Y + 0.6) y = PATH_Y - 0.5;
      this._sparklePosAttr.setXY(i, x, y);
    }
    this._sparklePosAttr.needsUpdate = true;
  }

  // ========================
  // Selector panel
  // ========================

  _drawSelector(hovered) {
    const ctx = this._selCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, CANVAS_W, ROW_PX * 4);

    // Title
    ctx.fillStyle = 'rgba(10, 10, 30, 0.92)';
    ctx.fillRect(4, 4, CANVAS_W - 8, ROW_PX - 8);
    ctx.font = 'bold 48px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#88ccff';
    ctx.fillText('Gaze Trace', CANVAS_W / 2, ROW_PX / 2);

    for (let i = 0; i < 3; i++) {
      const diff = DIFFS[i];
      const y = (i + 1) * ROW_PX;

      ctx.fillStyle = i === hovered ? 'rgba(80, 160, 255, 0.85)' : 'rgba(20, 20, 40, 0.85)';
      ctx.fillRect(4, y + 4, CANVAS_W - 8, ROW_PX - 8);

      ctx.strokeStyle = i === hovered ? '#88ccff' : 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, y + 4, CANVAS_W - 8, ROW_PX - 8);

      // Color indicator bar
      ctx.fillStyle = diff.color;
      ctx.fillRect(16, y + 20, 8, ROW_PX - 40);

      ctx.font = 'bold 36px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(diff.label, CANVAS_W / 2, y + ROW_PX * 0.38);

      ctx.font = '20px Arial';
      ctx.fillStyle = '#aaccee';
      ctx.fillText(diff.desc, CANVAS_W / 2, y + ROW_PX * 0.7);
    }

    if (this._selTexture) this._selTexture.needsUpdate = true;
  }

  _checkPoke(hands) {
    if (!hands) return -1;
    for (const hand of hands) {
      if (!hand || !hand.joints) continue;
      const tip = hand.joints['index-finger-tip'];
      if (!tip) continue;
      tip.getWorldPosition(this._tmpVec);

      const panelH = ROW_H * 4;
      for (let i = 0; i < 3; i++) {
        const localY = panelH / 2 - (i + 1 + 0.5) * ROW_H;
        const bx = this._selPanel.position.x;
        const by = this._selPanel.position.y + localY;
        const bz = this._selPanel.position.z;
        const dx = this._tmpVec.x - bx;
        const dy = this._tmpVec.y - by;
        const dz = this._tmpVec.z - bz;
        if (Math.sqrt(dx * dx + dy * dy + dz * dz) < POKE_R) return i;
      }
    }
    return -1;
  }

  _hitTestRay(ox, oy, oz, dx, dy, dz) {
    const panelZ = this._selPanel.position.z;
    if (Math.abs(dz) < 0.001) return -1;
    const t = (panelZ - oz) / dz;
    if (t < 0 || t > 10) return -1;
    const hitX = ox + dx * t;
    const hitY = oy + dy * t;
    const panelH = ROW_H * 4;
    if (Math.abs(hitX - this._selPanel.position.x) > PANEL_W / 2) return -1;
    if (Math.abs(hitY - this._selPanel.position.y) > panelH / 2) return -1;
    const localY = hitY - this._selPanel.position.y;
    const row = Math.floor((panelH / 2 - localY) / ROW_H);
    const idx = row - 1;
    return (idx >= 0 && idx < 3) ? idx : -1;
  }

  _checkControllerRay(controllers) {
    if (!controllers) return -1;
    for (const c of controllers) {
      if (!c || !c.matrixWorld) continue;
      const e = c.matrixWorld.elements;
      const ox = e[12], oy = e[13], oz = e[14];
      const rzx = e[8], rzy = e[9], rzz = e[10];
      const len = Math.sqrt(rzx * rzx + rzy * rzy + rzz * rzz);
      if (len < 0.001) continue;
      const idx = this._hitTestRay(ox, oy, oz, -rzx / len, -rzy / len, -rzz / len);
      if (idx >= 0) return idx;
    }
    return -1;
  }

  _checkHandPointingRay(hands) {
    if (!hands) return -1;
    for (const hand of hands) {
      if (!hand || !hand.joints) continue;
      const wrist = hand.joints['wrist'];
      const indexTip = hand.joints['index-finger-tip'];
      if (!wrist || !indexTip) continue;

      wrist.getWorldPosition(this._tmpVec);
      indexTip.getWorldPosition(this._tmpVec2);

      let dx = this._tmpVec2.x - this._tmpVec.x;
      let dy = this._tmpVec2.y - this._tmpVec.y;
      let dz = this._tmpVec2.z - this._tmpVec.z;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (len < 0.001) continue;
      dx /= len; dy /= len; dz /= len;

      const idx = this._hitTestRay(
        this._tmpVec2.x, this._tmpVec2.y, this._tmpVec2.z,
        dx, dy, dz,
      );
      if (idx >= 0) return idx;
    }
    return -1;
  }

  onSelect(controller) {
    if (this.state !== STATE.SELECT || this._pokeCooldown > 0) return;
    if (!controller || !controller.matrixWorld) return;
    const e = controller.matrixWorld.elements;
    const ox = e[12], oy = e[13], oz = e[14];
    const rzx = e[8], rzy = e[9], rzz = e[10];
    const len = Math.sqrt(rzx * rzx + rzy * rzy + rzz * rzz);
    if (len < 0.001) return;
    const idx = this._hitTestRay(ox, oy, oz, -rzx / len, -rzy / len, -rzz / len);
    if (idx >= 0) this._selectDifficulty(idx);
  }

  _selectDifficulty(idx) {
    this.diffIndex = idx;
    this._selPanel.visible = false;
    this._startRound(DIFFS[idx]);
  }

  // ========================
  // Round setup
  // ========================

  _startRound(diff) {
    this.curve = makePath(diff.key);
    this.pathDuration = diff.duration;
    this.pathT = 0;

    this.sampleTimer = 0;
    this.onTargetCount = 0;
    this.closeCount = 0;
    this.totalSamples = 0;
    this.onTargetNow = false;
    this._glowAmount = 0;
    this._sbTimer = 0;
    this._trailCount = 0;

    // Clean up previous path objects
    if (this.pathLine) {
      this.scene.remove(this.pathLine);
      const idx = this._objects.indexOf(this.pathLine);
      if (idx >= 0) this._objects.splice(idx, 1);
    }
    for (const m of this._pathMarkers) {
      this.scene.remove(m);
      const idx = this._objects.indexOf(m);
      if (idx >= 0) this._objects.splice(idx, 1);
    }
    this._pathMarkers = [];

    // Path tube (visible rail to follow)
    const tubeGeo = new THREE.TubeGeometry(this.curve, PATH_SEGMENTS, 0.008, 6, false);
    this.pathLine = new THREE.Mesh(tubeGeo, new THREE.MeshStandardMaterial({
      color: 0x335577, emissive: 0x335577, emissiveIntensity: 0.3,
      transparent: true, opacity: 0.5,
    }));
    this.scene.add(this.pathLine);
    this._objects.push(this.pathLine);

    // Start marker (green ring)
    const startPos = this.curve.getPointAt(0);
    const startMarker = new THREE.Mesh(
      new THREE.TorusGeometry(BALL_RADIUS * 1.8, 0.008, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x44ff66 }),
    );
    startMarker.position.copy(startPos);
    this.scene.add(startMarker);
    this._objects.push(startMarker);
    this._pathMarkers.push(startMarker);

    // End marker (red ring)
    const endPos = this.curve.getPointAt(1);
    const endMarker = new THREE.Mesh(
      new THREE.TorusGeometry(BALL_RADIUS * 1.8, 0.008, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xff4466 }),
    );
    endMarker.position.copy(endPos);
    this.scene.add(endMarker);
    this._objects.push(endMarker);
    this._pathMarkers.push(endMarker);

    // Direction dots along path (every ~10% of path length)
    const dotGeo = new THREE.SphereGeometry(0.012, 8, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0x556688, transparent: true, opacity: 0.5 });
    for (let t = 0.1; t < 1.0; t += 0.1) {
      const p = this.curve.getPointAt(t);
      const dot = new THREE.Mesh(dotGeo, dotMat);
      dot.position.copy(p);
      this.scene.add(dot);
      this._objects.push(dot);
      this._pathMarkers.push(dot);
    }

    // Reset trails
    this.trailLine.geometry.setDrawRange(0, 0);
    this.trailLine.visible = true;
    this.gazeTrailLine.geometry.setDrawRange(0, 0);
    this.gazeTrailLine.visible = true;

    // Ball at start
    this.curve.getPointAt(0, this.ballPos);
    this.ball.position.copy(this.ballPos);
    this.ball.visible = true;
    this.ball.material.color.setHex(diff.hex);
    this.ball.material.emissive.setHex(diff.hex);
    this.ball.scale.setScalar(1);
    this.ballGlow.position.copy(this.ballPos);
    this.ballGlow.material.color.setHex(diff.hex);
    this.ballGlow.visible = true;
    this.ballGlow.material.opacity = 0;

    this.state = STATE.COUNTDOWN;
    this.stateTimer = 0;
    this.scoreboard.visible = true;
    this._updateScoreboard();
  }

  // ========================
  // Gaze & pinch extraction
  // ========================

  _extractGaze(frame, refSpace, session) {
    this.hasGaze = false;
    if (!frame || !refSpace || !session) return;
    for (const src of session.inputSources) {
      if (src.targetRayMode === 'gaze') {
        const pose = frame.getPose(src.targetRaySpace, refSpace);
        if (pose) {
          this.hasGaze = true;
          const m = pose.transform.matrix;
          this.gazeOrigin.set(m[12], m[13], m[14]);
          let gdx = -m[8], gdy = -m[9], gdz = -m[10];
          const len = Math.sqrt(gdx * gdx + gdy * gdy + gdz * gdz);
          if (len > 0.001) { gdx /= len; gdy /= len; gdz /= len; }
          this.gazeDir.set(gdx, gdy, gdz);
        }
        break;
      }
    }
  }

  _projectGazeOnPlane() {
    if (!this.hasGaze || Math.abs(this.gazeDir.z) < 0.001) {
      this._gazeValid = false;
      return;
    }
    const t = (PATH_Z - this.gazeOrigin.z) / this.gazeDir.z;
    if (t <= 0) { this._gazeValid = false; return; }
    this.gazeOnPath.set(
      this.gazeOrigin.x + this.gazeDir.x * t,
      this.gazeOrigin.y + this.gazeDir.y * t,
      PATH_Z,
    );
    this._gazeValid = true;
  }

  _detectPinch(hands) {
    if (!hands) return false;
    for (const hand of hands) {
      if (!hand || !hand.joints) continue;
      const t = hand.joints['thumb-tip'];
      const i = hand.joints['index-finger-tip'];
      if (!t || !i) continue;
      t.getWorldPosition(this._tmpVec);
      i.getWorldPosition(this._tmpVec2);
      if (this._tmpVec.distanceTo(this._tmpVec2) < PINCH_THRESHOLD) return true;
    }
    return false;
  }

  // ========================
  // Scoreboard
  // ========================

  _roundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  _updateScoreboard() {
    const ctx = this._sbCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 256);

    // Background
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(10, 5, 20, 0.75)');
    grad.addColorStop(1, 'rgba(20, 10, 35, 0.75)');
    ctx.fillStyle = grad;
    this._roundedRect(ctx, 8, 8, 496, 240, 16);
    ctx.fill();

    // Border
    const bc = this.onTargetNow ? '68, 255, 136' : '100, 140, 180';
    for (let g = 3; g >= 0; g--) {
      ctx.strokeStyle = `rgba(${bc}, ${0.05 + g * 0.06})`;
      ctx.lineWidth = 2 + g * 3;
      this._roundedRect(ctx, 8 - g, 8 - g, 496 + g * 2, 240 + g * 2, 16 + g);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const diff = this.diffIndex >= 0 ? DIFFS[this.diffIndex] : null;

    if (this.state === STATE.COUNTDOWN) {
      ctx.font = 'bold 30px Arial';
      ctx.fillStyle = diff ? diff.color : '#88ccff';
      ctx.fillText(diff ? diff.label : 'Gaze Trace', 256, 55);

      ctx.shadowColor = '#ffaa00';
      ctx.shadowBlur = 15;
      ctx.font = 'bold 72px Arial';
      ctx.fillStyle = '#ffffff';
      const cd = Math.ceil(COUNTDOWN_SECS - this.stateTimer);
      ctx.fillText(cd > 0 ? `${cd}` : 'GO!', 256, 140);
      ctx.shadowBlur = 0;

      ctx.font = '22px Arial';
      ctx.fillStyle = '#aaccee';
      ctx.fillText('Follow the ball with your eyes', 256, 215);

    } else if (this.state === STATE.PLAYING) {
      ctx.font = 'bold 26px Arial';
      ctx.fillStyle = diff ? diff.color : '#88ccff';
      ctx.fillText(`Gaze Trace - ${diff ? diff.label : ''}`, 256, 36);

      const pct = this.totalSamples > 0
        ? Math.round(this.onTargetCount / this.totalSamples * 100) : 100;
      ctx.font = 'bold 52px Arial';
      ctx.fillStyle = this.onTargetNow ? '#44ff88' : '#ffffff';
      ctx.shadowColor = this.onTargetNow ? '#44ff88' : '#ffffff';
      ctx.shadowBlur = this.onTargetNow ? 12 : 0;
      ctx.fillText(`${pct}%`, 256, 95);
      ctx.shadowBlur = 0;

      ctx.font = 'bold 26px Arial';
      ctx.fillStyle = this.onTargetNow ? '#44ff88' : '#ff6644';
      ctx.fillText(this.onTargetNow ? 'ON TARGET' : 'OFF TARGET', 256, 145);

      // Progress bar
      const progress = Math.min(1, this.pathT);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      this._roundedRect(ctx, 100, 180, 312, 12, 6);
      ctx.fill();
      const barW = 312 * progress;
      if (barW > 4) {
        ctx.fillStyle = `rgba(${this.onTargetNow ? '68, 255, 136' : '255, 100, 68'}, 0.7)`;
        this._roundedRect(ctx, 100, 180, barW, 12, Math.min(6, barW / 2));
        ctx.fill();
      }

      const timeLeft = Math.max(0, this.pathDuration * (1 - this.pathT));
      ctx.font = '18px Arial';
      ctx.fillStyle = '#aaccee';
      ctx.fillText(`${Math.ceil(timeLeft)}s`, 256, 220);

    } else if (this.state === STATE.RESULTS) {
      const pct = this.totalSamples > 0
        ? Math.round(this.onTargetCount / this.totalSamples * 100) : 0;
      const perfectPct = this.totalSamples > 0
        ? Math.round(this.closeCount / this.totalSamples * 100) : 0;
      const grade = getGrade(pct);

      ctx.shadowColor = grade.color;
      ctx.shadowBlur = 20;
      ctx.font = 'bold 80px Arial';
      ctx.fillStyle = grade.color;
      ctx.fillText(grade.letter, 120, 80);
      ctx.shadowBlur = 0;

      ctx.font = 'bold 28px Arial';
      ctx.fillStyle = grade.color;
      ctx.fillText(grade.msg, 330, 50);

      ctx.font = '24px Arial';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`On Track: ${pct}%`, 330, 88);
      ctx.fillStyle = '#aaccee';
      ctx.fillText(`Perfect: ${perfectPct}%`, 330, 118);

      ctx.font = '20px Arial';
      ctx.fillStyle = diff ? diff.color : '#88ccff';
      ctx.fillText(diff ? `${diff.label} difficulty` : '', 256, 165);

      ctx.font = 'bold 24px Arial';
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('Pinch to play again', 256, 215);
    }

    if (this._sbTexture) this._sbTexture.needsUpdate = true;
  }

  // ========================
  // Trail sampling
  // ========================

  _addTrailSample(ballPos, dist) {
    if (this._trailCount >= TRAIL_MAX) return;
    const i = this._trailCount;

    this._trailPosArr[i * 3] = ballPos.x;
    this._trailPosArr[i * 3 + 1] = ballPos.y;
    this._trailPosArr[i * 3 + 2] = ballPos.z + 0.005; // offset to avoid z-fighting with path tube

    let r, g, b;
    if (dist < CLOSE_RADIUS) {
      r = 0.2; g = 1.0; b = 0.4;
    } else if (dist < HIT_RADIUS) {
      const t = (dist - CLOSE_RADIUS) / (HIT_RADIUS - CLOSE_RADIUS);
      r = 0.2 + t * 0.8; g = 1.0 - t * 0.3; b = 0.4 - t * 0.3;
    } else {
      const t = Math.min(1, (dist - HIT_RADIUS) / HIT_RADIUS);
      r = 1.0; g = 0.3 - t * 0.2; b = 0.1;
    }
    this._trailColArr[i * 3] = r;
    this._trailColArr[i * 3 + 1] = g;
    this._trailColArr[i * 3 + 2] = b;

    // Gaze trail point
    if (this._gazeValid) {
      this._gazeTrailPosArr[i * 3] = this.gazeOnPath.x;
      this._gazeTrailPosArr[i * 3 + 1] = this.gazeOnPath.y;
      this._gazeTrailPosArr[i * 3 + 2] = PATH_Z + 0.01;
    } else {
      this._gazeTrailPosArr[i * 3] = ballPos.x;
      this._gazeTrailPosArr[i * 3 + 1] = ballPos.y;
      this._gazeTrailPosArr[i * 3 + 2] = ballPos.z + 0.01;
    }

    this._trailCount++;
    this.trailLine.geometry.attributes.position.needsUpdate = true;
    this.trailLine.geometry.attributes.color.needsUpdate = true;
    this.trailLine.geometry.setDrawRange(0, this._trailCount);
    this.gazeTrailLine.geometry.attributes.position.needsUpdate = true;
    this.gazeTrailLine.geometry.setDrawRange(0, this._trailCount);
  }

  // ========================
  // Main update
  // ========================

  update(dt, hands, controllers, frame, refSpace, session) {
    if (dt <= 0 || dt > 0.1) return;

    this._extractGaze(frame, refSpace, session);
    this._projectGazeOnPlane();

    this.wasPinching = this.isPinching;
    this.isPinching = this._detectPinch(hands);
    const justPinched = this.isPinching && !this.wasPinching;

    // Gaze cursor (visible during countdown + playing)
    this.gazeCursor.visible = false;
    this.crossH.visible = false;
    this.crossV.visible = false;
    if (this._gazeValid && (this.state === STATE.PLAYING || this.state === STATE.COUNTDOWN)) {
      this.gazeCursor.position.copy(this.gazeOnPath);
      this.gazeCursor.visible = true;
      this.crossH.position.copy(this.gazeOnPath);
      this.crossV.position.copy(this.gazeOnPath);
      this.crossH.visible = true;
      this.crossV.visible = true;
    }

    if (this._pokeCooldown > 0) this._pokeCooldown -= dt;

    // Ambient sparkles always animate
    this._updateSparkles(dt);

    switch (this.state) {
      case STATE.SELECT:
        this._updateSelect(dt, hands, controllers);
        break;
      case STATE.COUNTDOWN:
        this._updateCountdown(dt);
        break;
      case STATE.PLAYING:
        this._updatePlaying(dt);
        break;
      case STATE.RESULTS:
        this.stateTimer += dt;
        if (justPinched || this.stateTimer > 12) {
          this._hideGameplay();
          this._selPanel.visible = true;
          this._selHover = -1;
          this._selPrevHover = -1;
          this._drawSelector(-1);
          this._pokeCooldown = POKE_CD;
          this.scoreboard.visible = false;
          this.state = STATE.SELECT;
        }
        break;
    }
  }

  _updateSelect(dt, hands, controllers) {
    const pokeIdx = this._checkPoke(hands);
    const rayIdx = this._checkControllerRay(controllers);
    const handRayIdx = this._checkHandPointingRay(hands);
    const hovered = pokeIdx >= 0 ? pokeIdx
      : rayIdx >= 0 ? rayIdx
        : handRayIdx;

    if (hovered !== this._selHover) {
      this._selHover = hovered;
      this._drawSelector(hovered);
    }

    if (pokeIdx >= 0 && pokeIdx !== this._selPrevHover && this._pokeCooldown <= 0) {
      this._selectDifficulty(pokeIdx);
      this._pokeCooldown = POKE_CD;
    }

    this._selPrevHover = hovered;
  }

  _updateCountdown(dt) {
    this.stateTimer += dt;

    // Pulse the ball during countdown to draw attention
    const countPulse = 1 + 0.2 * Math.sin(this.stateTimer * 8);
    this.ball.scale.setScalar(countPulse);
    this.ball.material.emissiveIntensity = 0.5 + 0.3 * Math.sin(this.stateTimer * 4);

    this._updateScoreboard();
    if (this.stateTimer >= COUNTDOWN_SECS + GO_DURATION) {
      this.state = STATE.PLAYING;
      this.stateTimer = 0;
      this.sampleTimer = 0;
      this.ball.scale.setScalar(1);
      this._updateScoreboard();
    }
  }

  _updatePlaying(dt) {
    this.pathT += dt / this.pathDuration;

    if (this.pathT >= 1.0) {
      this.pathT = 1.0;
      this.state = STATE.RESULTS;
      this.stateTimer = 0;
      this.onTargetNow = false;
      this.ball.visible = false;
      this.ballGlow.visible = false;
      this.tether.visible = false;
      this._updateScoreboard();
      return;
    }

    // Ball position
    this.curve.getPointAt(this.pathT, this.ballPos);
    this.ball.position.copy(this.ballPos);
    this.ballGlow.position.copy(this.ballPos);

    // Gaze distance to ball
    let gazeDist = Infinity;
    if (this._gazeValid) {
      const dx = this.gazeOnPath.x - this.ballPos.x;
      const dy = this.gazeOnPath.y - this.ballPos.y;
      gazeDist = Math.sqrt(dx * dx + dy * dy);
    }

    this.onTargetNow = gazeDist < HIT_RADIUS;
    const isClose = gazeDist < CLOSE_RADIUS;

    // Smooth glow transition
    const targetGlow = isClose ? 1.0 : (this.onTargetNow ? 0.6 : 0);
    this._glowAmount += (targetGlow - this._glowAmount) * Math.min(1, dt * 8);

    // Ball visuals
    this.ball.material.emissiveIntensity = 0.5 + this._glowAmount * 1.0;
    this.ballGlow.material.opacity = this._glowAmount * 0.3;
    const pulse = 1 + this._glowAmount * 0.12 * Math.sin(this.stateTimer * 6);
    this.ball.scale.setScalar(pulse);

    // Tether
    if (this.onTargetNow && this._gazeValid) {
      this.tether.visible = true;
      const pos = this.tether.geometry.attributes.position;
      pos.setXYZ(0, this.gazeOnPath.x, this.gazeOnPath.y, this.gazeOnPath.z);
      pos.setXYZ(1, this.ballPos.x, this.ballPos.y, this.ballPos.z);
      pos.needsUpdate = true;
      this.tether.material.opacity = this._glowAmount * 0.5;
      this.tether.material.color.setHex(isClose ? 0x44ff88 : 0x88ccff);
    } else {
      this.tether.visible = false;
    }

    // Sample accuracy
    this.sampleTimer += dt;
    if (this.sampleTimer >= SAMPLE_INTERVAL) {
      this.sampleTimer -= SAMPLE_INTERVAL;
      this.totalSamples++;
      if (this.onTargetNow) this.onTargetCount++;
      if (isClose) this.closeCount++;
      this._addTrailSample(this.ballPos, gazeDist);
    }

    this.stateTimer += dt;

    // Throttle scoreboard redraws to ~5/sec during gameplay
    this._sbTimer += dt;
    if (this._sbTimer >= 0.2) {
      this._sbTimer = 0;
      this._updateScoreboard();
    }
  }

  // ========================
  // Helpers
  // ========================

  _hideGameplay() {
    this.ball.visible = false;
    this.ballGlow.visible = false;
    this.trailLine.visible = false;
    this.gazeTrailLine.visible = false;
    this.tether.visible = false;
    if (this.pathLine) this.pathLine.visible = false;
    for (const m of this._pathMarkers) m.visible = false;
  }

  selectMode(modeIdx) {
    if (modeIdx < 0 || modeIdx >= DIFFS.length) return;
    this._hideGameplay();
    this._selectDifficulty(modeIdx);
  }

  get currentDiffIndex() {
    return this.diffIndex;
  }

  destroy() {
    for (const obj of this._objects) {
      this.scene.remove(obj);
    }
    this._objects = [];
  }
}
