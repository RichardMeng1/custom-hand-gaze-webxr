# VR UI Panel Rules

> Referenced from CLAUDE.md. Load this when creating or modifying in-VR menus, selector panels, or HUDs with buttons.

Any in-VR menu or selector panel **must** follow these rules. See `VRGameMenu`, `SwordGames` selector, and `PalmMenu` as reference implementations.

## Three interaction modes (required for world-space panels)

Every world-space panel (menus, mode selectors, HUDs with buttons) must support **all three** interaction modes. Omitting one makes the panel unusable for that input type.

1. **Finger poke** — index finger tip proximity triggers on entry (no click needed)
   - Check `hand.joints['index-finger-tip']` distance to each button center
   - Auto-trigger when finger enters button radius (no separate select event)
   - Use `POKE_RADIUS` (~0.06–0.07m) for hit distance
2. **Controller ray** — laser pointer from controller, trigger press to select
   - Extract ray from `controller.matrixWorld` (origin = column 3, direction = negated column 2)
   - Ray-plane intersection against the panel Z plane
   - Hover highlight on `update()`, selection on `onSelect(controller)` from the `'select'` event
3. **Hand pointing ray** — direction from wrist through index finger tip, pinch to select
   - Ray origin at index tip, direction = `(indexTip - wrist).normalize()`
   - Same ray-plane hit test as controller ray
   - Pinch fires through the same `'select'` event → `onSelect(controller)`

## Event wiring in main.js

Controller `'select'` events must forward to the active game or menu:

```javascript
controller.addEventListener('select', () => {
  if (!game) {
    vrGameMenu.onSelect(controller);
  } else if (game.onSelect) {
    game.onSelect(controller);
  }
});
```

Any game with an interactive panel (like `SwordGames` mode selector) must implement `onSelect(controller)`.

## Rendering style (CanvasTexture)

- **Method:** Render to a 2D canvas, apply as `THREE.CanvasTexture` on a `PlaneGeometry`
- **Material:** `MeshStandardMaterial` with `transparent: true`, `opacity: 0.85–0.95`
- **Canvas width:** 512px (standard), button height 96–100px per row
- **Colors:**
  - Normal background: `rgba(20, 20, 40, 0.85)` (dark blue-gray)
  - Hover background: `rgba(80, 160, 255, 0.85)` (bright blue)
  - Normal border: `rgba(255, 255, 255, 0.3)`
  - Hover border: `#88ccff`
  - Label: `#ffffff`, bold 30–34px Arial
  - Title/accent: `#88ccff`
  - Info/subtitle: `#aaccee`, 18px Arial
- **Button padding:** 4–6px inset from canvas edges

## Canvas resize: recreate the texture

When `canvas.height` changes (e.g. `clearItems()`, `_rebuild()` adding/removing rows), you **must** create a fresh `CanvasTexture` and assign it to the material. Do NOT just set `texture.needsUpdate = true`.

```javascript
// After changing canvas.height:
this.texture = new THREE.CanvasTexture(this.canvas);
this.panel.material.map = this.texture;
```

**Why:** `needsUpdate = true` triggers `texSubImage2D` which reuses the existing GPU texture at its old dimensions. Only creating a new `CanvasTexture` triggers `texImage2D` with the correct size. Without this, resized menus appear stretched, clipped, or garbled.

This applies to **every** method that changes `canvas.height` — typically `clearItems()` and `_rebuild()`.

## Interaction state

- Track `_hoveredIndex` and `_prevHoveredIndex` to detect entry/exit
- Use `_pokeCooldown` (0.5–0.8s) to prevent rapid re-triggers
- Redraw canvas only when hover state changes (`hoveredIndex !== this._hoveredIndex`)
- Set `texture.needsUpdate = true` after every canvas draw (for same-size redraws like hover changes)

## Panel lifecycle

- `show()` / `_showSelector()` — make panel visible, reset hover state, redraw
- `hide()` / `_hideSelector()` — hide panel, reset state
- `destroy()` — clean up scene objects

## Debug menu (PalmMenu) — per-game items

The `PalmMenu` class (called "debug menu") is a gesture-activated in-game menu — left palm up reveals it, right index finger poke selects. It only uses poke interaction (exception to the "three modes" rule) because it follows the palm position.

Each game must have its own debug menu items built in `startGame()`:

- **Sword Games:** List each sub-game mode (from `SWORD_MODES`) so the player can switch directly, plus "Back to Menu"
- **Ping Pong:** "Start Over" (restarts the active sub-game), plus "Back to Menu"
- **Multiplayer:** "AI Assist: ON/OFF" toggle, plus "Back to Menu"

Games with sub-modes (hubs) must expose a `selectMode(modeIdx)` method for the debug menu to call directly — do NOT use a generic "Change Mode" button.
