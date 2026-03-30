import * as THREE from 'three';

// --- Constants ---

const PINCH_THRESHOLD = 0.04;
const COUNTDOWN_DURATION = 3;
const LEVEL_COMPLETE_DURATION = 3;
const PARTICLE_POOL_SIZE = 30;
const PARTICLES_PER_CAPTURE = 5;
const PARTICLE_LIFETIME = 0.5;
const GRAVITY = -2.0;
const VIEWFINDER_W = 0.25;
const VIEWFINDER_H = 0.20;
const VIEWFINDER_DEPTH = 1.0;
const GAZE_LERP = 0.3;

const SEGMENT_NAMES = ['head', 'body', 'legFL', 'legFR', 'legBL', 'legBR', 'tail'];

const STATE = {
  WAITING: 'WAITING',
  COUNTDOWN: 'COUNTDOWN',
  PLAYING: 'PLAYING',
  LEVEL_COMPLETE: 'LEVEL_COMPLETE',
  WIN: 'WIN',
};

const CAT_STATE = {
  HIDING: 'HIDING',
  PEEKING: 'PEEKING',
  JUMPING: 'JUMPING',
};

// Segment hit radii — head is larger to cover ears
const SEGMENT_HIT_RADIUS = {
  head: 0.09,
  body: 0.06,
  legFL: 0.03, legFR: 0.03, legBL: 0.03, legBR: 0.03,
  tail: 0.04,
};

// Level config: how many cats per level
const LEVEL_CONFIG = [
  { catCount: 1, catColors: [0xFF8C00] },                                          // Level 1: 1 orange cat
  { catCount: 3, catColors: [0xFF8C00, 0x888899, 0x222222] },                      // Level 2: orange + gray + black
  { catCount: 5, catColors: [0xFF8C00, 0x888899, 0x222222, 0xFFFFFF, 0xCC6633] },  // Level 3: + white + brown
];

// Animation constants
const BOB_SPEED = 3.0;
const BOB_AMPLITUDE = 0.015;
const HEAD_LOOK_SPEED = 2.0;
const HEAD_LOOK_AMPLITUDE = 0.4;
const HEAD_TILT_SPEED = 1.4;
const HEAD_TILT_AMPLITUDE = 0.15;
const TAIL_SWAY_SPEED = 4.0;
const TAIL_SWAY_AMPLITUDE = 0.5;
const JUMP_DURATION = 0.6;

// Hide spots
const HIDE_SPOTS = [
  {
    name: 'Bookshelf',
    pos: [-1.0, -0.3, -2.0],
    size: [0.4, 0.8, 0.3],
    color: 0x8B4513,
    peekDirs: [
      { offset: [0.28, 0.0, 0.0], segs: ['head', 'tail'] },
      { offset: [-0.28, 0.0, 0.0], segs: ['tail', 'legBL', 'legBR'] },
      { offset: [0.0, 0.0, 0.20], segs: ['head', 'legFL', 'legFR'] },
      { offset: [0.20, 0.0, 0.15], segs: ['head'] },
    ],
  },
  {
    name: 'Table',
    pos: [-0.3, -0.4, -1.5],
    size: [0.6, 0.05, 0.4],
    color: 0xD2B48C,
    peekDirs: [
      { offset: [0.35, 0.04, 0.0], segs: ['head', 'body'] },
      { offset: [-0.35, 0.04, 0.0], segs: ['head', 'tail'] },
      { offset: [0.0, 0.04, 0.25], segs: ['head', 'legFL', 'legFR'] },
      { offset: [0.0, 0.04, -0.25], segs: ['tail', 'legBL', 'legBR'] },
    ],
    hasLegs: true,
  },
  {
    name: 'Cardboard Box',
    pos: [0.4, -0.5, -1.8],
    size: [0.35, 0.3, 0.35],
    color: 0xC4A35A,
    peekDirs: [
      { offset: [0.0, 0.22, 0.0], segs: ['head'] },
      { offset: [0.24, 0.0, 0.0], segs: ['head', 'tail'] },
      { offset: [-0.24, 0.0, 0.0], segs: ['tail'] },
      { offset: [0.0, 0.0, 0.24], segs: ['head', 'legFL'] },
      { offset: [0.18, 0.0, 0.18], segs: ['head', 'legFR'] },
    ],
  },
  {
    name: 'Plant',
    pos: [1.0, -0.35, -2.2],
    size: [0.2, 0.3, 0.2],
    color: 0x6B4226,
    peekDirs: [
      { offset: [-0.22, 0.0, 0.0], segs: ['tail', 'legBL', 'legBR'] },
      { offset: [0.22, 0.0, 0.0], segs: ['head', 'body'] },
      { offset: [0.0, 0.0, 0.20], segs: ['head'] },
      { offset: [0.0, 0.0, -0.20], segs: ['tail'] },
    ],
    hasBush: true,
  },
  {
    name: 'Couch',
    pos: [0.0, -0.5, -2.5],
    size: [0.8, 0.3, 0.4],
    color: 0x4466AA,
    peekDirs: [
      { offset: [0.48, 0.0, 0.0], segs: ['head', 'body', 'tail'] },
      { offset: [-0.48, 0.0, 0.0], segs: ['tail', 'legBL', 'legBR'] },
      { offset: [0.0, 0.22, 0.0], segs: ['head', 'legFL', 'legFR'] },
      { offset: [0.0, 0.0, 0.28], segs: ['head', 'body'] },
      { offset: [0.35, 0.0, 0.20], segs: ['head'] },
    ],
    hasBack: true,
  },
];

// --- SpotTheCatGame class ---

export class SpotTheCatGame {
  constructor(scene) {
    this.scene = scene;
    this.state = STATE.WAITING;
    this.stateTimer = 0;
    this.gameTime = 0;
    this.level = 0; // 0-indexed, displayed as 1-indexed
    this._animTime = 0;

    // Gaze
    this.gazeOrigin = new THREE.Vector3();
    this.gazeDir = new THREE.Vector3();
    this.hasGaze = false;

    // Pinch + controller select
    this.isPinching = false;
    this.wasPinching = false;
    this._selectTriggered = false;

    // Viewfinder smoothed position
    this._viewfinderTarget = new THREE.Vector3(0, 1.0, -VIEWFINDER_DEPTH);

    // Flash effect
    this.flashTimer = 0;

    // HUD throttle
    this._hudTimer = 0;

    // Temp vectors
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();

    // Cats array — populated per level
    this.cats = [];

    // Build scene
    this.createFloor();
    this.createFurniture();
    this.createViewfinder();
    this.createParticlePool();
    this.createScoreboard();

    // Setup level 1
    this._setupLevel(0);
  }

  // --- Floor ---

  createFloor() {
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshStandardMaterial({ color: 0x3a3a4a, roughness: 0.9 })
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, -0.7, -2.0);
    this.scene.add(this.floor);
  }

  // --- Furniture ---

  createFurniture() {
    this.furnitureGroup = new THREE.Group();
    this.scene.add(this.furnitureGroup);

    for (const spot of HIDE_SPOTS) {
      const mat = new THREE.MeshStandardMaterial({ color: spot.color });
      const mainMesh = new THREE.Mesh(
        new THREE.BoxGeometry(spot.size[0], spot.size[1], spot.size[2]),
        mat
      );
      mainMesh.position.set(spot.pos[0], spot.pos[1], spot.pos[2]);
      this.furnitureGroup.add(mainMesh);

      if (spot.hasLegs) {
        const legGeo = new THREE.BoxGeometry(0.03, 0.25, 0.03);
        const legMat = new THREE.MeshStandardMaterial({ color: spot.color });
        const offsets = [
          [-spot.size[0] / 2 + 0.04, -0.15, -spot.size[2] / 2 + 0.04],
          [spot.size[0] / 2 - 0.04, -0.15, -spot.size[2] / 2 + 0.04],
          [-spot.size[0] / 2 + 0.04, -0.15, spot.size[2] / 2 - 0.04],
          [spot.size[0] / 2 - 0.04, -0.15, spot.size[2] / 2 - 0.04],
        ];
        for (const off of offsets) {
          const leg = new THREE.Mesh(legGeo, legMat);
          leg.position.set(spot.pos[0] + off[0], spot.pos[1] + off[1], spot.pos[2] + off[2]);
          this.furnitureGroup.add(leg);
        }
      }

      if (spot.hasBush) {
        const bush = new THREE.Mesh(
          new THREE.SphereGeometry(0.25, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0x228B22 })
        );
        bush.position.set(spot.pos[0], spot.pos[1] + 0.35, spot.pos[2]);
        this.furnitureGroup.add(bush);
      }

      if (spot.hasBack) {
        const back = new THREE.Mesh(
          new THREE.BoxGeometry(spot.size[0], 0.25, 0.06),
          mat.clone()
        );
        back.position.set(spot.pos[0], spot.pos[1] + 0.25, spot.pos[2] - spot.size[2] / 2);
        this.furnitureGroup.add(back);
      }
    }
  }

  // --- Cat building ---

  _buildCatMesh(color) {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color });
    const segments = {};

    // Head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), mat.clone());
    head.position.set(0, 0.18, 0);
    group.add(head);
    segments.head = head;

    // Ears (children of head)
    const earGeo = new THREE.ConeGeometry(0.025, 0.04, 4);
    const earMat = new THREE.MeshStandardMaterial({ color });
    const earL = new THREE.Mesh(earGeo, earMat);
    earL.position.set(-0.035, 0.06, 0);
    head.add(earL);
    const earR = new THREE.Mesh(earGeo, earMat.clone());
    earR.position.set(0.035, 0.06, 0);
    head.add(earR);

    // Eyes (children of head)
    const eyeGeo = new THREE.SphereGeometry(0.012, 6, 4);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.025, 0.01, 0.05);
    head.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat.clone());
    eyeR.position.set(0.025, 0.01, 0.05);
    head.add(eyeR);

    // Body
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.06), mat.clone());
    body.position.set(0, 0.06, 0);
    group.add(body);
    segments.body = body;

    // Legs
    const legGeo = new THREE.BoxGeometry(0.025, 0.08, 0.025);
    const legPositions = {
      legFL: [-0.025, -0.04, 0.015],
      legFR: [0.025, -0.04, 0.015],
      legBL: [-0.025, -0.04, -0.015],
      legBR: [0.025, -0.04, -0.015],
    };
    for (const [name, pos] of Object.entries(legPositions)) {
      const leg = new THREE.Mesh(legGeo, mat.clone());
      leg.position.set(pos[0], pos[1], pos[2]);
      group.add(leg);
      segments[name] = leg;
    }

    // Tail
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.015, 0.10), mat.clone());
    tail.position.set(0, 0.08, -0.08);
    tail.rotation.x = -0.5;
    group.add(tail);
    segments.tail = tail;

    group.visible = false;
    this.scene.add(group);

    return { group, segments };
  }

  _setupLevel(levelIdx) {
    // Remove old cats
    for (const cat of this.cats) {
      this.scene.remove(cat.group);
    }
    this.cats = [];

    this.level = levelIdx;
    const config = LEVEL_CONFIG[levelIdx];

    // Create cats for this level
    const usedSpots = [];
    for (let i = 0; i < config.catCount; i++) {
      const { group, segments } = this._buildCatMesh(config.catColors[i]);

      // Pick a unique starting spot
      let spot;
      do {
        spot = Math.floor(Math.random() * HIDE_SPOTS.length);
      } while (usedSpots.includes(spot));
      usedSpots.push(spot);

      const cat = {
        group,
        segments,
        color: config.catColors[i],
        state: CAT_STATE.HIDING,
        timer: 0,
        spot,
        nextSpot: -1,
        peekSegs: [],
        jumpStart: new THREE.Vector3(),
        jumpEnd: new THREE.Vector3(),
        peekBaseY: 0,
        animPhase: Math.random() * Math.PI * 2,
        captured: new Set(),
        // Store base head rotation for animation
        headBaseRotY: 0,
        headBaseRotX: 0,
        tailBaseRotZ: 0,
      };

      // Place at starting spot
      const s = HIDE_SPOTS[spot];
      group.position.set(s.pos[0], s.pos[1] + s.size[1] / 2, s.pos[2]);

      this.cats.push(cat);
    }

    this.updateScoreboard();
  }

  // --- Viewfinder ---

  createViewfinder() {
    const points = [
      new THREE.Vector3(-VIEWFINDER_W / 2, -VIEWFINDER_H / 2, 0),
      new THREE.Vector3(VIEWFINDER_W / 2, -VIEWFINDER_H / 2, 0),
      new THREE.Vector3(VIEWFINDER_W / 2, VIEWFINDER_H / 2, 0),
      new THREE.Vector3(-VIEWFINDER_W / 2, VIEWFINDER_H / 2, 0),
      new THREE.Vector3(-VIEWFINDER_W / 2, -VIEWFINDER_H / 2, 0),
    ];
    const geo = new THREE.BufferGeometry().setFromPoints(points);
    this.viewfinder = new THREE.Line(
      geo,
      new THREE.LineBasicMaterial({ color: 0x00ff00, linewidth: 2 })
    );
    this.viewfinder.visible = false;
    this.scene.add(this.viewfinder);
  }

  // --- Particles ---

  createParticlePool() {
    this.particles = [];
    const geo = new THREE.BoxGeometry(0.02, 0.02, 0.02);
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: 0xFF8C00, emissive: 0xFF8C00, emissiveIntensity: 0.5 })
      );
      mesh.visible = false;
      this.scene.add(mesh);
      this.particles.push({ mesh, active: false, velocity: new THREE.Vector3(), life: 0 });
    }
  }

  spawnParticles(position) {
    let spawned = 0;
    for (const p of this.particles) {
      if (p.active || spawned >= PARTICLES_PER_CAPTURE) continue;
      p.mesh.position.copy(position);
      p.velocity.set(
        (Math.random() - 0.5) * 3,
        (Math.random() - 0.5) * 3,
        (Math.random() - 0.5) * 3,
      );
      p.life = PARTICLE_LIFETIME;
      p.active = true;
      p.mesh.visible = true;
      p.mesh.scale.set(1, 1, 1);
      spawned++;
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.mesh.position.x += p.velocity.x * dt;
      p.mesh.position.y += p.velocity.y * dt;
      p.mesh.position.z += p.velocity.z * dt;
      p.velocity.y += GRAVITY * dt;
      p.life -= dt;
      const s = Math.max(0, p.life / PARTICLE_LIFETIME);
      p.mesh.scale.set(s, s, s);
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
      }
    }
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

  updateScoreboard() {
    if (!this.scoreCtx) return;
    const ctx = this.scoreCtx;
    ctx.clearRect(0, 0, 512, 256);

    // Background
    ctx.fillStyle = 'rgba(10, 5, 20, 0.8)';
    ctx.beginPath();
    this._roundRect(ctx, 8, 8, 496, 240, 16);
    ctx.fill();

    // Border
    ctx.strokeStyle = 'rgba(255, 140, 0, 0.6)';
    ctx.lineWidth = 3;
    this._roundRect(ctx, 8, 8, 496, 240, 16);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Title + level
    ctx.font = 'bold 28px Arial';
    ctx.fillStyle = '#FF8C00';
    ctx.shadowColor = '#FF8C00';
    ctx.shadowBlur = 8;
    ctx.fillText(`SPOT THE CAT — Level ${this.level + 1}`, 256, 35);
    ctx.shadowBlur = 0;

    // Cat silhouettes — one per cat, side by side
    const catCount = this.cats.length;
    const totalW = catCount * 70;
    const startX = 256 - totalW / 2 + 35;
    for (let i = 0; i < catCount; i++) {
      const cx = startX + i * 70;
      const captured = this.cats[i] ? this.cats[i].captured : new Set();
      const catColor = this.cats[i] ? this.cats[i].color : 0xFF8C00;
      this._drawCatSilhouette(ctx, cx, 100, captured, catColor);
    }

    // Counter — total captured / total needed
    const totalCaptured = this.cats.reduce((sum, c) => sum + c.captured.size, 0);
    const totalNeeded = catCount * 7;
    ctx.font = 'bold 24px Arial';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`Photos: ${totalCaptured}/${totalNeeded}`, 256, 160);

    // State text
    ctx.font = 'bold 22px Arial';
    if (this.state === STATE.WAITING) {
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('Pinch to start!', 256, 210);
    } else if (this.state === STATE.COUNTDOWN) {
      ctx.shadowColor = '#ffaa00';
      ctx.shadowBlur = 10;
      ctx.font = 'bold 40px Arial';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${Math.ceil(COUNTDOWN_DURATION - this.stateTimer)}`, 256, 210);
      ctx.shadowBlur = 0;
    } else if (this.state === STATE.PLAYING) {
      ctx.fillStyle = '#88ff88';
      ctx.fillText(`Time: ${this.gameTime.toFixed(1)}s — Look + Pinch!`, 256, 210);
    } else if (this.state === STATE.LEVEL_COMPLETE) {
      ctx.shadowColor = '#44ccff';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#44ccff';
      ctx.fillText('Level Complete! Get ready...', 256, 210);
      ctx.shadowBlur = 0;
    } else if (this.state === STATE.WIN) {
      ctx.shadowColor = '#44ff66';
      ctx.shadowBlur = 10;
      ctx.fillStyle = '#44ff66';
      ctx.fillText(`WIN! Time: ${this.gameTime.toFixed(1)}s`, 256, 210);
      ctx.shadowBlur = 0;
    }

    if (this.scoreTexture) this.scoreTexture.needsUpdate = true;
  }

  _drawCatSilhouette(ctx, cx, cy, captured, catColor) {
    const r = (catColor >> 16) & 0xFF;
    const g = (catColor >> 8) & 0xFF;
    const b = catColor & 0xFF;
    const filled = `rgba(${r}, ${g}, ${b}, 0.9)`;
    const outline = `rgba(${r}, ${g}, ${b}, 0.2)`;

    ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, 0.5)`;
    ctx.lineWidth = 1;

    // Head
    ctx.beginPath();
    ctx.arc(cx, cy - 20, 10, 0, Math.PI * 2);
    ctx.fillStyle = captured.has('head') ? filled : outline;
    ctx.fill();
    ctx.stroke();

    // Body
    ctx.fillStyle = captured.has('body') ? filled : outline;
    ctx.fillRect(cx - 8, cy - 8, 16, 20);
    ctx.strokeRect(cx - 8, cy - 8, 16, 20);

    // Legs
    ctx.fillStyle = captured.has('legFL') ? filled : outline;
    ctx.fillRect(cx - 9, cy + 12, 5, 11);
    ctx.strokeRect(cx - 9, cy + 12, 5, 11);

    ctx.fillStyle = captured.has('legFR') ? filled : outline;
    ctx.fillRect(cx + 4, cy + 12, 5, 11);
    ctx.strokeRect(cx + 4, cy + 12, 5, 11);

    ctx.fillStyle = captured.has('legBL') ? filled : outline;
    ctx.fillRect(cx - 6, cy + 12, 4, 8);
    ctx.strokeRect(cx - 6, cy + 12, 4, 8);

    ctx.fillStyle = captured.has('legBR') ? filled : outline;
    ctx.fillRect(cx + 2, cy + 12, 4, 8);
    ctx.strokeRect(cx + 2, cy + 12, 4, 8);

    // Tail
    ctx.beginPath();
    ctx.moveTo(cx + 8, cy - 4);
    ctx.quadraticCurveTo(cx + 22, cy - 16, cx + 18, cy - 22);
    ctx.lineWidth = captured.has('tail') ? 4 : 2;
    ctx.strokeStyle = captured.has('tail') ? filled : outline;
    ctx.stroke();
  }

  _roundRect(ctx, x, y, w, h, r) {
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

  onSelect() {
    this._selectTriggered = true;
  }

  detectPinch(hand) {
    if (!hand || !hand.joints) return false;
    const thumbTip = hand.joints['thumb-tip'];
    const indexTip = hand.joints['index-finger-tip'];
    if (!thumbTip || !indexTip) return false;
    thumbTip.getWorldPosition(this._tmpVec);
    indexTip.getWorldPosition(this._tmpVec2);
    return this._tmpVec.distanceTo(this._tmpVec2) < PINCH_THRESHOLD;
  }

  // --- Per-cat state machine ---

  _getOccupiedSpots(excludeCat) {
    const spots = [];
    for (const cat of this.cats) {
      if (cat !== excludeCat && cat.state !== CAT_STATE.JUMPING) {
        spots.push(cat.spot);
      }
    }
    return spots;
  }

  _pickSpotFor(cat) {
    const occupied = this._getOccupiedSpots(cat);
    let next;
    let attempts = 0;
    do {
      next = Math.floor(Math.random() * HIDE_SPOTS.length);
      attempts++;
    } while ((next === cat.spot || occupied.includes(next)) && attempts < 20);
    return next;
  }

  _catEnterHiding(cat) {
    cat.state = CAT_STATE.HIDING;
    cat.timer = 0.2 + Math.random() * 0.3;
    cat.group.visible = false;
    // Reset head/tail rotation
    cat.segments.head.rotation.set(0, 0, 0);
    cat.segments.tail.rotation.set(-0.5, 0, 0);
  }

  _catEnterPeeking(cat) {
    cat.state = CAT_STATE.PEEKING;
    cat.timer = 0.6 + Math.random() * 0.7;

    const spot = HIDE_SPOTS[cat.spot];
    const dir = spot.peekDirs[Math.floor(Math.random() * spot.peekDirs.length)];

    const py = spot.pos[1] + spot.size[1] / 2 + dir.offset[1];
    cat.group.position.set(
      spot.pos[0] + dir.offset[0],
      py,
      spot.pos[2] + dir.offset[2]
    );
    cat.peekBaseY = py;

    cat.peekSegs = dir.segs;
    this._setCatSegmentVisibility(cat, dir.segs);
    cat.group.visible = true;

    // Reset head/tail for fresh animation
    cat.segments.head.rotation.set(0, 0, 0);
    cat.segments.tail.rotation.set(-0.5, 0, 0);
  }

  _catEnterJumping(cat) {
    cat.state = CAT_STATE.JUMPING;
    cat.timer = JUMP_DURATION;

    cat.jumpStart.copy(cat.group.position);
    cat.nextSpot = this._pickSpotFor(cat);
    const ns = HIDE_SPOTS[cat.nextSpot];
    cat.jumpEnd.set(ns.pos[0], ns.pos[1] + ns.size[1] / 2, ns.pos[2]);

    this._showAllCatSegments(cat);
    cat.group.visible = true;

    // Reset rotations for jump
    cat.segments.head.rotation.set(0, 0, 0);
    cat.segments.tail.rotation.set(-0.5, 0, 0);
  }

  _setCatSegmentVisibility(cat, visibleNames) {
    for (const name of SEGMENT_NAMES) {
      if (cat.segments[name]) {
        cat.segments[name].visible = visibleNames.includes(name);
      }
    }
  }

  _showAllCatSegments(cat) {
    for (const name of SEGMENT_NAMES) {
      if (cat.segments[name]) cat.segments[name].visible = true;
    }
  }

  // --- Cat animation ---

  _animateCat(cat, dt) {
    const t = this._animTime + cat.animPhase;

    if (cat.state === CAT_STATE.PEEKING) {
      // Gentle bob up/down
      cat.group.position.y = cat.peekBaseY + Math.sin(t * BOB_SPEED) * BOB_AMPLITUDE;

      // Head looks around (Y) + slight tilt (X)
      cat.segments.head.rotation.y = Math.sin(t * HEAD_LOOK_SPEED) * HEAD_LOOK_AMPLITUDE;
      cat.segments.head.rotation.x = Math.sin(t * HEAD_TILT_SPEED + 1.0) * HEAD_TILT_AMPLITUDE;
    }

    // Tail sway — always when visible
    if (cat.group.visible) {
      cat.segments.tail.rotation.z = Math.sin(t * TAIL_SWAY_SPEED) * TAIL_SWAY_AMPLITUDE;
    }
  }

  // --- Update all cats ---

  updateCats(dt) {
    for (const cat of this.cats) {
      cat.timer -= dt;

      switch (cat.state) {
        case CAT_STATE.HIDING:
          if (cat.timer <= 0) this._catEnterPeeking(cat);
          break;

        case CAT_STATE.PEEKING:
          if (cat.timer <= 0) this._catEnterJumping(cat);
          break;

        case CAT_STATE.JUMPING: {
          const t = 1 - cat.timer / JUMP_DURATION;
          const ct = Math.min(1, Math.max(0, t));

          cat.group.position.x = cat.jumpStart.x + (cat.jumpEnd.x - cat.jumpStart.x) * ct;
          cat.group.position.z = cat.jumpStart.z + (cat.jumpEnd.z - cat.jumpStart.z) * ct;
          const baseY = cat.jumpStart.y + (cat.jumpEnd.y - cat.jumpStart.y) * ct;
          cat.group.position.y = baseY + 0.4 * 4 * ct * (1 - ct);

          if (cat.timer <= 0) {
            cat.spot = cat.nextSpot;
            const s = HIDE_SPOTS[cat.spot];
            cat.group.position.set(s.pos[0], s.pos[1] + s.size[1] / 2, s.pos[2]);
            this._catEnterHiding(cat);
          }
          break;
        }
      }

      // Animate
      this._animateCat(cat, dt);
    }
  }

  // --- Capture logic ---

  attemptCapture() {
    if (this.state !== STATE.PLAYING) return;
    if (!this.hasGaze) return;

    // Gaze frame axes
    const gx = this.gazeDir.x, gy = this.gazeDir.y, gz = this.gazeDir.z;
    let rx = -gz, ry = 0, rz = gx;
    const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (rLen < 0.001) return;
    rx /= rLen; ry /= rLen; rz /= rLen;
    const ux = ry * gz - rz * gy;
    const uy = rz * gx - rx * gz;
    const uz = rx * gy - ry * gx;

    const halfW = VIEWFINDER_W / 2;
    const halfH = VIEWFINDER_H / 2;

    let captured = false;

    for (const cat of this.cats) {
      if (!cat.group.visible) continue;

      for (const name of SEGMENT_NAMES) {
        if (cat.captured.has(name)) continue;
        const seg = cat.segments[name];
        if (!seg || !seg.visible) continue;

        seg.getWorldPosition(this._tmpVec);
        const dx = this._tmpVec.x - this.gazeOrigin.x;
        const dy = this._tmpVec.y - this.gazeOrigin.y;
        const dz = this._tmpVec.z - this.gazeOrigin.z;

        const fwd = dx * gx + dy * gy + dz * gz;
        if (fwd <= 0.1) continue;

        const scale = VIEWFINDER_DEPTH / fwd;
        const projX = (dx * rx + dy * ry + dz * rz) * scale;
        const projY = (dx * ux + dy * uy + dz * uz) * scale;

        const hitR = (SEGMENT_HIT_RADIUS[name] || 0.04) * scale;
        if (Math.abs(projX) <= halfW + hitR && Math.abs(projY) <= halfH + hitR) {
          cat.captured.add(name);
          seg.material.color.setHex(0x44ff66);
          seg.material.emissive = new THREE.Color(0x44ff66);
          seg.material.emissiveIntensity = 0.6;
          seg.getWorldPosition(this._tmpVec2);
          this.spawnParticles(this._tmpVec2);
          captured = true;
        }
      }
    }

    if (captured) {
      this.flashTimer = 0.15;
      this.viewfinder.material.color.setHex(0xffffff);
      this.updateScoreboard();

      // Check level complete
      const allCaptured = this.cats.every(c => c.captured.size >= 7);
      if (allCaptured) {
        if (this.level < LEVEL_CONFIG.length - 1) {
          // Level complete — advance
          this.state = STATE.LEVEL_COMPLETE;
          this.stateTimer = 0;
          // Victory dance for current cats
          for (const cat of this.cats) {
            cat.group.visible = true;
            this._showAllCatSegments(cat);
          }
        } else {
          // Final win
          this.state = STATE.WIN;
          this.stateTimer = 0;
          for (const cat of this.cats) {
            cat.group.visible = true;
            this._showAllCatSegments(cat);
          }
        }
        this.updateScoreboard();
      }
    }
  }

  // --- Main update ---

  update(dt, hands, frame, refSpace, session) {
    if (dt <= 0 || dt > 0.1) return;

    this._animTime += dt;

    this.extractGaze(frame, refSpace, session);

    const leftPinch = this.detectPinch(hands[0]);
    const rightPinch = this.detectPinch(hands[1]);
    this.wasPinching = this.isPinching;
    this.isPinching = leftPinch || rightPinch;
    const justPinched = (this.isPinching && !this.wasPinching) || this._selectTriggered;
    this._selectTriggered = false;

    // Viewfinder
    this.viewfinder.visible = false;
    if (this.hasGaze && this.state === STATE.PLAYING) {
      const tx = this.gazeOrigin.x + this.gazeDir.x * VIEWFINDER_DEPTH;
      const ty = this.gazeOrigin.y + this.gazeDir.y * VIEWFINDER_DEPTH;
      const tz = this.gazeOrigin.z + this.gazeDir.z * VIEWFINDER_DEPTH;
      this._viewfinderTarget.lerp(this._tmpVec.set(tx, ty, tz), GAZE_LERP);
      this.viewfinder.position.copy(this._viewfinderTarget);
      this.viewfinder.lookAt(this.gazeOrigin);
      this.viewfinder.visible = true;
    }

    // Flash
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      const flashScale = 1.0 + 0.3 * (this.flashTimer / 0.15);
      this.viewfinder.scale.set(flashScale, flashScale, 1);
      if (this.flashTimer <= 0) {
        this.viewfinder.material.color.setHex(0x00ff00);
        this.viewfinder.scale.set(1, 1, 1);
      }
    }

    this.updateParticles(dt);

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
          this.gameTime = 0;
          for (const cat of this.cats) this._catEnterHiding(cat);
          this.updateScoreboard();
        }
        break;

      case STATE.PLAYING:
        this.gameTime += dt;
        this.updateCats(dt);
        this._hudTimer += dt;
        if (this._hudTimer >= 0.2) {
          this._hudTimer = 0;
          this.updateScoreboard();
        }
        if (justPinched) this.attemptCapture();
        break;

      case STATE.LEVEL_COMPLETE:
        this.stateTimer += dt;
        // Spin cats during celebration
        for (const cat of this.cats) {
          cat.group.rotation.y += dt * 3;
          this._animateCat(cat, dt);
        }
        if (this.stateTimer >= LEVEL_COMPLETE_DURATION) {
          // Stop spinning
          for (const cat of this.cats) cat.group.rotation.y = 0;
          // Advance to next level
          this._setupLevel(this.level + 1);
          this.state = STATE.COUNTDOWN;
          this.stateTimer = 0;
          this.updateScoreboard();
        }
        break;

      case STATE.WIN:
        this.stateTimer += dt;
        for (const cat of this.cats) {
          cat.group.rotation.y += dt * 3;
          this._animateCat(cat, dt);
        }
        if (this.stateTimer > 2 && justPinched) this._resetGame();
        break;
    }
  }

  _resetGame() {
    this.state = STATE.WAITING;
    this.stateTimer = 0;
    this.gameTime = 0;
    this.flashTimer = 0;
    this._animTime = 0;
    // Remove current cats and set up level 1
    this._setupLevel(0);
    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }
    this.updateScoreboard();
  }

  // --- Cleanup ---

  destroy() {
    if (this.floor) this.scene.remove(this.floor);
    if (this.furnitureGroup) this.scene.remove(this.furnitureGroup);
    for (const cat of this.cats) this.scene.remove(cat.group);
    if (this.viewfinder) this.scene.remove(this.viewfinder);
    if (this.scoreboard) this.scene.remove(this.scoreboard);
    for (const p of this.particles) this.scene.remove(p.mesh);
  }
}
