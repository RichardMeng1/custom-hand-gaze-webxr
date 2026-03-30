# Hand & Gaze Lab — WebXR

## Project Overview

A WebXR application for testing eye tracking on Quest Pro and injecting custom hand model data via external service. Uses Three.js loaded locally (no CDN) for Quest compatibility. Based on FastMotion's dev infrastructure.

## Feature Registry

| Feature | Source | Status |
|---------|--------|--------|
| VR Setup | `src/main.js` | Active |
| Palm Menu (Dev) | `src/palm-menu.js` | Active |
| VR Menu | `src/vr-game-menu.js` | Active |
| Artemis Simulator | `src/artemis-sim.js` | Active |
| Spot the Cat | `src/spot-the-cat.js` | Active |
| Find the Differences | `src/find-diff.js` | Active |
| Gaze Trace | `src/gaze-trace.js` | Active |
| Red Light Green Light | `src/red-light-green-light.js` | Active |
| Eye Tracking Test | `eye-spheres.html` | Active |
| Hand Stream Test | `hand-test.html` | Active |

## Rules for Claude Code

### Quest Compatibility

**Critical:** Quest browser cannot load ES modules from CDN when opened as `file:///sdcard/...`. Two approaches:

1. **Server mode** (`app.html`) — uses importmap with local `./lib/three/`, served via `node server.js` + `adb reverse`
2. **Push mode** (`eye-spheres.html`, `hand-test.html`) — pure vanilla JS, no imports, raw WebGL. Push directly with `adb push` to `/sdcard/`

### Eye Tracking on Quest

- Feature name: `'eye-gaze-interaction'` (NOT `'eye-tracking'`)
- Extract gaze direction from **transform matrix** (not quaternion):
  ```js
  const m = pose.transform.matrix;
  // Position = column 3
  gox = m[12]; goy = m[13]; goz = m[14];
  // Direction = negative column 2 (-Z forward)
  gdx = -m[8]; gdy = -m[9]; gdz = -m[10];
  ```
- Reference space: `'local'` (not `'local-floor'`)

### Adding a Feature

1. Write the feature code
2. Add a row to the Feature Registry table above
3. Update this CLAUDE.md if source files or architecture changed

### Updating a Feature

1. Make the code change
2. Update Feature Registry if source files changed

## Commands

```bash
npm start                    # Start dev server on port 3008
npm run device               # adb reverse + launch Quest browser to app.html

# Push mode (standalone files, no server needed for rendering)
adb push eye-spheres.html /sdcard/ && adb shell am start -a android.intent.action.VIEW -d "file:///sdcard/eye-spheres.html" -n com.oculus.browser/.BrowserActivity
adb push hand-test.html /sdcard/ && adb shell am start -a android.intent.action.VIEW -d "file:///sdcard/hand-test.html" -n com.oculus.browser/.BrowserActivity
```

## Architecture

```
app.html                      Main app entry point (server mode, Three.js + dev panel)
src/main.js                   Scene, WebXR session, hands, controllers, dev panel
src/palm-menu.js              Palm-up gesture debug menu
src/vr-game-menu.js           Floating VR menu panel
src/artemis-sim.js            FOV limiter + hand latency simulator
lib/three/                    Local Three.js (no CDN — Quest push compatibility)
server.js                     Node.js static server
eye-spheres.html              Standalone eye tracking test (push mode, raw WebGL)
hand-test.html                Standalone hand stream viewer (push mode, raw WebGL)
docs/refs/                    Reference guides
```

## Reference Guides

| Guide | When to read |
|-------|-------------|
| [docs/refs/webxr-conventions.md](docs/refs/webxr-conventions.md) | Working on XR sessions, hand tracking, controllers, coordinates |
| [docs/refs/vr-ui-panels.md](docs/refs/vr-ui-panels.md) | Creating or modifying in-VR menus, panels, HUDs with buttons |

## Quest Prerequisites

- Eye tracking calibration: Quest Settings > Movement Tracking > Eye Tracking
- Meta Quest Browser v28+
- USB debugging enabled
