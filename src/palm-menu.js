import * as THREE from 'three';

// --- Constants (exported for testing) ---

// Palm-up gesture: dorsal Y must be below this (back of hand facing down)
export const PALM_UP_THRESHOLD = -0.5;
// Height above palm center to show the menu panel
export const MENU_HEIGHT_OFFSET = 0.10;
// Panel / button dimensions in world space
export const BUTTON_WIDTH = 0.24;
export const BUTTON_HEIGHT_WORLD = 0.065;
// Canvas dimensions per button
export const CANVAS_WIDTH = 384;
export const BUTTON_HEIGHT_PX = 96;
// Interaction
export const POKE_RADIUS = 0.06;
export const POKE_COOLDOWN = 0.5;

/**
 * PalmMenu — a gesture-activated floating menu for VR.
 *
 * Usage:
 *   const menu = new PalmMenu(scene);
 *   menu.addItem('Back to Menu', () => returnToMenu());
 *   menu.addItem('Toggle Debug', () => toggleDebug());
 *   // In animation loop:
 *   menu.update(dt, hands);
 *
 * Left palm facing up → menu appears above palm.
 * Right index finger poke → selects a button.
 */
export class PalmMenu {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.active = false;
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
      opacity: 0.9,
    });

    this.panel = new THREE.Mesh(
      new THREE.PlaneGeometry(BUTTON_WIDTH, BUTTON_HEIGHT_WORLD),
      material,
    );
    // No rotation — vertical by default, lookAt in _positionAbovePalm faces it toward user
    this.panel.visible = false;
    scene.add(this.panel);

    // Sub-menu panel (second column, appears beside main panel)
    this.subItems = [];
    this._subPanelHeight = BUTTON_HEIGHT_WORLD;
    this._subSelectedIndex = -1;
    this._prevSubHoveredIndex = -1;

    this.subCanvas = document.createElement('canvas');
    this.subCanvas.width = CANVAS_WIDTH;
    this.subCanvas.height = BUTTON_HEIGHT_PX;
    this.subCtx = this.subCanvas.getContext('2d');

    this.subTexture = new THREE.CanvasTexture(this.subCanvas);
    this.subPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(BUTTON_WIDTH, BUTTON_HEIGHT_WORLD),
      new THREE.MeshStandardMaterial({
        map: this.subTexture,
        transparent: true,
        opacity: 0.9,
      }),
    );
    this.subPanel.visible = false;
    scene.add(this.subPanel);

    // Temp vectors (avoid per-frame allocation)
    this._tmpVec = new THREE.Vector3();
    this._tmpVec2 = new THREE.Vector3();
    this._tmpVec3 = new THREE.Vector3();
    this._dorsalVec = new THREE.Vector3();
    this._rightDir = new THREE.Vector3();
  }

  /**
   * Add a menu item. The callback fires when the item is poked.
   */
  addItem(label, callback) {
    this.items.push({ label, callback });
    this._rebuild();
    this._redraw();
  }

  /** Remove all items and reset the menu. */
  clearItems() {
    this.items = [];
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
    this._panelHeight = BUTTON_HEIGHT_WORLD;
    this.canvas.height = BUTTON_HEIGHT_PX;
    this.panel.geometry = new THREE.PlaneGeometry(BUTTON_WIDTH, BUTTON_HEIGHT_WORLD);
    this.panel.visible = false;
    this.active = false;
    if (this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Recreate texture after canvas resize so Three.js uses correct dimensions
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.panel.material.map = this.texture;

    this.clearSubMenu();
  }

  /** Show a sub-menu panel (second column) beside the main panel. */
  showSubMenu(items) {
    this.subItems = items;
    this._subSelectedIndex = -1;
    this._prevSubHoveredIndex = -1;
    const n = items.length;
    this._subPanelHeight = BUTTON_HEIGHT_WORLD * n;
    this.subCanvas.height = BUTTON_HEIGHT_PX * n;
    this.subPanel.geometry = new THREE.PlaneGeometry(BUTTON_WIDTH, this._subPanelHeight);
    this.subTexture = new THREE.CanvasTexture(this.subCanvas);
    this.subPanel.material.map = this.subTexture;
    this._redrawSub();
    this.subPanel.visible = true;
  }

  /** Hide and clear the sub-menu panel. */
  clearSubMenu() {
    this.subItems = [];
    this.subPanel.visible = false;
    this._subSelectedIndex = -1;
    this._prevSubHoveredIndex = -1;
  }

  /** Update the label of an existing item by index. */
  updateItemLabel(index, label) {
    if (index < 0 || index >= this.items.length) return;
    this.items[index].label = label;
    this._redraw();
  }

  /** Resize canvas and geometry to fit current items. */
  _rebuild() {
    const n = this.items.length;
    if (n === 0) return;
    this._panelHeight = BUTTON_HEIGHT_WORLD * n;
    this.canvas.height = BUTTON_HEIGHT_PX * n;
    this.panel.geometry = new THREE.PlaneGeometry(BUTTON_WIDTH, this._panelHeight);

    // Create a fresh texture so Three.js picks up the new canvas dimensions.
    // Reusing the old CanvasTexture after canvas resize can cause stale GPU
    // texture dimensions (texSubImage2D vs texImage2D).
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.panel.material.map = this.texture;
  }

  /** Render a list of items to a canvas. Shared by main and sub panels. */
  static _drawButtons(ctx, canvas, items, hoveredIndex, texture) {
    if (!ctx) return;
    const n = items.length;
    if (n === 0) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < n; i++) {
      const y = i * BUTTON_HEIGHT_PX;

      // Background
      ctx.fillStyle = i === hoveredIndex
        ? 'rgba(80, 160, 255, 0.85)'
        : 'rgba(0, 0, 0, 0.75)';
      ctx.fillRect(4, y + 4, CANVAS_WIDTH - 8, BUTTON_HEIGHT_PX - 8);

      // Border
      ctx.strokeStyle = i === hoveredIndex ? '#88ccff' : 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, y + 4, CANVAS_WIDTH - 8, BUTTON_HEIGHT_PX - 8);

      // Label
      ctx.font = 'bold 32px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(items[i].label, CANVAS_WIDTH / 2, y + BUTTON_HEIGHT_PX / 2);
    }

    if (texture) texture.needsUpdate = true;
  }

  /** Render main panel items. */
  _redraw(hoveredIndex = -1) {
    PalmMenu._drawButtons(this.ctx, this.canvas, this.items, hoveredIndex, this.texture);
  }

  /** Render sub-panel items. */
  _redrawSub(hoveredIndex = -1) {
    PalmMenu._drawButtons(this.subCtx, this.subCanvas, this.subItems, hoveredIndex, this.subTexture);
  }

  /**
   * Detect if the left hand's palm is facing up.
   * Computes dorsal direction (back of hand) via cross product of joint vectors.
   * When palm faces up, dorsal points downward (negative Y).
   */
  detectPalmUp(hand) {
    if (!hand || !hand.joints) return false;
    const wrist = hand.joints['wrist'];
    const middleMeta = hand.joints['middle-finger-metacarpal'];
    const indexMeta = hand.joints['index-finger-metacarpal'];
    if (!wrist || !middleMeta || !indexMeta) return false;

    wrist.getWorldPosition(this._tmpVec);
    middleMeta.getWorldPosition(this._tmpVec2);
    this._tmpVec3.copy(this._tmpVec2).sub(this._tmpVec).normalize(); // handForward

    indexMeta.getWorldPosition(this._tmpVec2);
    this._tmpVec2.sub(this._tmpVec).normalize(); // toIndex

    // For left hand: cross(toIndex, handForward) → dorsal
    this._dorsalVec.crossVectors(this._tmpVec2, this._tmpVec3).normalize();

    return this._dorsalVec.y < PALM_UP_THRESHOLD;
  }

  /** Position the panel above the palm center, vertical and facing the user.
   *  Panel stacks upward so the bottom edge clears the hand. */
  _positionAbovePalm(hand) {
    const wrist = hand.joints['wrist'];
    const middleMeta = hand.joints['middle-finger-metacarpal'];
    if (!wrist || !middleMeta) return;

    wrist.getWorldPosition(this._tmpVec);
    middleMeta.getWorldPosition(this._tmpVec2);

    // Bottom edge at palm + offset, panel extends upward
    const px = (this._tmpVec.x + this._tmpVec2.x) / 2;
    const py = (this._tmpVec.y + this._tmpVec2.y) / 2 + MENU_HEIGHT_OFFSET + this._panelHeight / 2;
    const pz = (this._tmpVec.z + this._tmpVec2.z) / 2;
    this.panel.position.set(px, py, pz);

    // Face toward user: hand forward = wrist→middleMeta, panel faces opposite direction
    const handFwdX = this._tmpVec2.x - this._tmpVec.x;
    const handFwdZ = this._tmpVec2.z - this._tmpVec.z;
    this.panel.lookAt(px - handFwdX, py, pz - handFwdZ);

    // Position sub-panel to the right of main panel, aligned at bottom
    if (this.subPanel.visible) {
      this._rightDir.set(1, 0, 0).applyQuaternion(this.panel.quaternion);
      const gap = 0.01;
      this.subPanel.position.copy(this.panel.position);
      this.subPanel.position.addScaledVector(this._rightDir, BUTTON_WIDTH + gap);
      // Align bottom edges
      const mainBottom = this.panel.position.y - this._panelHeight / 2;
      this.subPanel.position.y = mainBottom + this._subPanelHeight / 2;
      this.subPanel.quaternion.copy(this.panel.quaternion);
    }
  }

  /** Check if the right index finger tip is near a button on the given panel. */
  _checkPanelHit(hand, panel, itemCount, panelHeight) {
    if (!hand || !hand.joints) return -1;
    const tip = hand.joints['index-finger-tip'];
    if (!tip) return -1;

    tip.getWorldPosition(this._tmpVec);

    let bestIndex = -1;
    let bestDist = POKE_RADIUS;

    for (let i = 0; i < itemCount; i++) {
      const localY = panelHeight / 2 - (i + 0.5) * BUTTON_HEIGHT_WORLD;
      const bx = panel.position.x;
      const by = panel.position.y + localY;
      const bz = panel.position.z;

      const dx = this._tmpVec.x - bx;
      const dy = this._tmpVec.y - by;
      const dz = this._tmpVec.z - bz;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (dist < bestDist) {
        bestDist = dist;
        bestIndex = i;
      }
    }

    return bestIndex;
  }

  /** Check main panel interaction. */
  _checkInteraction(hand) {
    return this._checkPanelHit(hand, this.panel, this.items.length, this._panelHeight);
  }

  /** Check sub-panel interaction. */
  _checkSubInteraction(hand) {
    return this._checkPanelHit(hand, this.subPanel, this.subItems.length, this._subPanelHeight);
  }

  /**
   * Call each frame. Detects palm-up gesture and finger interaction.
   * @param {number} dt - delta time in seconds
   * @param {Array} hands - [leftHand, rightHand] from WebXR hand tracking
   */
  update(dt, hands) {
    if (this.items.length === 0) return;
    if (this.pokeCooldown > 0) this.pokeCooldown -= dt;

    const leftHand = hands[0];
    const rightHand = hands[1];

    const palmUp = this.detectPalmUp(leftHand);

    if (palmUp) {
      this._positionAbovePalm(leftHand);
      // Set cooldown on palm-up transition to prevent accidental trigger
      if (!this.active) {
        this.pokeCooldown = POKE_COOLDOWN;
      }
      this.panel.visible = true;
      this.active = true;

      // Check right hand finger interaction — main panel
      const hoveredIndex = this._checkInteraction(rightHand);

      if (hoveredIndex !== this.selectedIndex) {
        this.selectedIndex = hoveredIndex;
        this._redraw(hoveredIndex);
      }

      // Trigger on entry (finger moves into a new button area)
      if (hoveredIndex >= 0 && hoveredIndex !== this._prevHoveredIndex && this.pokeCooldown <= 0) {
        this.items[hoveredIndex].callback();
        this.pokeCooldown = POKE_COOLDOWN;
      }

      this._prevHoveredIndex = hoveredIndex;

      // Check right hand finger interaction — sub-panel
      if (this.subPanel.visible && this.subItems.length > 0) {
        const subHovered = this._checkSubInteraction(rightHand);

        if (subHovered !== this._subSelectedIndex) {
          this._subSelectedIndex = subHovered;
          this._redrawSub(subHovered);
        }

        if (subHovered >= 0 && subHovered !== this._prevSubHoveredIndex && this.pokeCooldown <= 0) {
          this.subItems[subHovered].callback();
          this.pokeCooldown = POKE_COOLDOWN;
        }

        this._prevSubHoveredIndex = subHovered;
      }
    } else {
      if (this.active) {
        this.panel.visible = false;
        this.subPanel.visible = false;
        this.active = false;
        this.selectedIndex = -1;
        this._prevHoveredIndex = -1;
        this._subSelectedIndex = -1;
        this._prevSubHoveredIndex = -1;
        this._redraw(-1);
      }
    }
  }

  /** Force-hide the menu and reset state. */
  deactivate() {
    this.panel.visible = false;
    this.subPanel.visible = false;
    this.active = false;
    this.selectedIndex = -1;
    this._prevHoveredIndex = -1;
    this._subSelectedIndex = -1;
    this._prevSubHoveredIndex = -1;
  }
}
