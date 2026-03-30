# WebXR Conventions

> Referenced from CLAUDE.md. Load this when working on XR features, session setup, hand tracking, or controllers.

## Session Mode

Currently using `immersive-ar` (ARButton) for **camera passthrough** — real world visible behind 3D content. To switch to full VR (opaque background):
- Change `ARButton` → `VRButton` import
- Remove `alpha: true` from renderer
- Remove the sessionstart/sessionend background toggle

## Coordinate System

- **1 unit = 1 meter**
- **Origin (0, 0, 0)** = eye level at user's initial position
- **Y = 0 is eye level** (not floor). Negative Y = below eyes, positive Y = above eyes
- **Z** = negative is forward (away from user)
- **X** = right is positive

## Comfortable Object Placement

- Z = -1.0 (arm's length, ~1m in front)
- Y = 0 (eye level)
- Y = -0.6 (roughly chest/hand height when seated)

## Passthrough Setup

Requires three things:
1. `new THREE.WebGLRenderer({ alpha: true })` — transparent background support
2. `ARButton.createButton(renderer, { optionalFeatures: ['hand-tracking'] })` — immersive-ar session
3. `scene.background = null` on sessionstart — clear background so cameras show through

## Hand Tracking

- Request `'hand-tracking'` in session optionalFeatures
- Use `XRHandModelFactory` with `'spheres'`, `'boxes'`, or `'mesh'` model type
- `renderer.xr.getHand(0)` = left, `renderer.xr.getHand(1)` = right
- Quest auto-switches between controllers and hands when you set controllers down

## Controllers

- `renderer.xr.getController(i)` = ray/pointer origin (for laser, raycasting)
- `renderer.xr.getControllerGrip(i)` = physical controller model position
- Events: `selectstart`, `selectend`, `squeezestart`, `squeezeend`

## Three.js Import Pattern

Using importmap in `index.html` — no bundler needed:

```javascript
import * as THREE from 'three';
import { ARButton } from 'three/addons/webxr/ARButton.js';
import { XRHandModelFactory } from 'three/addons/webxr/XRHandModelFactory.js';
```
