import * as THREE from 'three';

// --- Constants ---

const TRACK_LENGTH = 8.0;
const TRACK_WIDTH = 3.0;
const FINISH_Z = -0.3;
const START_Z = FINISH_Z - TRACK_LENGTH;
const TRACK_Y = -0.5;

const ENEMY_COUNT = 30;
const ENEMY_RADIUS = 0.08;
const ENEMY_HEIGHT = 0.2;

const GAME_DURATION = 120; // 2 minutes
const COUNTDOWN_SECS = 3;
const MAX_CROSSED = 15; // lose if >= 15 cross
const INITIAL_GREEN_PERIOD = 3.0; // forced green light at game start

const COOLDOWN_DURATION = 5.0; // seconds between red-light activations
const MAX_RED_DURATION = 10.0; // max continuous red-light
const PENALTY_FREE_TIME = 5.0; // free movement penalty for exceeding 10s
const GRACE_PERIOD = 0.4; // seconds for enemies to freeze after red triggers

const GDY_DEADZONE_UP = 0.259; // sin(15°) — upper boundary of red zone
const GDY_DEADZONE_DOWN = 0.423; // sin(25°) — lower boundary of red zone (15° + 10° extra)

const WALK_MIN = 0.12;
const WALK_MAX = 0.22;
const RUN_SPEED = 0.3;
const JUMP_SPEED = 0.35;
const JUMP_HEIGHT = 0.15;
const JUMP_DURATION = 0.5;

const HUD_INTERVAL = 0.1; // redraw HUD at ~10fps

const ENEMY_STATE = {
  IDLE: 0,
  WALKING: 1,
  RUNNING: 2,
  JUMPING: 3,
  HIDING: 4,
  FROZEN: 5,
  DYING: 6,
  DEAD: 7,
  FINISHED: 8,
};

const GAME_STATE = {
  WAITING: 0,
  COUNTDOWN: 1,
  PLAYING: 2,
  GAME_OVER: 3,
};

// --- RedLightGreenLight class ---

export class RedLightGreenLight {
  constructor(scene) {
    this.scene = scene;
    this._objects = [];

    this.gameState = GAME_STATE.WAITING;
    this.stateTimer = 0;
    this.gameTimer = 0;

    // Gaze
    this.gazeDir = new THREE.Vector3(0, 0, -1);
    this.hasGaze = false;
    this.gdy = 0;
    this._isPinching = false;
    this._wasPinching = false;
    this._tmpV1 = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();

    // Light state
    this.isRedLight = false;
    this.redLightTimer = 0;
    this.cooldownTimer = 0;
    this.graceTimer = 0;
    this.penaltyTimer = 0;
    this.initialGreenTimer = 0;

    // Score
    this.enemiesCrossed = 0;
    this.enemiesKilled = 0;
    this._killFlashTimer = 0;

    // HUD throttle
    this._hudTimer = 0;
    this._hudDirty = true;

    // Temp vectors
    this._tmpVec = new THREE.Vector3();

    // Build scene
    this._buildTrack();
    this._buildEnemies();
    this._buildHUD();
  }

  // --- Track ---

  _buildTrack() {
    // Ground plane — extends 2m behind start line so back rows have ground
    const groundDepth = TRACK_LENGTH + 2.0;
    const groundGeo = new THREE.PlaneGeometry(TRACK_WIDTH, groundDepth);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0x334455,
      roughness: 0.8,
    });
    this.ground = new THREE.Mesh(groundGeo, groundMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, TRACK_Y, FINISH_Z - groundDepth / 2);
    this.scene.add(this.ground);
    this._objects.push(this.ground);

    // Track ambient light (changes color with red/green state)
    this._trackLight = new THREE.PointLight(0x44ff44, 0.8, 12);
    this._trackLight.position.set(0, TRACK_Y + 1.5, FINISH_Z - TRACK_LENGTH / 2);
    this.scene.add(this._trackLight);
    this._objects.push(this._trackLight);

    // Lane lines
    const lineMat = new THREE.MeshBasicMaterial({ color: 0x667788 });
    for (let i = -1; i <= 1; i++) {
      const line = new THREE.Mesh(
        new THREE.BoxGeometry(0.02, 0.005, TRACK_LENGTH),
        lineMat,
      );
      line.position.set(i * (TRACK_WIDTH / 3), TRACK_Y + 0.003, FINISH_Z - TRACK_LENGTH / 2);
      this.scene.add(line);
      this._objects.push(line);
    }

    // Finish line (red stripe at player's feet)
    const finishGeo = new THREE.BoxGeometry(TRACK_WIDTH, 0.006, 0.08);
    const finishMat = new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff2222, emissiveIntensity: 0.3 });
    this.finishLine = new THREE.Mesh(finishGeo, finishMat);
    this.finishLine.position.set(0, TRACK_Y + 0.004, FINISH_Z);
    this.scene.add(this.finishLine);
    this._objects.push(this.finishLine);

    // Start line (white stripe)
    const startGeo = new THREE.BoxGeometry(TRACK_WIDTH, 0.006, 0.06);
    const startMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.2 });
    this.startLine = new THREE.Mesh(startGeo, startMat);
    this.startLine.position.set(0, TRACK_Y + 0.004, START_Z);
    this.scene.add(this.startLine);
    this._objects.push(this.startLine);

    // Side walls (low) — extend behind start line to match ground
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x445566 });
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.15, groundDepth),
        wallMat,
      );
      wall.position.set(side * TRACK_WIDTH / 2, TRACK_Y + 0.075, FINISH_Z - groundDepth / 2);
      this.scene.add(wall);
      this._objects.push(wall);
    }

    // --- Signal beacon at far end (big glowing panel behind start line) ---
    const beaconMat = new THREE.MeshStandardMaterial({
      color: 0x44ff44, emissive: 0x44ff44, emissiveIntensity: 0.8,
      roughness: 0.3,
    });
    this._beaconMat = beaconMat;
    const beacon = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH * 0.8, 1.2, 0.05),
      beaconMat,
    );
    beacon.position.set(0, TRACK_Y + 0.8, START_Z - 1.5);
    this.scene.add(beacon);
    this._objects.push(beacon);

    // Beacon backlight (bright point light behind the panel)
    this._beaconLight = new THREE.PointLight(0x44ff44, 2.0, 8);
    this._beaconLight.position.set(0, TRACK_Y + 0.8, START_Z - 1.3);
    this.scene.add(this._beaconLight);
    this._objects.push(this._beaconLight);

    // --- Side light strips (tall pillars at player end, always in peripheral view) ---
    this._sidePillars = [];
    this._sidePillarMats = [];
    const pillarH = 1.5;
    for (const side of [-1, 1]) {
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0x44ff44, emissive: 0x44ff44, emissiveIntensity: 0.6,
        roughness: 0.4,
      });
      this._sidePillarMats.push(pillarMat);
      const pillar = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, pillarH, 0.08),
        pillarMat,
      );
      // Place near finish line, slightly outside track — visible in peripheral vision
      pillar.position.set(side * (TRACK_WIDTH / 2 + 0.15), TRACK_Y + pillarH / 2, FINISH_Z + 0.1);
      this.scene.add(pillar);
      this._objects.push(pillar);
      this._sidePillars.push(pillar);

      // Point light on each pillar
      const pillarLight = new THREE.PointLight(0x44ff44, 0.6, 4);
      pillarLight.position.set(side * (TRACK_WIDTH / 2 + 0.15), TRACK_Y + pillarH, FINISH_Z + 0.1);
      this.scene.add(pillarLight);
      this._objects.push(pillarLight);
      this._sidePillars.push(pillarLight); // reuse array for update
    }

    // --- Ground edge strips (colored bars along track edges) ---
    this._edgeStripMats = [];
    for (const side of [-1, 1]) {
      const stripMat = new THREE.MeshStandardMaterial({
        color: 0x44ff44, emissive: 0x44ff44, emissiveIntensity: 0.4,
      });
      this._edgeStripMats.push(stripMat);
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.01, TRACK_LENGTH),
        stripMat,
      );
      strip.position.set(side * (TRACK_WIDTH / 2 - 0.03), TRACK_Y + 0.006, FINISH_Z - TRACK_LENGTH / 2);
      this.scene.add(strip);
      this._objects.push(strip);
    }
  }

  // --- Enemies ---

  _buildEnemies() {
    this.enemies = [];
    const bodyGeo = new THREE.CapsuleGeometry(ENEMY_RADIUS, ENEMY_HEIGHT - ENEMY_RADIUS * 2, 4, 8);
    const eyeGeo = new THREE.SphereGeometry(0.015, 6, 4);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111111 });

    for (let i = 0; i < ENEMY_COUNT; i++) {
      const hue = 0.05 + Math.random() * 0.55;
      const color = new THREE.Color().setHSL(hue, 0.7, 0.55);
      const mat = new THREE.MeshStandardMaterial({ color });
      const group = new THREE.Group();

      const body = new THREE.Mesh(bodyGeo, mat.clone());
      body.position.y = ENEMY_HEIGHT / 2;
      group.add(body);

      // Eyes
      const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
      eyeL.position.set(-0.03, ENEMY_HEIGHT * 0.75, ENEMY_RADIUS * 0.9);
      group.add(eyeL);
      const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
      eyeR.position.set(0.03, ENEMY_HEIGHT * 0.75, ENEMY_RADIUS * 0.9);
      group.add(eyeR);

      // Position in rows at start
      const row = Math.floor(i / 6);
      const col = i % 6;
      const x = (col - 2.5) * (TRACK_WIDTH / 7) + (Math.random() - 0.5) * 0.1;
      const z = START_Z - 0.2 - row * 0.35 + (Math.random() - 0.5) * 0.1;
      group.position.set(x, TRACK_Y, z);

      this.scene.add(group);
      this._objects.push(group);

      const isReckless = Math.random() < 0.25;
      this.enemies.push({
        group,
        body,
        state: ENEMY_STATE.IDLE,
        baseSpeed: WALK_MIN + Math.random() * (WALK_MAX - WALK_MIN),
        speed: 0,
        isReckless,
        // Jump state
        jumpTimer: 0,
        jumpStartY: TRACK_Y,
        // Behavior timers
        actionTimer: 0.5 + Math.random() * 2,
        // Death animation
        deathTimer: 0,
        deathStartY: TRACK_Y,
        // Original color
        origColor: body.material.color.clone(),
        // Grace tracking
        graceStarted: false,
      });
    }
  }

  // --- HUD ---

  _buildHUD() {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 320;
    this._hudCanvas = canvas;
    this._hudCtx = canvas.getContext('2d');

    const texture = new THREE.CanvasTexture(canvas);
    this._hudTexture = texture;

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: texture, transparent: true }),
    );
    sprite.scale.set(0.9, 0.56, 1);
    sprite.position.set(0, 1.1, -1.5);
    this.scene.add(sprite);
    this._objects.push(sprite);
    this._hudSprite = sprite;

    this._hudDirty = true;
    this._drawHUD();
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

  _drawHUD() {
    const ctx = this._hudCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, 512, 320);

    // Background
    ctx.fillStyle = 'rgba(10, 5, 20, 0.85)';
    this._roundRect(ctx, 8, 8, 496, 304, 16);
    ctx.fill();

    // Border — red or green based on light state
    const borderColor = this.isRedLight ? 'rgba(255, 50, 50, 0.8)' : 'rgba(50, 255, 50, 0.8)';
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 4;
    this._roundRect(ctx, 8, 8, 496, 304, 16);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (this.gameState === GAME_STATE.WAITING) {
      ctx.font = 'bold 36px Arial';
      ctx.fillStyle = '#ff4444';
      ctx.shadowColor = '#ff4444';
      ctx.shadowBlur = 10;
      ctx.fillText('RED LIGHT', 256, 50);
      ctx.fillStyle = '#44ff44';
      ctx.shadowColor = '#44ff44';
      ctx.fillText('GREEN LIGHT', 256, 95);
      ctx.shadowBlur = 0;

      ctx.font = '22px Arial';
      ctx.fillStyle = '#aaccee';
      ctx.fillText('Look STRAIGHT = Red Light (freeze)', 256, 145);
      ctx.fillText('Look AWAY = Green Light (enemies move)', 256, 175);
      ctx.fillText(`Stop ${MAX_CROSSED}+ from crossing the line!`, 256, 215);

      ctx.font = 'bold 28px Arial';
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('Pinch right hand to start!', 256, 270);

    } else if (this.gameState === GAME_STATE.COUNTDOWN) {
      ctx.font = 'bold 36px Arial';
      ctx.fillStyle = '#ff4444';
      ctx.shadowColor = '#ff4444';
      ctx.shadowBlur = 10;
      ctx.fillText('RED LIGHT GREEN LIGHT', 256, 60);
      ctx.shadowBlur = 0;

      ctx.shadowColor = '#ffaa00';
      ctx.shadowBlur = 15;
      ctx.font = 'bold 80px Arial';
      ctx.fillStyle = '#ffffff';
      const cd = Math.ceil(COUNTDOWN_SECS - this.stateTimer);
      ctx.fillText(cd > 0 ? `${cd}` : 'GO!', 256, 170);
      ctx.shadowBlur = 0;

    } else if (this.gameState === GAME_STATE.PLAYING) {
      // State indicator (big)
      const stateLabel = this.isRedLight ? 'RED LIGHT' : 'GREEN LIGHT';
      const stateColor = this.isRedLight ? '#ff3333' : '#33ff33';
      ctx.font = 'bold 42px Arial';
      ctx.fillStyle = stateColor;
      ctx.shadowColor = stateColor;
      ctx.shadowBlur = 15;
      ctx.fillText(stateLabel, 256, 45);
      ctx.shadowBlur = 0;

      // Timer
      const timeLeft = Math.max(0, GAME_DURATION - this.gameTimer);
      const mins = Math.floor(timeLeft / 60);
      const secs = Math.floor(timeLeft % 60);
      ctx.font = 'bold 30px Arial';
      ctx.fillStyle = timeLeft < 30 ? '#ff8844' : '#ffffff';
      ctx.fillText(`${mins}:${secs.toString().padStart(2, '0')}`, 256, 95);

      // Enemy counts — flash on kill
      const alive = this.enemies.filter(e =>
        e.state !== ENEMY_STATE.DEAD && e.state !== ENEMY_STATE.FINISHED
      ).length;
      ctx.font = '24px Arial';
      const elimColor = this._killFlashTimer > 0 ? '#ff4444' : '#aaccee';
      ctx.fillStyle = elimColor;
      if (this._killFlashTimer > 0) {
        ctx.shadowColor = '#ff4444';
        ctx.shadowBlur = 10;
      }
      ctx.fillText(`Alive: ${alive}  |  Eliminated: ${this.enemiesKilled}`, 256, 140);
      ctx.shadowBlur = 0;

      // Crossed counter (critical)
      ctx.font = 'bold 28px Arial';
      ctx.fillStyle = this.enemiesCrossed >= MAX_CROSSED - 3 ? '#ff4444' : '#ffaa44';
      ctx.fillText(`Crossed: ${this.enemiesCrossed} / ${MAX_CROSSED}`, 256, 180);

      // Cooldown / duration bar
      if (this.initialGreenTimer > 0) {
        ctx.font = 'bold 20px Arial';
        ctx.fillStyle = '#44ff88';
        ctx.fillText(`Green light! ${this.initialGreenTimer.toFixed(1)}s`, 256, 235);
      } else if (this.isRedLight) {
        // Red light duration bar
        const pct = Math.min(1, this.redLightTimer / MAX_RED_DURATION);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        this._roundRect(ctx, 100, 210, 312, 14, 7);
        ctx.fill();
        ctx.fillStyle = pct > 0.8 ? 'rgba(255, 80, 80, 0.8)' : 'rgba(255, 200, 50, 0.6)';
        this._roundRect(ctx, 100, 210, 312 * pct, 14, 7);
        ctx.fill();
        ctx.font = '16px Arial';
        ctx.fillStyle = '#ffcccc';
        ctx.fillText(`Red light: ${Math.max(0, MAX_RED_DURATION - this.redLightTimer).toFixed(1)}s`, 256, 245);
      } else if (this.cooldownTimer > 0) {
        const pct = 1 - this.cooldownTimer / COOLDOWN_DURATION;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        this._roundRect(ctx, 100, 210, 312, 14, 7);
        ctx.fill();
        ctx.fillStyle = 'rgba(100, 200, 255, 0.5)';
        this._roundRect(ctx, 100, 210, 312 * pct, 14, 7);
        ctx.fill();
        ctx.font = '16px Arial';
        ctx.fillStyle = '#aaccee';
        ctx.fillText(`Cooldown: ${this.cooldownTimer.toFixed(1)}s`, 256, 245);
      } else if (this.penaltyTimer > 0) {
        ctx.font = 'bold 20px Arial';
        ctx.fillStyle = '#ff6644';
        ctx.fillText(`PENALTY! Free move: ${this.penaltyTimer.toFixed(1)}s`, 256, 235);
      } else {
        ctx.font = '16px Arial';
        ctx.fillStyle = '#88ff88';
        ctx.fillText('Look STRAIGHT to activate Red Light!', 256, 235);
      }

      // Gaze zone indicator — center band is red (15° up, 25° down), edges are green
      const zoneY = 280;
      const barX = 120, barW = 272;
      // gdy range: -0.7 (up) to 0.5 (down), total 1.2
      // Center (gdy=0) maps to normalized = 0.7/1.2 ≈ 0.583
      const leftSplit = barX + barW * (0.7 - GDY_DEADZONE_UP) / 1.2;
      const rightSplit = barX + barW * (0.7 + GDY_DEADZONE_DOWN) / 1.2;
      // Green zones (edges)
      ctx.fillStyle = 'rgba(0,180,0,0.25)';
      ctx.fillRect(barX, zoneY, leftSplit - barX, 20);
      ctx.fillRect(rightSplit, zoneY, barX + barW - rightSplit, 20);
      // Red zone (center)
      ctx.fillStyle = 'rgba(180,0,0,0.3)';
      ctx.fillRect(leftSplit, zoneY, rightSplit - leftSplit, 20);
      // Split lines
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      for (const sx of [leftSplit, rightSplit]) {
        ctx.beginPath();
        ctx.moveTo(sx, zoneY);
        ctx.lineTo(sx, zoneY + 20);
        ctx.stroke();
      }
      // Labels
      ctx.font = '11px Arial';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#66ff66';
      ctx.fillText('UP', barX + (leftSplit - barX) / 2, zoneY + 14);
      ctx.fillStyle = '#ff6666';
      ctx.fillText('RED', (leftSplit + rightSplit) / 2, zoneY + 14);
      ctx.fillStyle = '#66ff66';
      ctx.fillText('DOWN', rightSplit + (barX + barW - rightSplit) / 2, zoneY + 14);
      // Current gaze marker
      if (this.hasGaze) {
        const normalized = Math.max(0, Math.min(1, (this.gdy + 0.7) / 1.2));
        const markerX = barX + barW * normalized;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(markerX, zoneY + 10, 5, 0, Math.PI * 2);
        ctx.fill();
      }

    } else if (this.gameState === GAME_STATE.GAME_OVER) {
      const won = this.enemiesCrossed < MAX_CROSSED;
      ctx.font = 'bold 48px Arial';
      ctx.shadowBlur = 15;
      if (won) {
        ctx.fillStyle = '#44ff66';
        ctx.shadowColor = '#44ff66';
        ctx.fillText('YOU WIN!', 256, 60);
      } else {
        ctx.fillStyle = '#ff4444';
        ctx.shadowColor = '#ff4444';
        ctx.fillText('GAME OVER', 256, 60);
      }
      ctx.shadowBlur = 0;

      ctx.font = '26px Arial';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`Enemies crossed: ${this.enemiesCrossed}`, 256, 120);
      ctx.fillText(`Enemies eliminated: ${this.enemiesKilled}`, 256, 155);

      const timeUsed = Math.min(GAME_DURATION, this.gameTimer);
      const mins = Math.floor(timeUsed / 60);
      const secs = Math.floor(timeUsed % 60);
      ctx.fillStyle = '#aaccee';
      ctx.fillText(`Time: ${mins}:${secs.toString().padStart(2, '0')}`, 256, 195);

      ctx.font = 'bold 24px Arial';
      ctx.fillStyle = '#ffcc00';
      ctx.fillText('Pinch right hand to play again!', 256, 260);
    }

    if (this._hudTexture) this._hudTexture.needsUpdate = true;
  }

  // --- Gaze extraction ---

  _extractGaze(frame, refSpace, session) {
    this.hasGaze = false;
    if (!frame || !refSpace || !session) return;
    for (const src of session.inputSources) {
      if (src.targetRayMode === 'gaze') {
        const pose = frame.getPose(src.targetRaySpace, refSpace);
        if (pose) {
          this.hasGaze = true;
          const m = pose.transform.matrix;
          let gdx = -m[8], gdy = -m[9], gdz = -m[10];
          const len = Math.sqrt(gdx * gdx + gdy * gdy + gdz * gdz);
          if (len > 0.001) { gdx /= len; gdy /= len; gdz /= len; }
          this.gazeDir.set(gdx, gdy, gdz);
          this.gdy = gdy;
        }
        break;
      }
    }
  }

  _detectPinch(hand) {
    if (!hand || !hand.joints) return false;
    const thumbTip = hand.joints['thumb-tip'];
    const indexTip = hand.joints['index-finger-tip'];
    if (!thumbTip || !indexTip) return false;
    thumbTip.getWorldPosition(this._tmpV1);
    indexTip.getWorldPosition(this._tmpV2);
    return this._tmpV1.distanceTo(this._tmpV2) < 0.02;
  }

  // --- Track lighting ---

  _updateTrackLighting() {
    if (!this._trackLight) return;

    const red = 0xff3333;
    const green = 0x33ff33;
    const dimRed = 0x330000;
    const dimGreen = 0x003300;

    if (this.gameState !== GAME_STATE.PLAYING) {
      // Neutral state — dim everything
      this._trackLight.color.setHex(0x445566);
      this._trackLight.intensity = 0.3;
      this.ground.material.emissive.setHex(0x000000);
      this.ground.material.emissiveIntensity = 0;
      this._beaconMat.color.setHex(0x333333);
      this._beaconMat.emissive.setHex(0x222222);
      this._beaconMat.emissiveIntensity = 0.2;
      this._beaconLight.color.setHex(0x445566);
      this._beaconLight.intensity = 0.3;
      for (const mat of this._sidePillarMats) {
        mat.color.setHex(0x333333);
        mat.emissive.setHex(0x222222);
        mat.emissiveIntensity = 0.2;
      }
      for (const mat of this._edgeStripMats) {
        mat.color.setHex(0x333333);
        mat.emissive.setHex(0x222222);
        mat.emissiveIntensity = 0.2;
      }
      // Dim side pillar lights
      for (let i = 0; i < this._sidePillars.length; i++) {
        const obj = this._sidePillars[i];
        if (obj.isLight) { obj.color.setHex(0x445566); obj.intensity = 0.1; }
      }
      return;
    }

    const hex = this.isRedLight ? red : green;
    const dimHex = this.isRedLight ? dimRed : dimGreen;
    const intensity = this.isRedLight ? 1.2 : 0.8;

    // Track overhead light
    this._trackLight.color.setHex(hex);
    this._trackLight.intensity = intensity;

    // Ground emissive
    this.ground.material.emissive.setHex(dimHex);
    this.ground.material.emissiveIntensity = this.isRedLight ? 0.15 : 0.1;

    // Beacon panel
    this._beaconMat.color.setHex(hex);
    this._beaconMat.emissive.setHex(hex);
    this._beaconMat.emissiveIntensity = this.isRedLight ? 1.0 : 0.8;

    // Beacon backlight
    this._beaconLight.color.setHex(hex);
    this._beaconLight.intensity = this.isRedLight ? 3.0 : 2.0;

    // Side pillars
    for (const mat of this._sidePillarMats) {
      mat.color.setHex(hex);
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = this.isRedLight ? 0.8 : 0.6;
    }
    for (let i = 0; i < this._sidePillars.length; i++) {
      const obj = this._sidePillars[i];
      if (obj.isLight) {
        obj.color.setHex(hex);
        obj.intensity = this.isRedLight ? 1.0 : 0.6;
      }
    }

    // Edge strips along track
    for (const mat of this._edgeStripMats) {
      mat.color.setHex(hex);
      mat.emissive.setHex(hex);
      mat.emissiveIntensity = this.isRedLight ? 0.6 : 0.4;
    }
  }

  // --- Light state logic ---

  _updateLightState(dt) {
    // Initial forced green period — no red light allowed
    if (this.initialGreenTimer > 0) {
      this.initialGreenTimer -= dt;
      if (this.initialGreenTimer < 0) this.initialGreenTimer = 0;
      this.isRedLight = false;
      return;
    }

    // Penalty phase — enemies get free movement
    if (this.penaltyTimer > 0) {
      this.penaltyTimer -= dt;
      this.isRedLight = false;
      if (this.penaltyTimer <= 0) {
        this.penaltyTimer = 0;
        this.cooldownTimer = COOLDOWN_DURATION;
      }
      return;
    }

    const lookingStraight = this.hasGaze && this.gdy > -GDY_DEADZONE_UP && this.gdy < GDY_DEADZONE_DOWN;

    if (this.isRedLight) {
      this.redLightTimer += dt;

      // Check if exceeded max duration
      if (this.redLightTimer >= MAX_RED_DURATION) {
        this.isRedLight = false;
        this.penaltyTimer = PENALTY_FREE_TIME;
        this.graceTimer = 0;
        return;
      }

      // Player looked away — end red light
      if (!lookingStraight) {
        this.isRedLight = false;
        this.cooldownTimer = COOLDOWN_DURATION;
        this.graceTimer = 0;
      }
    } else {
      // Cooldown
      if (this.cooldownTimer > 0) {
        this.cooldownTimer -= dt;
        if (this.cooldownTimer < 0) this.cooldownTimer = 0;
      }

      // Activate red light if looking straight and cooldown is done
      if (lookingStraight && this.cooldownTimer <= 0) {
        this.isRedLight = true;
        this.redLightTimer = 0;
        this.graceTimer = GRACE_PERIOD;

        // Mark moving enemies for grace period tracking (not idle/hiding)
        for (const e of this.enemies) {
          if (e.state === ENEMY_STATE.WALKING || e.state === ENEMY_STATE.RUNNING ||
              e.state === ENEMY_STATE.JUMPING) {
            e.graceStarted = true;
          } else {
            // Idle/hiding enemies freeze immediately without risk
            e.graceStarted = false;
            if (e.state === ENEMY_STATE.IDLE || e.state === ENEMY_STATE.HIDING) {
              e.state = ENEMY_STATE.FROZEN;
              e.speed = 0;
              e.body.material.color.setHex(0x6688bb);
              e.body.material.emissive.setHex(0x223344);
              e.body.material.emissiveIntensity = 0.3;
            }
          }
        }
      }
    }

    // Tick grace timer
    if (this.graceTimer > 0) {
      this.graceTimer -= dt;
      if (this.graceTimer < 0) this.graceTimer = 0;
    }
  }

  // --- Enemy AI ---

  _updateEnemies(dt) {
    for (const e of this.enemies) {
      switch (e.state) {
        case ENEMY_STATE.DEAD:
        case ENEMY_STATE.FINISHED:
          continue;

        case ENEMY_STATE.DYING:
          this._updateDying(e, dt);
          continue;

        case ENEMY_STATE.FROZEN:
          // Stay frozen until green light
          if (!this.isRedLight) {
            e.state = ENEMY_STATE.IDLE;
            e.actionTimer = 0.2 + Math.random() * 0.5;
            e.body.material.color.copy(e.origColor);
            e.body.material.emissive.setHex(0x000000);
            e.body.material.emissiveIntensity = 0;
          }
          continue;

        default:
          break;
      }

      if (this.isRedLight) {
        this._handleRedLight(e, dt);
      } else {
        this._handleGreenLight(e, dt);
      }

      // Check finish line
      if (e.state !== ENEMY_STATE.DEAD && e.state !== ENEMY_STATE.DYING &&
          e.state !== ENEMY_STATE.FINISHED && e.group.position.z >= FINISH_Z) {
        e.state = ENEMY_STATE.FINISHED;
        e.group.visible = false;
        this.enemiesCrossed++;
      }
    }
  }

  _handleRedLight(e, dt) {
    // Grace period — moving enemies can still move briefly
    if (this.graceTimer > 0) {
      this._moveForward(e, dt);
      return;
    }

    // Grace period just ended — check if enemy freezes or gets caught
    if (e.graceStarted) {
      e.graceStarted = false;

      // Jumping enemies always get caught
      if (e.state === ENEMY_STATE.JUMPING) {
        this._killEnemy(e);
        return;
      }

      // Chance to fail to freeze based on speed and recklessness
      let catchChance = 0.2;
      if (e.state === ENEMY_STATE.RUNNING) catchChance = 0.35;
      if (e.isReckless) catchChance += 0.15;

      if (Math.random() < catchChance) {
        this._killEnemy(e);
        return;
      }

      // Successfully freeze
      e.state = ENEMY_STATE.FROZEN;
      e.speed = 0;
      e.body.material.color.setHex(0x6688bb);
      e.body.material.emissive.setHex(0x223344);
      e.body.material.emissiveIntensity = 0.3;
    }
  }

  _handleGreenLight(e, dt) {
    e.actionTimer -= dt;

    switch (e.state) {
      case ENEMY_STATE.IDLE:
        if (e.actionTimer <= 0) {
          // Decide next action — reckless enemies run/jump more
          const roll = Math.random();
          if (e.isReckless) {
            // Reckless: less walking, more running/jumping
            if (roll < 0.3) {
              e.state = ENEMY_STATE.WALKING;
              e.speed = e.baseSpeed;
              e.actionTimer = 1.0 + Math.random() * 1.5;
            } else if (roll < 0.65) {
              e.state = ENEMY_STATE.RUNNING;
              e.speed = RUN_SPEED + 0.05;
              e.actionTimer = 0.5 + Math.random() * 1.0;
            } else if (roll < 0.85) {
              e.state = ENEMY_STATE.JUMPING;
              e.speed = JUMP_SPEED;
              e.jumpTimer = 0;
              e.jumpStartY = e.group.position.y;
              e.actionTimer = JUMP_DURATION;
            } else {
              e.state = ENEMY_STATE.HIDING;
              e.speed = 0;
              e.actionTimer = 0.3 + Math.random() * 0.8;
            }
          } else {
            // Normal: mostly walking
            if (roll < 0.55) {
              e.state = ENEMY_STATE.WALKING;
              e.speed = e.baseSpeed;
              e.actionTimer = 1.5 + Math.random() * 2;
            } else if (roll < 0.75) {
              e.state = ENEMY_STATE.RUNNING;
              e.speed = RUN_SPEED;
              e.actionTimer = 0.5 + Math.random() * 1.0;
            } else if (roll < 0.88) {
              e.state = ENEMY_STATE.JUMPING;
              e.speed = JUMP_SPEED;
              e.jumpTimer = 0;
              e.jumpStartY = e.group.position.y;
              e.actionTimer = JUMP_DURATION;
            } else {
              e.state = ENEMY_STATE.HIDING;
              e.speed = 0;
              e.actionTimer = 0.5 + Math.random() * 1.5;
            }
          }
        }
        break;

      case ENEMY_STATE.WALKING:
        this._moveForward(e, dt);
        if (e.actionTimer <= 0) {
          e.state = ENEMY_STATE.IDLE;
          e.actionTimer = 0.3 + Math.random() * 0.8;
        }
        break;

      case ENEMY_STATE.RUNNING:
        this._moveForward(e, dt);
        if (e.actionTimer <= 0) {
          e.state = ENEMY_STATE.IDLE;
          e.actionTimer = 0.5 + Math.random() * 1.0;
        }
        break;

      case ENEMY_STATE.JUMPING: {
        e.jumpTimer += dt;
        this._moveForward(e, dt);
        // Parabolic arc
        const t = e.jumpTimer / JUMP_DURATION;
        e.group.position.y = e.jumpStartY + JUMP_HEIGHT * 4 * t * (1 - t);
        if (e.actionTimer <= 0) {
          e.group.position.y = TRACK_Y;
          e.state = ENEMY_STATE.IDLE;
          e.actionTimer = 0.3 + Math.random() * 0.5;
        }
        break;
      }

      case ENEMY_STATE.HIDING:
        // Lateral drift toward a neighbor
        this._driftTowardNeighbor(e, dt);
        if (e.actionTimer <= 0) {
          e.state = ENEMY_STATE.IDLE;
          e.actionTimer = 0.3 + Math.random() * 0.5;
        }
        break;
    }
  }

  _moveForward(e, dt) {
    e.group.position.z += e.speed * dt;
    // Slight wobble for walking feel
    e.group.position.x += Math.sin(e.group.position.z * 15) * 0.001;
  }

  _driftTowardNeighbor(e, dt) {
    // Find nearest alive neighbor
    let nearestDist = Infinity;
    let nearestX = e.group.position.x;
    for (const other of this.enemies) {
      if (other === e || other.state === ENEMY_STATE.DEAD || other.state === ENEMY_STATE.FINISHED) continue;
      const dx = other.group.position.x - e.group.position.x;
      const dz = other.group.position.z - e.group.position.z;
      const dist = Math.sqrt(dx * dx + dz * dz);
      if (dist < nearestDist && dist > 0.05) {
        nearestDist = dist;
        nearestX = other.group.position.x;
      }
    }
    // Drift laterally, clamped to track bounds
    const diff = nearestX - e.group.position.x;
    if (Math.abs(diff) > 0.01) {
      e.group.position.x += Math.sign(diff) * Math.min(0.1 * dt, Math.abs(diff));
    }
    const halfW = TRACK_WIDTH / 2 - ENEMY_RADIUS;
    e.group.position.x = Math.max(-halfW, Math.min(halfW, e.group.position.x));
  }

  _killEnemy(e) {
    e.state = ENEMY_STATE.DYING;
    e.deathTimer = 0;
    e.deathStartY = e.group.position.y;
    e.speed = 0;
    e.body.material.color.setHex(0xff2222);
    e.body.material.emissive.setHex(0xff0000);
    e.body.material.emissiveIntensity = 0.5;
  }

  _updateDying(e, dt) {
    e.deathTimer += dt;
    // Flash, shrink, tilt, fade — start from where enemy was killed
    const t = e.deathTimer / 1.0; // 1 second death animation
    const scale = Math.max(0, 1 - t);
    e.group.scale.setScalar(scale);
    e.group.rotation.z = t * Math.PI * 0.5; // fall over
    e.group.position.y = e.deathStartY - t * 0.15;

    if (e.deathTimer >= 1.0) {
      e.state = ENEMY_STATE.DEAD;
      e.group.visible = false;
      this.enemiesKilled++;
      this._killFlashTimer = 0.5;
      this._hudDirty = true;
    }
  }

  // --- Game state machine ---

  _checkGameEnd() {
    if (this.enemiesCrossed >= MAX_CROSSED) {
      this.gameState = GAME_STATE.GAME_OVER;
      this.stateTimer = 0;
      return;
    }

    if (this.gameTimer >= GAME_DURATION) {
      this.gameState = GAME_STATE.GAME_OVER;
      this.stateTimer = 0;
      return;
    }

    // Check if all enemies are resolved (dead or finished)
    const allDone = this.enemies.every(e =>
      e.state === ENEMY_STATE.DEAD || e.state === ENEMY_STATE.FINISHED
    );
    if (allDone) {
      this.gameState = GAME_STATE.GAME_OVER;
      this.stateTimer = 0;
    }
  }

  _resetGame() {
    this.gameState = GAME_STATE.COUNTDOWN;
    this.stateTimer = 0;
    this.gameTimer = 0;
    this.enemiesCrossed = 0;
    this.enemiesKilled = 0;
    this._killFlashTimer = 0;
    this.isRedLight = false;
    this.redLightTimer = 0;
    this.cooldownTimer = 0;
    this.graceTimer = 0;
    this.penaltyTimer = 0;
    this.initialGreenTimer = INITIAL_GREEN_PERIOD;
    this._hudDirty = true;

    // Reset enemies
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      const row = Math.floor(i / 6);
      const col = i % 6;
      const x = (col - 2.5) * (TRACK_WIDTH / 7) + (Math.random() - 0.5) * 0.1;
      const z = START_Z - 0.2 - row * 0.35 + (Math.random() - 0.5) * 0.1;
      e.group.position.set(x, TRACK_Y, z);
      e.group.scale.setScalar(1);
      e.group.rotation.set(0, 0, 0);
      e.group.visible = true;
      e.state = ENEMY_STATE.IDLE;
      e.speed = 0;
      e.actionTimer = 0.5 + Math.random() * 2;
      e.deathTimer = 0;
      e.deathStartY = TRACK_Y;
      e.graceStarted = false;
      e.body.material.color.copy(e.origColor);
      e.body.material.emissive.setHex(0x000000);
      e.body.material.emissiveIntensity = 0;
    }
  }

  // --- Main update ---

  update(dt, hands, frame, refSpace, session) {
    if (dt <= 0 || dt > 0.1) return;

    this._extractGaze(frame, refSpace, session);

    // Right hand pinch detection
    this._wasPinching = this._isPinching;
    this._isPinching = hands && this._detectPinch(hands[1]);
    const justPinched = this._isPinching && !this._wasPinching;

    switch (this.gameState) {
      case GAME_STATE.WAITING:
        // Pinch right hand to start
        if (justPinched) {
          this._resetGame();
          this._hudDirty = true;
        }
        break;

      case GAME_STATE.COUNTDOWN:
        this.stateTimer += dt;
        this._hudDirty = true;
        if (this.stateTimer >= COUNTDOWN_SECS) {
          this.gameState = GAME_STATE.PLAYING;
          this.stateTimer = 0;
        }
        break;

      case GAME_STATE.PLAYING: {
        this.gameTimer += dt;
        const prevRedLight = this.isRedLight;
        this._updateLightState(dt);
        this._updateEnemies(dt);
        this._checkGameEnd();
        // Track kill flash
        if (this._killFlashTimer > 0) this._killFlashTimer -= dt;
        // Mark HUD dirty on state change or always (throttled below)
        if (this.isRedLight !== prevRedLight) this._hudDirty = true;
        break;
      }

      case GAME_STATE.GAME_OVER:
        this.stateTimer += dt;
        this._hudDirty = true;
        // Finish any in-progress death animations
        for (const e of this.enemies) {
          if (e.state === ENEMY_STATE.DYING) this._updateDying(e, dt);
        }
        // Pinch right hand to restart (after brief delay)
        if (this.stateTimer > 2 && justPinched) {
          this._resetGame();
        }
        break;
    }

    // Update track lighting every frame (cheap)
    this._updateTrackLighting();

    // Throttle HUD redraws to ~10fps
    this._hudTimer += dt;
    if (this._hudTimer >= HUD_INTERVAL || this._hudDirty) {
      this._hudTimer = 0;
      this._hudDirty = false;
      this._drawHUD();
    }
  }

  // --- Cleanup ---

  destroy() {
    for (const obj of this._objects) {
      this.scene.remove(obj);
    }
    this._objects = [];
    this.enemies = [];
  }
}
