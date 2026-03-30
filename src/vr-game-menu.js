import * as THREE from 'three';

// --- Constants (exported for testing) ---
export const PANEL_WIDTH = 0.5;
export const BUTTON_HEIGHT_WORLD = 0.16;
export const CANVAS_WIDTH = 512;
export const BUTTON_HEIGHT_PX = 160;
export const POKE_RADIUS = 0.06;
export const POKE_COOLDOWN = 0.8;
export const MENU_DISTANCE = 1.2;

/**
 * VRGameMenu — a floating 3D game selection panel in AR space.
 *
 * Supports three interaction modes:
 *   1. Finger poke — index finger tip enters button radius (auto-triggers)
 *   2. Controller ray — point at button, press trigger to select
 *   3. Hand ray — index finger pointing direction, pinch to select
 */
export class VRGameMenu {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.title = 'FastMotion';
    this.visible = false;
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
    this.pokeCooldown = 0;
    this._panelHeight = BUTTON_HEIGHT_WORLD;

    // Canvas for menu rendering
    this.canvas = document.createElement('canvas');
    this.canvas.width = CANVAS_WIDTH;
    this.canvas.height = BUTTON_HEIGHT_PX;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    const material = new THREE.MeshStandardMaterial({
      map: this.texture,
      transparent: true,
      opacity: 0.95,
    });

    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(PANEL_WIDTH, BUTTON_HEIGHT_WORLD),
      material,
    );
    this.panel.visible = false;
    scene.add(this.panel);

    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
  }

  /** Remove all items and reset the menu panel. */
  clearItems() {
    this.items = [];
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
    this._panelHeight = BUTTON_HEIGHT_WORLD;
    this.canvas.height = BUTTON_HEIGHT_PX;
    this.panel.geometry = new THREE.PlaneGeometry(PANEL_WIDTH, BUTTON_HEIGHT_WORLD);
    if (this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Recreate texture after canvas resize so Three.js uses correct dimensions
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.panel.material.map = this.texture;
  }

  addItem(label, callback, info) {
    this.items.push({ label, callback, info: info || '' });
    this._rebuild();
    this._redraw();
  }

  /** Resize canvas and geometry to fit title row + items. */
  _rebuild() {
    const n = this.items.length;
    if (n === 0) return;
    const totalRows = n + 1; // +1 for title
    this._panelHeight = BUTTON_HEIGHT_WORLD * totalRows;
    this.canvas.height = BUTTON_HEIGHT_PX * totalRows;
    this.panel.geometry = new THREE.PlaneGeometry(PANEL_WIDTH, this._panelHeight);

    // Create a fresh texture so Three.js picks up the new canvas dimensions.
    // Reusing the old CanvasTexture after canvas resize can cause stale GPU
    // texture dimensions (texSubImage2D vs texImage2D).
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.panel.material.map = this.texture;
  }

  /** Render title + game cards to canvas. Highlight the hovered card. */
  _redraw(hoveredIndex = -1) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const n = this.items.length;
    if (n === 0) return;

    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Title row
    ctx.fillStyle = 'rgba(10, 10, 30, 0.92)';
    ctx.fillRect(4, 4, CANVAS_WIDTH - 8, BUTTON_HEIGHT_PX - 8);
    ctx.font = 'bold 52px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#88ccff';
    ctx.fillText(this.title, CANVAS_WIDTH / 2, BUTTON_HEIGHT_PX / 2);

    // Game title cards
    for (let i = 0; i < n; i++) {
      const y = (i + 1) * BUTTON_HEIGHT_PX;
      const item = this.items[i];

      // Card background
      ctx.fillStyle = i === hoveredIndex
        ? 'rgba(80, 160, 255, 0.85)'
        : 'rgba(20, 20, 40, 0.85)';
      ctx.fillRect(4, y + 4, CANVAS_WIDTH - 8, BUTTON_HEIGHT_PX - 8);

      // Card border
      ctx.strokeStyle = i === hoveredIndex ? '#88ccff' : 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, y + 4, CANVAS_WIDTH - 8, BUTTON_HEIGHT_PX - 8);

      // Game title (large)
      ctx.font = 'bold 40px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      const titleY = item.info ? y + BUTTON_HEIGHT_PX * 0.38 : y + BUTTON_HEIGHT_PX / 2;
      ctx.fillText(item.label, CANVAS_WIDTH / 2, titleY);

      // Description text (smaller, below title)
      if (item.info) {
        ctx.font = '22px Arial';
        ctx.fillStyle = '#aaccee';
        ctx.fillText(item.info, CANVAS_WIDTH / 2, y + BUTTON_HEIGHT_PX * 0.68);
      }
    }

    if (this.texture) this.texture.needsUpdate = true;
  }

  // --- Ray-panel intersection (shared by hover + select) ---

  /**
   * Test a ray against the panel plane. Returns button index or -1.
   * Panel is at Z = panelZ, facing +Z (no rotation).
   */
  _hitTestRay(ox, oy, oz, dx, dy, dz) {
    const n = this.items.length;
    const panelZ = this.panel.position.z;
    const panelX = this.panel.position.x;
    const panelY = this.panel.position.y;

    // Ray-plane intersection
    if (Math.abs(dz) < 0.001) return -1; // parallel to panel
    const t = (panelZ - oz) / dz;
    if (t < 0 || t > 10) return -1; // behind ray or too far

    const hitX = ox + dx * t;
    const hitY = oy + dy * t;

    // Check bounds
    if (Math.abs(hitX - panelX) > PANEL_WIDTH / 2) return -1;
    if (Math.abs(hitY - panelY) > this._panelHeight / 2) return -1;

    // Determine button row
    const localY = hitY - panelY;
    const row = Math.floor((this._panelHeight / 2 - localY) / BUTTON_HEIGHT_WORLD);
    const buttonIndex = row - 1; // row 0 is title
    if (buttonIndex >= 0 && buttonIndex < n) return buttonIndex;
    return -1;
  }

  /**
   * Extract ray from a controller's matrixWorld.
   * Returns {ox, oy, oz, dx, dy, dz} or null if invalid.
   */
  _getControllerRay(controller) {
    if (!controller || !controller.matrixWorld) return null;
    const e = controller.matrixWorld.elements;

    // Origin from column 3 (translation)
    const ox = e[12], oy = e[13], oz = e[14];

    // Direction: controller's local -Z axis in world space (column 2, negated)
    const rzx = e[8], rzy = e[9], rzz = e[10];
    const len = Math.sqrt(rzx * rzx + rzy * rzy + rzz * rzz);
    if (len < 0.001) return null;

    return {
      ox, oy, oz,
      dx: -rzx / len, dy: -rzy / len, dz: -rzz / len,
    };
  }

  // --- Interaction checks ---

  /** Finger poke: index tip proximity to button centers. */
  _checkPokeInteraction(hands) {
    if (!hands) return -1;
    for (const hand of hands) {
      if (!hand || !hand.joints) continue;
      const tip = hand.joints['index-finger-tip'];
      if (!tip) continue;

      tip.getWorldPosition(this._tmpVec);

      const n = this.items.length;
      let bestIndex = -1;
      let bestDist = POKE_RADIUS;

      for (let i = 0; i < n; i++) {
        const localY = this._panelHeight / 2 - (i + 1 + 0.5) * BUTTON_HEIGHT_WORLD;
        const bx = this.panel.position.x;
        const by = this.panel.position.y + localY;
        const bz = this.panel.position.z;

        const dx = this._tmpVec.x - bx;
        const dy = this._tmpVec.y - by;
        const dz = this._tmpVec.z - bz;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = i;
        }
      }

      if (bestIndex >= 0) return bestIndex;
    }
    return -1;
  }

  /** Controller ray hover: check each controller's matrixWorld ray. */
  _checkControllerRayHover(controllers) {
    if (!controllers) return -1;
    for (const controller of controllers) {
      const ray = this._getControllerRay(controller);
      if (!ray) continue;
      const idx = this._hitTestRay(ray.ox, ray.oy, ray.oz, ray.dx, ray.dy, ray.dz);
      if (idx >= 0) return idx;
    }
    return -1;
  }

  /** Hand pointing ray: direction from wrist through index finger tip. */
  _checkHandPointingRay(hands) {
    if (!hands) return -1;
    for (const hand of hands) {
      if (!hand || !hand.joints) continue;
      const wrist = hand.joints['wrist'];
      const indexTip = hand.joints['index-finger-tip'];
      if (!wrist || !indexTip) continue;

      wrist.getWorldPosition(this._tmpVec);
      indexTip.getWorldPosition(this._tmpVec2);

      // Ray from wrist through index tip, origin at fingertip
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

  // --- Update + Select ---

  /** Set the gaze/head ray for hover detection. Call each frame before update(). */
  setGazeRay(ox, oy, oz, dx, dy, dz) {
    this._gazeRay = { ox, oy, oz, dx, dy, dz };
  }

  /**
   * Call each frame when the menu is active.
   * @param {number} dt - delta time in seconds
   * @param {Array} hands - [leftHand, rightHand] from WebXR hand tracking
   */
  update(dt, hands) {
    if (!this.visible || this.items.length === 0) return;
    if (this.pokeCooldown > 0) this.pokeCooldown -= dt;

    // Check poke interaction (direct finger touch)
    const pokeIndex = this._checkPokeInteraction(hands);

    // Check gaze/head ray hover
    let gazeIndex = -1;
    if (this._gazeRay) {
      const r = this._gazeRay;
      gazeIndex = this._hitTestRay(r.ox, r.oy, r.oz, r.dx, r.dy, r.dz);
    }

    // Poke takes priority over gaze
    const hoveredIndex = pokeIndex >= 0 ? pokeIndex : gazeIndex;

    if (hoveredIndex !== this.selectedIndex) {
      this.selectedIndex = hoveredIndex;
      this._redraw(hoveredIndex);
    }

    // Poke auto-triggers on finger entry (no click needed)
    if (pokeIndex >= 0 && pokeIndex !== this._prevHoveredIndex && this.pokeCooldown <= 0) {
      this.items[pokeIndex].callback();
      this.pokeCooldown = POKE_COOLDOWN;
    }

    this._prevHoveredIndex = hoveredIndex;
  }

  /** Called on pinch/select — triggers the currently gaze-hovered item. */
  onSelect() {
    if (!this.visible || this.pokeCooldown > 0) return;
    if (this.selectedIndex >= 0 && this.selectedIndex < this.items.length) {
      this.items[this.selectedIndex].callback();
      this.pokeCooldown = POKE_COOLDOWN;
    }
  }

  /**
   * Show the menu at a fixed world position in front of the user.
   */
  show() {
    this.panel.position.set(0, -0.1, -MENU_DISTANCE);
    this.panel.visible = true;
    this.visible = true;
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
    this.pokeCooldown = POKE_COOLDOWN; // prevent accidental trigger on first frame
    this._redraw(-1);
  }

  /** Hide the menu and reset interaction state. */
  hide() {
    this.panel.visible = false;
    this.visible = false;
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
  }
}
