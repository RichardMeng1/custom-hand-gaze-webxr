import * as THREE from 'three';

// --- Constants ---

// Arena
const ARENA_SIZE = 4.0;
const ARENA_Z = -1.0;
const ARENA_Y = 0;

// Hit detection — gaze ray + pinch
const TARGET_HIT_RADIUS = 0.30; // 20% bigger than original 0.25
const MULTI_HIT_BONUS = 50;
const PINCH_THRESHOLD = 0.04; // thumb-tip to index-tip distance in meters

// Physics — 20% slower
const GRAVITY = -0.96; // original -1.2 × 0.8

// Pools
const TARGET_POOL_SIZE = 50;
const PARTICLE_POOL_SIZE = 60;
const PARTICLES_PER_HIT = 8;
const PARTICLE_LIFETIME = 0.5;

// Ambient sparkles
const AMBIENT_COUNT = 20;

// Game rules
const MAX_HEALTH = 3;
const TOTAL_WAVES = 5;
const COUNTDOWN_DURATION = 3;
const GAME_OVER_DURATION = 5;
const WAVE_PAUSE = 3;

// Special targets
const SLOW_DURATION = 3.0;
const SLOW_FACTOR = 0.3;

// Wave progression — each wave faster spawn + 1-2 more objects per cluster
const WAVE_CONFIG = [
  { duration: 20, spawnInterval: 1.10, clusterChance: 0.25, maxCluster: 3, bombChance: 0.05, slowChance: 0.05 },
  { duration: 25, spawnInterval: 0.80, clusterChance: 0.35, maxCluster: 4, bombChance: 0.15, slowChance: 0.08 },
  { duration: 30, spawnInterval: 0.55, clusterChance: 0.45, maxCluster: 5, bombChance: 0.18, slowChance: 0.12 },
  { duration: 35, spawnInterval: 0.38, clusterChance: 0.55, maxCluster: 6, bombChance: 0.20, slowChance: 0.10 },
  { duration: 40, spawnInterval: 0.25, clusterChance: 0.60, maxCluster: 6, bombChance: 0.22, slowChance: 0.08 },
];

// Target types — base scales (Medium = ×1.5 applied via _scaleMult)
const TARGET_TYPES = [
  { name: 'cube',    color: 0xff4466, points: 100, scale: 0.108 },
  { name: 'sphere',  color: 0x44ff66, points: 100, scale: 0.120 },
  { name: 'diamond', color: 0x6644ff, points: 150, scale: 0.096 },
  { name: 'star',    color: 0xffdd44, points: 200, scale: 0.090 },
];

// Difficulty presets: [scaleMult, speedMult]
// Medium = 3× scale, 0.48× speed (20% faster than previous 0.4)
// Easy = 20% bigger & 20% slower than Medium
// Hard = 20% smaller & 20% faster than Medium
const DIFFICULTY = [
  { name: 'Easy',   scaleMult: 3.0 * 1.2, speedMult: 0.48 * 0.8 },
  { name: 'Medium', scaleMult: 3.0,        speedMult: 0.48        },
  { name: 'Hard',   scaleMult: 3.0 * 0.8,  speedMult: 0.48 * 1.2  },
];

// Sticky targeting duration (seconds)
const STICKY_DURATION = 0.5;
// Hit detection radius (generous for easier targeting)
const GAZE_HIT_RADIUS = 0.18;

const STATE = {
  WAITING: 'WAITING',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  WAVE_COMPLETE: 'WAVE_COMPLETE',
  GAME_OVER: 'GAME_OVER',
};

// --- GazeSlashGame class ---

export class GazeSlashGame {
  constructor(scene) {
    this.scene = scene;
    this.state = STATE.WAITING;
    this.score = 0;
    this.health = MAX_HEALTH;
    this.wave = 1;
    this.combo = 0;
    this.maxCombo = 0;
    this.stateTimer = 0;
    this.spawnTimer = 0;

    // Gaze state (set externally each frame)
    this.gazeOrigin = new THREE.Vector3();
    this.gazeDir = new THREE.Vector3();
    this.hasGaze = false;

    // Pinch state
    this.isPinching = false;
    this.wasPinching = false;

    // Arena dimensions
    this._arenaW = ARENA_SIZE;
    this._arenaH = ARENA_SIZE;
    this._fovScale = 1.0;

    // Difficulty (default Medium)
    this._difficulty = 1;
    this._scaleMult = DIFFICULTY[1].scaleMult;
    this._speedMult = DIFFICULTY[1].speedMult;

    // Per-frame hit tracking
    this._frameHits = 0;

    // Slow-motion effect
    this.slowTimer = 0;
    this.slowActive = false;

    // Flash text
    this.flashText = '';
    this.flashTimer = 0;

    // HUD throttle
    this._hudTimer = 0;

    // Temp vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();

    // Raycaster for gaze hit detection
    this.raycaster = new THREE.Raycaster();
    this._activeMeshArr = [];

    // Gaze cursor (targeting reticle)
    this.gazeCursor = new THREE.Mesh(
      new THREE.RingGeometry(0.09, 0.11, 24),
      new THREE.MeshBasicMaterial({ color: 0xffff00, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    this.gazeCursor.visible = false;
    scene.add(this.gazeCursor);

    // Crosshair
    const crossMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    this.crossH = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.002, 0.002), crossMat);
    this.crossV = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.04, 0.002), crossMat);
    this.crossH.visible = false;
    this.crossV.visible = false;
    scene.add(this.crossH);
    scene.add(this.crossV);

    // Currently gazed target (for highlighting)
    this._gazedTarget = null;
    // Sticky targeting — keep target locked for 0.5s after gaze leaves
    this._stickyTarget = null;
    this._stickyTimer = 0;
    // Previous gazed target (for restoring visuals)
    this._prevHighlighted = null;

    // Build scene
    this.createArena();
    this.createTargetPool();
    this.createParticlePool();
    this.createAmbientParticles();
    this.createScoreboard();
  }

  // --- Arena (neon frame) ---

  createArena() {
    this._arenaGroup = new THREE.Group();
    this.scene.add(this._arenaGroup);
    this._buildArenaFrame();
  }

  _buildArenaFrame() {
    const group = this._arenaGroup;
    while (group.children.length) group.remove(group.children[0]);

    const w = this._arenaW;
    const h = this._arenaH;
    const halfW = w / 2;
    const halfH = h / 2;
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xff2266,
      emissive: 0xff2266,
      emissiveIntensity: 0.8,
    });

    const s = this._fovScale;
    const hBarGeo = new THREE.BoxGeometry(w + 0.04 * s, 0.03 * s, 0.03 * s);
    const vBarGeo = new THREE.BoxGeometry(0.03 * s, h + 0.04 * s, 0.03 * s);

    for (const [geo, x, y] of [
      [hBarGeo, 0, ARENA_Y + halfH],
      [hBarGeo, 0, ARENA_Y - halfH],
      [vBarGeo, -halfW, ARENA_Y],
      [vBarGeo, halfW, ARENA_Y],
    ]) {
      const bar = new THREE.Mesh(geo, frameMat);
      bar.position.set(x, y, ARENA_Z);
      group.add(bar);
    }

    // Outer glow bars
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xff2266,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
    });
    const hGlowGeo = new THREE.BoxGeometry(w + 0.12 * s, 0.08 * s, 0.01 * s);
    const vGlowGeo = new THREE.BoxGeometry(0.08 * s, h + 0.12 * s, 0.01 * s);
    for (const [geo, x, y] of [
      [hGlowGeo, 0, ARENA_Y + halfH],
      [hGlowGeo, 0, ARENA_Y - halfH],
      [vGlowGeo, -halfW, ARENA_Y],
      [vGlowGeo, halfW, ARENA_Y],
    ]) {
      const glow = new THREE.Mesh(geo, glowMat);
      glow.position.set(x, y, ARENA_Z + 0.01);
      group.add(glow);
    }

    // Corner markers
    const cornerGeo = new THREE.BoxGeometry(0.06 * s, 0.06 * s, 0.06 * s);
    const cornerMat = new THREE.MeshStandardMaterial({
      color: 0xff6644,
      emissive: 0xff6644,
      emissiveIntensity: 1.2,
    });
    for (const [cx, cy] of [
      [-halfW, ARENA_Y + halfH], [halfW, ARENA_Y + halfH],
      [-halfW, ARENA_Y - halfH], [halfW, ARENA_Y - halfH],
    ]) {
      const corner = new THREE.Mesh(cornerGeo, cornerMat);
      corner.position.set(cx, cy, ARENA_Z);
      group.add(corner);
    }
  }

  // --- Target pool ---

  createTargetPool() {
    this.targets = [];
    this._targetMeshes = []; // for raycaster

    this._targetGeos = {
      cube: new THREE.BoxGeometry(1, 1, 1),
      sphere: new THREE.SphereGeometry(0.5, 8, 6),
      diamond: new THREE.OctahedronGeometry(0.5),
      star: new THREE.IcosahedronGeometry(0.5, 0),
    };

    // Glow texture
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 64;
    const gctx = glowCanvas.getContext('2d');
    if (gctx) {
      const gradient = gctx.createRadialGradient(32, 32, 2, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255, 255, 255, 0.8)');
      gradient.addColorStop(0.3, 'rgba(255, 255, 255, 0.3)');
      gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
      gctx.fillStyle = gradient;
      gctx.fillRect(0, 0, 64, 64);
    }
    this._glowTexture = new THREE.CanvasTexture(glowCanvas);

    const glowPlaneGeo = new THREE.PlaneGeometry(0.5, 0.5);

    for (let i = 0; i < TARGET_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        this._targetGeos.cube,
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          emissive: 0xffffff,
          emissiveIntensity: 0.8,
        }),
      );
      mesh.visible = false;
      this.scene.add(mesh);

      const ring = new THREE.Mesh(glowPlaneGeo, new THREE.MeshBasicMaterial({
        map: this._glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        depthWrite: false,
      }));
      ring.visible = false;
      this.scene.add(ring);

      const target = {
        mesh,
        ring,
        active: false,
        velocity: new THREE.Vector3(),
        typeIdx: 0,
        points: 100,
        spinSpeed: 0,
        specialType: 'fruit',
        idx: i,
      };
      // Store back-reference on mesh for raycaster lookup
      mesh.userData._gazeTarget = target;

      this.targets.push(target);
      this._targetMeshes.push(mesh);
    }
  }

  // --- Particle pool ---

  createParticlePool() {
    this.particles = [];
    const particleGeo = new THREE.BoxGeometry(0.025, 0.025, 0.025);

    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        particleGeo,
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.5 }),
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        active: false,
        velocity: new THREE.Vector3(),
        life: 0,
      });
    }
  }

  // --- Ambient sparkles ---

  createAmbientParticles() {
    const count = AMBIENT_COUNT;
    const posArray = new Float32Array(count * 3);
    const colorArray = new Float32Array(count * 3);

    this._ambientData = [];
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * this._arenaW * 1.5;
      const y = ARENA_Y - this._arenaH / 2 + Math.random() * this._arenaH * 1.5;
      const z = ARENA_Z + (Math.random() - 0.5) * 1.0;
      posArray[i * 3] = x;
      posArray[i * 3 + 1] = y;
      posArray[i * 3 + 2] = z;

      const r = 0.8 + Math.random() * 0.2;
      const g = 0.3 + Math.random() * 0.3;
      const b = 0.1 + Math.random() * 0.2;
      colorArray[i * 3] = r;
      colorArray[i * 3 + 1] = g;
      colorArray[i * 3 + 2] = b;

      this._ambientData.push({
        speed: 0.05 + Math.random() * 0.1,
        phase: Math.random() * Math.PI * 2,
        baseX: x,
      });
    }

    const geometry = new THREE.BufferGeometry();
    const posAttr = new THREE.Float32BufferAttribute(posArray, 3);
    const colorAttr = new THREE.Float32BufferAttribute(colorArray, 3);
    geometry.setAttribute('position', posAttr);
    geometry.setAttribute('color', colorAttr);

    this._ambientPoints = new THREE.Points(geometry, new THREE.PointsMaterial({
      size: 0.015,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.4,
    }));
    this.scene.add(this._ambientPoints);
    this._ambientPosAttr = posAttr;
    this._ambientTime = 0;
  }

  updateAmbientParticles(dt) {
    this._ambientTime += dt;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const d = this._ambientData[i];
      let y = this._ambientPosAttr.getY(i) + d.speed * dt;
      const x = d.baseX + Math.sin(this._ambientTime * 0.5 + d.phase) * 0.08;

      if (y > ARENA_Y + this._arenaH) {
        y = ARENA_Y - this._arenaH / 2;
      }
      this._ambientPosAttr.setXYZ(i, x, y, this._ambientPosAttr.getZ(i));
    }
    this._ambientPosAttr.needsUpdate = true;
  }

  // --- Scoreboard ---

  createScoreboard() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    this.scoreCanvas = canvas;
    this.scoreCtx = canvas.getContext('2d');

    const texture = new THREE.CanvasTexture(canvas);
    this.scoreTexture = texture;

    const spriteMat = new THREE.SpriteMaterial({ map: texture, transparent: true });
    this.scoreboard = new THREE.Sprite(spriteMat);
    this.scoreboard.scale.set(0.9, 0.45, 1);
    this.scoreboard.position.set(0, 1.1, -1.5);
    this.scene.add(this.scoreboard);

    this.updateScoreboard();
  }

  _drawRoundedRect(ctx, x, y, w, h, r) {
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

  updateScoreboard() {
    if (!this.scoreCtx) return;
    const ctx = this.scoreCtx;
    ctx.clearRect(0, 0, 512, 256);

    // Background
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(10, 5, 20, 0.75)');
    grad.addColorStop(1, 'rgba(20, 10, 35, 0.75)');
    ctx.fillStyle = grad;
    this._drawRoundedRect(ctx, 8, 8, 496, 240, 16);
    ctx.fill();

    // Neon border
    const borderColor = this.slowActive ? [68, 221, 255] : [255, 80, 100];
    for (let g = 3; g >= 0; g--) {
      ctx.strokeStyle = `rgba(${borderColor[0]}, ${borderColor[1]}, ${borderColor[2]}, ${0.05 + g * 0.06})`;
      ctx.lineWidth = 2 + g * 3;
      this._drawRoundedRect(ctx, 8 - g, 8 - g, 496 + g * 2, 240 + g * 2, 16 + g);
      ctx.stroke();
    }

    // Score
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#ff6633';
    ctx.shadowBlur = 8;
    ctx.font = 'bold 48px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${this.score}`, 180, 50);
    ctx.shadowBlur = 0;

    // Combo
    if (this.combo >= 3) {
      ctx.shadowColor = '#ff4444';
      ctx.shadowBlur = 12;
      ctx.font = 'bold 38px Arial';
      ctx.fillStyle = '#ff5555';
      ctx.fillText(`${this.combo}x`, 380, 50);
      ctx.shadowBlur = 0;
    } else if (this.combo > 0) {
      ctx.font = 'bold 30px Arial';
      ctx.fillStyle = '#ffaa44';
      ctx.fillText(`${this.combo}x`, 380, 50);
    }

    // Wave
    ctx.font = 'bold 24px Arial';
    ctx.fillStyle = '#ff8866';
    ctx.fillText(`Wave ${this.wave} / ${TOTAL_WAVES}`, 180, 108);

    // Wave progress bar
    const waveConfig = this.getWaveConfig();
    const progress = Math.min(1, this.stateTimer / waveConfig.duration);
    if (this.state === STATE.PLAYING) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
      this._drawRoundedRect(ctx, 280, 100, 160, 14, 7);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 100, 80, 0.7)';
      this._drawRoundedRect(ctx, 280, 100, 160 * progress, 14, 7);
      ctx.fill();
    }

    // Health hearts
    ctx.font = '30px Arial';
    ctx.shadowColor = '#ff0000';
    ctx.shadowBlur = 6;
    let hearts = '';
    for (let i = 0; i < MAX_HEALTH; i++) {
      hearts += i < this.health ? '\u2665 ' : '\u2661 ';
    }
    ctx.fillStyle = '#ff4444';
    ctx.fillText(hearts.trim(), 256, 150);
    ctx.shadowBlur = 0;

    // Slow-motion indicator
    if (this.slowActive) {
      ctx.shadowColor = '#44ddff';
      ctx.shadowBlur = 10;
      ctx.font = 'bold 22px Arial';
      ctx.fillStyle = '#44ddff';
      ctx.fillText(`SLOW MOTION: ${Math.ceil(this.slowTimer)}s`, 256, 180);
      ctx.shadowBlur = 0;
    }

    // Flash or state text
    ctx.font = 'bold 28px Arial';
    if (this.flashTimer > 0) {
      const isBomb = this.flashText.includes('BOMB');
      ctx.shadowColor = isBomb ? '#ff0000' : '#ffaa00';
      ctx.shadowBlur = 12;
      ctx.fillStyle = isBomb ? '#ff2222' : '#ffdd44';
      ctx.fillText(this.flashText, 256, 220);
      ctx.shadowBlur = 0;
    } else if (this.state === STATE.WAITING) {
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('Pinch to start!', 256, 220);
    } else if (this.state === STATE.COUNTDOWN) {
      ctx.shadowColor = '#ffaa00';
      ctx.shadowBlur = 15;
      ctx.font = 'bold 52px Arial';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(COUNTDOWN_DURATION - this.stateTimer)}`, 256, 218);
      ctx.shadowBlur = 0;
    } else if (this.state === STATE.WAVE_COMPLETE) {
      ctx.shadowColor = '#44ff66';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#44ff66';
      ctx.fillText('Wave Complete!', 256, 220);
      ctx.shadowBlur = 0;
    } else if (this.state === STATE.GAME_OVER) {
      ctx.shadowColor = '#ff0000';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#ff4444';
      ctx.fillText(`GAME OVER — Best: ${this.maxCombo}x`, 256, 220);
      ctx.shadowBlur = 0;
    }

    if (this.scoreTexture) this.scoreTexture.needsUpdate = true;
  }

  // --- Gaze extraction ---

  extractGaze(frame, refSpace, session) {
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

  // --- Pinch detection ---

  detectPinch(hand) {
    if (!hand || !hand.joints) return false;
    const thumbTip = hand.joints['thumb-tip'];
    const indexTip = hand.joints['index-finger-tip'];
    if (!thumbTip || !indexTip) return false;

    thumbTip.getWorldPosition(this._tmpVec);
    indexTip.getWorldPosition(this._tmpVec2);
    const dist = this._tmpVec.distanceTo(this._tmpVec2);
    return dist < PINCH_THRESHOLD;
  }

  // --- Main update ---

  update(dt, hands, frame, refSpace, session) {
    if (dt <= 0 || dt > 0.1) return;

    // Extract gaze ray
    this.extractGaze(frame, refSpace, session);

    // Detect pinch on right hand only
    const rightPinch = this.detectPinch(hands[1]);
    this.wasPinching = this.isPinching;
    this.isPinching = rightPinch;
    const justPinched = this.isPinching && !this.wasPinching;

    // Update gaze cursor + crosshair
    this.gazeCursor.visible = false;
    this.crossH.visible = false;
    this.crossV.visible = false;

    if (this.hasGaze && Math.abs(this.gazeDir.z) > 0.001) {
      // Project gaze ray onto the arena Z plane
      const t = (ARENA_Z - this.gazeOrigin.z) / this.gazeDir.z;
      if (t > 0) {
        const rx = this.gazeOrigin.x + this.gazeDir.x * t;
        const ry = this.gazeOrigin.y + this.gazeDir.y * t;
        this.crossH.position.set(rx, ry, ARENA_Z);
        this.crossV.position.set(rx, ry, ARENA_Z);
        this.crossH.visible = true;
        this.crossV.visible = true;
      }
    }

    // Ambient sparkles
    this.updateAmbientParticles(dt);

    // Flash timer
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.updateScoreboard();
    }

    // Slow-motion timer
    if (this.slowActive) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) {
        this.slowActive = false;
        this.slowTimer = 0;
      }
    }

    // Throttle scoreboard redraws to ~5/sec
    this._hudTimer += dt;
    if (this._hudTimer >= 0.2) {
      this._hudTimer = 0;
      this.updateScoreboard();
    }

    // State machine
    switch (this.state) {
      case STATE.WAITING:
        if (justPinched) {
          this.state = STATE.COUNTDOWN;
          this.stateTimer = 0;
          this.updateScoreboard();
        }
        break;

      case STATE.COUNTDOWN:
        this.stateTimer += dt;
        this.updateScoreboard();
        if (this.stateTimer >= COUNTDOWN_DURATION) {
          this.state = STATE.PLAYING;
          this.stateTimer = 0;
          this.spawnTimer = 0;
          this.updateScoreboard();
        }
        break;

      case STATE.PLAYING: {
        this.stateTimer += dt;
        this.spawnTimer += dt;

        const waveConfig = this.getWaveConfig();

        // Spawn targets (slower speed = longer intervals)
        if (this.spawnTimer >= waveConfig.spawnInterval / this._speedMult) {
          this.spawnTargets();
          this.spawnTimer = 0;
        }

        // Move targets + gaze hit detection
        this._frameHits = 0;
        this.updateTargets(dt, justPinched);

        // Multi-hit bonus
        if (this._frameHits > 1) {
          const bonus = (this._frameHits - 1) * MULTI_HIT_BONUS;
          this.score += bonus;
          this.flashText = `${this._frameHits}x MULTI-HIT! +${bonus}`;
          this.flashTimer = 1.0;
          this.updateScoreboard();
        }

        // Particles
        this.updateParticles(dt);

        // Wave end
        if (this.stateTimer >= waveConfig.duration) {
          if (this.wave >= TOTAL_WAVES) {
            this.state = STATE.GAME_OVER;
            this.stateTimer = 0;
          } else {
            this.state = STATE.WAVE_COMPLETE;
            this.stateTimer = 0;
            if (this.health < MAX_HEALTH) this.health++;
          }
          this.deactivateAllTargets();
          this.slowActive = false;
          this.slowTimer = 0;
          this.updateScoreboard();
        }

        // Health check
        if (this.health <= 0) {
          this.state = STATE.GAME_OVER;
          this.stateTimer = 0;
          this.deactivateAllTargets();
          this.updateScoreboard();
        }
        break;
      }

      case STATE.WAVE_COMPLETE:
        this.stateTimer += dt;
        this.updateParticles(dt);
        if (this.stateTimer >= WAVE_PAUSE) {
          this.wave++;
          this.state = STATE.COUNTDOWN;
          this.stateTimer = 0;
          this.updateScoreboard();
        }
        break;

      case STATE.GAME_OVER:
        this.stateTimer += dt;
        this.updateParticles(dt);
        if (this.stateTimer >= GAME_OVER_DURATION) {
          this.resetGame();
        }
        break;
    }
  }

  getWaveConfig() {
    return WAVE_CONFIG[this.wave - 1] || WAVE_CONFIG[WAVE_CONFIG.length - 1];
  }

  // --- Target spawning ---

  spawnTargets() {
    const waveConfig = this.getWaveConfig();
    const count = Math.random() < waveConfig.clusterChance
      ? 2 + Math.floor(Math.random() * (waveConfig.maxCluster - 1))
      : 1;

    for (let c = 0; c < count; c++) {
      this.spawnOneTarget();
    }
  }

  spawnOneTarget() {
    const target = this.targets.find(t => !t.active);
    if (!target) return;

    const waveConfig = this.getWaveConfig();

    const r = Math.random();
    if (r < waveConfig.bombChance) {
      target.specialType = 'bomb';
    } else if (r < waveConfig.bombChance + waveConfig.slowChance) {
      target.specialType = 'slow';
    } else {
      target.specialType = 'fruit';
    }

    if (target.specialType === 'bomb') {
      // Black bomb — hitting = instant game over
      target.mesh.geometry = this._targetGeos.sphere;
      target.mesh.material.color.setHex(0x111111);
      target.mesh.material.emissive.setHex(0xff0000);
      target.mesh.material.emissiveIntensity = 1.0;
      target.mesh.scale.setScalar(0.11 * this._scaleMult * this._fovScale);
      target.ring.material.color.setHex(0xff0000);
      target.points = 0;
    } else if (target.specialType === 'slow') {
      target.mesh.geometry = this._targetGeos.diamond;
      target.mesh.material.color.setHex(0x44ddff);
      target.mesh.material.emissive.setHex(0x44ddff);
      target.mesh.material.emissiveIntensity = 1.0;
      target.mesh.scale.setScalar(0.09 * this._scaleMult * this._fovScale);
      target.ring.material.color.setHex(0x44ddff);
      target.points = 50;
    } else {
      const maxType = Math.min(this.wave + 1, TARGET_TYPES.length);
      const typeIdx = Math.floor(Math.random() * maxType);
      const type = TARGET_TYPES[typeIdx];
      target.mesh.geometry = this._targetGeos[type.name] || this._targetGeos.cube;
      target.mesh.material.color.setHex(type.color);
      target.mesh.material.emissive.setHex(type.color);
      target.mesh.material.emissiveIntensity = 0.8;
      target.mesh.scale.setScalar(type.scale * this._scaleMult * this._fovScale);
      target.ring.material.color.setHex(type.color);
      target.typeIdx = typeIdx;
      target.points = type.points;
    }

    target.spinSpeed = 1.5 + Math.random() * 3.0;
    this._spawnFromEdge(target);

    target.active = true;
    target.mesh.visible = true;
    target.ring.visible = true;
  }

  _spawnFromEdge(target) {
    const halfW = this._arenaW / 2;
    const halfH = this._arenaH / 2;
    const sx = this._arenaW / ARENA_SIZE;
    const sy = this._arenaH / ARENA_SIZE;
    const edge = Math.floor(Math.random() * 4);
    let x, y, vx, vy;
    const fs = this._fovScale;
    const spd = fs < 1 ? 2 : 1;
    const z = ARENA_Z;
    const vz = 0;

    // Apply difficulty speed multiplier
    const slowFactor = this._speedMult;

    // Velocity base scaled for arena size (2× for ARENA_SIZE=4.0)
    const arenaScale = ARENA_SIZE / 2.0;

    switch (edge) {
      case 0: // bottom
        x = (Math.random() - 0.5) * this._arenaW * 0.8;
        y = ARENA_Y - halfH;
        vx = (Math.random() - 0.5) * 0.9 * sx * spd * slowFactor * arenaScale;
        vy = (1.8 + Math.random() * 0.9) * sy * spd * slowFactor * arenaScale;
        break;
      case 1: // top
        x = (Math.random() - 0.5) * this._arenaW * 0.8;
        y = ARENA_Y + halfH;
        vx = (Math.random() - 0.5) * 0.9 * sx * spd * slowFactor * arenaScale;
        vy = -(0.3 + Math.random() * 0.6) * sy * spd * slowFactor * arenaScale;
        break;
      case 2: // left
        x = -halfW;
        y = ARENA_Y + (Math.random() - 0.5) * halfH;
        vx = (0.9 + Math.random() * 0.9) * sx * spd * slowFactor * arenaScale;
        vy = (0.6 + Math.random() * 0.9) * sy * spd * slowFactor * arenaScale;
        break;
      case 3: // right
        x = halfW;
        y = ARENA_Y + (Math.random() - 0.5) * halfH;
        vx = -(0.9 + Math.random() * 0.9) * sx * spd * slowFactor * arenaScale;
        vy = (0.6 + Math.random() * 0.9) * sy * spd * slowFactor * arenaScale;
        break;
    }

    target.mesh.position.set(x, y, z);
    target.ring.position.copy(target.mesh.position);
    target.velocity.set(vx, vy, vz);
  }

  // --- Target update + gaze hit detection ---

  updateTargets(dt, justPinched) {
    const timeMult = this.slowActive ? SLOW_FACTOR : 1.0;
    const effectiveDt = dt * timeMult;

    // Find what the gaze ray is pointing at (distance-from-ray, generous radius)
    let directTarget = null;
    if (this.hasGaze) {
      let closestDist = Infinity;
      const hitRadius = GAZE_HIT_RADIUS * this._scaleMult * this._fovScale;
      for (const t of this.targets) {
        if (!t.active) continue;
        // Vector from ray origin to target center
        this._tmpVec.copy(t.mesh.position).sub(this.gazeOrigin);
        const dot = this._tmpVec.dot(this.gazeDir);
        if (dot < 0) continue; // behind us
        // Closest point on ray to target center
        this._tmpVec2.copy(this.gazeDir).multiplyScalar(dot).add(this.gazeOrigin);
        const dist = this._tmpVec2.distanceTo(t.mesh.position);
        if (dist < hitRadius && dist < closestDist) {
          closestDist = dist;
          directTarget = t;
        }
      }
    }

    // Sticky targeting — keep target locked for STICKY_DURATION after gaze leaves
    if (directTarget) {
      this._stickyTarget = directTarget;
      this._stickyTimer = STICKY_DURATION;
    } else if (this._stickyTimer > 0) {
      this._stickyTimer -= effectiveDt;
      // Keep sticky target if it's still active
      if (this._stickyTarget && !this._stickyTarget.active) {
        this._stickyTarget = null;
        this._stickyTimer = 0;
      }
    } else {
      this._stickyTarget = null;
    }
    this._gazedTarget = directTarget || this._stickyTarget;

    // Show gaze cursor on targeted object
    if (this._gazedTarget) {
      this.gazeCursor.position.copy(this._gazedTarget.mesh.position);
      this.gazeCursor.visible = true;
    }

    // Visual highlight — brighten targeted target, restore previous
    if (this._prevHighlighted && this._prevHighlighted !== this._gazedTarget) {
      this._prevHighlighted.mesh.material.emissiveIntensity = this._prevHighlighted.specialType === 'fruit' ? 0.8 : 1.0;
      this._prevHighlighted.ring.material.opacity = 0.6;
    }
    if (this._gazedTarget) {
      this._gazedTarget.mesh.material.emissiveIntensity = 2.0;
      this._gazedTarget.ring.material.opacity = 1.0;
    }
    this._prevHighlighted = this._gazedTarget;

    for (const target of this.targets) {
      if (!target.active) continue;

      // Physics
      const gravSpd = this._fovScale < 1 ? 2 : 1;
      const arenaScale = ARENA_SIZE / 2.0;
      target.velocity.y += GRAVITY * this._speedMult * gravSpd * (this._arenaH / ARENA_SIZE) * arenaScale * effectiveDt;
      target.mesh.position.x += target.velocity.x * effectiveDt;
      target.mesh.position.y += target.velocity.y * effectiveDt;
      target.mesh.position.z += target.velocity.z * effectiveDt;

      target.mesh.rotation.x += target.spinSpeed * effectiveDt;
      target.mesh.rotation.y += target.spinSpeed * 0.7 * effectiveDt;

      // Glow halo follows mesh and pulses
      target.ring.position.copy(target.mesh.position);
      const fs = this._fovScale;
      const pulse = (0.35 + Math.sin(this._ambientTime * 4 + target.spinSpeed) * 0.08) * fs;
      target.ring.scale.setScalar(pulse / 0.25);

      // Gaze + pinch hit detection
      if (justPinched && this._gazedTarget === target) {
        this.hitTarget(target);
        continue;
      }

      // Out of bounds — bottom
      if (target.mesh.position.y < ARENA_Y - this._arenaH / 2 - 1.0) {
        if (target.specialType === 'fruit') {
          this.missTarget(target);
        } else {
          target.active = false;
          target.mesh.visible = false;
          target.ring.visible = false;
        }
        continue;
      }

      // Out of bounds — sides
      const pos = target.mesh.position;
      if (Math.abs(pos.x) > 3.0 || pos.y > 4.0 || Math.abs(pos.z - ARENA_Z) > 3.0) {
        target.active = false;
        target.mesh.visible = false;
        target.ring.visible = false;
      }
    }
  }

  hitTarget(target) {
    if (target.specialType === 'bomb') {
      // Bomb = instant game over
      this.health = 0;
      this.spawnParticles(target.mesh.position, 0xff0000);
      this.flashText = 'BOMB! GAME OVER';
      this.flashTimer = 1.5;
    } else if (target.specialType === 'slow') {
      this.slowTimer = SLOW_DURATION;
      this.slowActive = true;
      this.score += 50;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.spawnParticles(target.mesh.position, 0x44ddff);
      this.flashText = 'SLOW MOTION! +50';
      this.flashTimer = 1.5;
    } else {
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      const comboMult = 1.0 + (this.combo - 1) * 0.15;
      const points = Math.round(target.points * comboMult);
      this.score += points;
      this._frameHits++;

      if (this.combo >= 5) {
        this.flashText = `${this.combo}x COMBO! +${points}`;
      } else {
        this.flashText = `+${points}`;
      }
      this.flashTimer = 0.6;

      this.spawnParticles(target.mesh.position, target.mesh.material.color.getHex());
    }

    target.active = false;
    target.mesh.visible = false;
    target.ring.visible = false;
    this.updateScoreboard();
  }

  missTarget(target) {
    target.active = false;
    target.mesh.visible = false;
    target.ring.visible = false;
    this.health--;
    this.combo = 0;
    this.flashText = 'MISS';
    this.flashTimer = 0.8;
    this.updateScoreboard();
  }

  // --- Particles ---

  spawnParticles(position, color) {
    let spawned = 0;
    for (const particle of this.particles) {
      if (particle.active) continue;
      if (spawned >= PARTICLES_PER_HIT) break;

      particle.mesh.position.copy(position);
      particle.mesh.material.color.setHex(color);
      particle.mesh.material.emissive.setHex(color);
      particle.velocity.set(
        (Math.random() - 0.5) * 6 * this._fovScale,
        (Math.random() - 0.5) * 6 * this._fovScale,
        (Math.random() - 0.5) * 6 * this._fovScale,
      );
      particle.life = PARTICLE_LIFETIME;
      particle.active = true;
      particle.mesh.visible = true;
      particle.mesh.scale.set(1, 1, 1);
      spawned++;
    }
  }

  updateParticles(dt) {
    for (const particle of this.particles) {
      if (!particle.active) continue;

      particle.mesh.position.x += particle.velocity.x * dt;
      particle.mesh.position.y += particle.velocity.y * dt;
      particle.mesh.position.z += particle.velocity.z * dt;
      particle.velocity.y += GRAVITY * 0.3 * dt;

      particle.life -= dt;
      const s = Math.max(0, particle.life / PARTICLE_LIFETIME);
      particle.mesh.scale.set(s, s, s);

      if (particle.life <= 0) {
        particle.active = false;
        particle.mesh.visible = false;
      }
    }
  }

  // --- Helpers ---

  deactivateAllTargets() {
    for (const target of this.targets) {
      target.active = false;
      target.mesh.visible = false;
      target.ring.visible = false;
    }
  }

  // --- FOV scaling ---

  setFOV(widthDeg, heightDeg) {
    this._lastFovW = widthDeg;
    this._lastFovH = heightDeg;
    const fovOn = !!(widthDeg && heightDeg);
    this._fovScale = fovOn ? 0.25 : 1.0;

    if (!fovOn) {
      this._arenaW = ARENA_SIZE;
      this._arenaH = ARENA_SIZE;
    } else {
      const deg2rad = Math.PI / 180;
      const refDist = Math.abs(ARENA_Z); // 1.0m
      const margin = 0.85;
      this._arenaW = Math.min(ARENA_SIZE, 2 * Math.tan(widthDeg / 2 * deg2rad) * refDist * margin);
      this._arenaH = Math.min(ARENA_SIZE, 2 * Math.tan(heightDeg / 2 * deg2rad) * refDist * margin);
    }

    // Scale particle meshes
    const s = this._fovScale;
    for (const p of this.particles) {
      p.mesh.scale.set(s, s, s);
    }

    this._buildArenaFrame();
  }

  setDifficulty(level) {
    const d = DIFFICULTY[level] || DIFFICULTY[1];
    this._difficulty = level;
    this._scaleMult = d.scaleMult;
    this._speedMult = d.speedMult;
    // Re-apply FOV (recalculates arena size accounting for new scale)
    this.setFOV(this._lastFovW || 0, this._lastFovH || 0);
  }

  destroy() {
    // Remove all scene objects
    if (this._arenaGroup) this.scene.remove(this._arenaGroup);
    if (this.scoreboard) this.scene.remove(this.scoreboard);
    if (this._ambientPoints) this.scene.remove(this._ambientPoints);
    if (this.gazeCursor) this.scene.remove(this.gazeCursor);
    if (this.crossH) this.scene.remove(this.crossH);
    if (this.crossV) this.scene.remove(this.crossV);

    for (const target of this.targets) {
      this.scene.remove(target.mesh);
      this.scene.remove(target.ring);
    }
    for (const particle of this.particles) {
      this.scene.remove(particle.mesh);
    }
  }

  resetGame() {
    this.state = STATE.WAITING;
    this.score = 0;
    this.health = MAX_HEALTH;
    this.wave = 1;
    this.combo = 0;
    this.maxCombo = 0;
    this.stateTimer = 0;
    this.spawnTimer = 0;
    this.slowTimer = 0;
    this.slowActive = false;
    this.flashText = '';
    this.flashTimer = 0;
    this._stickyTarget = null;
    this._stickyTimer = 0;
    this._prevHighlighted = null;
    this._gazedTarget = null;
    this.deactivateAllTargets();
    for (const particle of this.particles) {
      particle.active = false;
      particle.mesh.visible = false;
    }
    this.updateScoreboard();
  }
}
