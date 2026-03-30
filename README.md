# Hand & Gaze Lab — WebXR

A WebXR application for testing eye tracking on Quest Pro and injecting custom hand model data via external service. Uses Three.js loaded locally (no CDN) for Quest push-mode compatibility.

## Features

- **Eye tracking** — gaze direction extraction from Quest Pro eye-gaze-interaction
- **Custom hand data** — inject hand joint data via WebSocket from external sources
- **Hand tracking** — real-time 25-joint hand skeleton rendering
- **Artemis Simulator** — FOV limiter + hand latency simulation for AR glasses dev
- **Mini-games** — Spot the Cat, Find the Differences, Red Light Green Light, Gaze Trace
- **Palm menu** — gesture-activated debug menu
- **Push mode** — standalone HTML files that work without a server on Quest

## Quick Start

### 1. Clone the repo

```bash
git clone https://github.com/RichardMeng1/custom-hand-gaze-webxr.git
cd custom-hand-gaze-webxr
```

### 2. Start the dev server

```bash
npm start
# Server running at http://localhost:3008
```

### 3. Connect your Quest headset

Plug in your Quest via USB, then:

```bash
npm run device
```

This automatically:
- Sets up `adb reverse` port forwarding
- Launches the Quest browser to `http://localhost:3008/app.html`

### 4. Push mode (no server needed)

For standalone test pages, push directly to the headset:

```bash
adb push eye-spheres.html /sdcard/ && adb shell am start -a android.intent.action.VIEW -d "file:///sdcard/eye-spheres.html" -n com.oculus.browser/.BrowserActivity
```

## Prerequisites

| Requirement | How to get it |
|-------------|---------------|
| Node.js | `brew install node` or [nodejs.org](https://nodejs.org) |
| adb | `brew install android-platform-tools` or install Android Studio |
| Quest Developer Mode | On Quest: Settings > System > Developer > enable |
| Eye tracking (Quest Pro) | Quest Settings > Movement Tracking > Eye Tracking |
| USB cable | USB-C to connect Quest to Mac |

## Project Structure

```
custom-hand-gaze-webxr/
├── app.html                  Main app entry point (server mode, Three.js + dev panel)
├── src/
│   ├── main.js               Scene, WebXR session, hands, controllers, dev panel
│   ├── palm-menu.js           Palm-up gesture debug menu
│   ├── vr-game-menu.js        Floating VR menu panel
│   ├── artemis-sim.js         FOV limiter + hand latency simulator
│   ├── spot-the-cat.js        Spot the Cat mini-game
│   ├── find-diff.js           Find the Differences mini-game
│   ├── gaze-trace.js          Gaze tracing visualization
│   ├── gaze-slash.js          Gaze slash interaction
│   ├── red-light-green-light.js  Red Light Green Light game
│   └── eye-tracking.js        Eye tracking utilities
├── eye-spheres.html           Standalone eye tracking test (push mode, raw WebGL)
├── hand-test.html             Standalone hand stream viewer (push mode, raw WebGL)
├── control.html               Arrow key hand controller (laptop browser)
├── server.js                  Node.js static server + WebSocket relay
├── lib/three/                 Local Three.js (no CDN — Quest push compatibility)
├── docs/
│   ├── features/              Feature documentation
│   └── refs/                  Reference guides (WebXR conventions, VR UI panels)
├── manifold-ws-test/          WebSocket test tools
├── CLAUDE.md                  Claude Code context + Feature Registry
└── package.json               Scripts
```

## How It Works

The app uses **Two modes** to handle Quest browser limitations:

1. **Server mode** (`app.html`) — Three.js loaded via importmap from local `./lib/three/`, served via `node server.js` + `adb reverse`. Supports ES modules and full features.

2. **Push mode** (`eye-spheres.html`, `hand-test.html`) — Pure vanilla JS with raw WebGL, no imports. Push directly to Quest with `adb push`. Works as `file:///sdcard/...` without any server.

**Why local Three.js?** Quest browser cannot load ES modules from CDN when opened as `file:///sdcard/...`. The `<script type="module">` with CDN imports silently fails — no error, blank page.

**WebSocket hand data** streams through `server.js` on port 3008. Binary protocol: 1 byte hand ID + 25 joints x 3 floats = 301 bytes per frame at 30fps.

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "Site cannot be reached" on Quest | Run `npm start` on Mac, then `adb reverse tcp:3008 tcp:3008` |
| No "Start AR/VR" button | Reload page; make sure URL is `http://localhost:3008` not an IP |
| `adb devices` shows nothing | Check USB cable, enable Developer Mode on Quest |
| `adb devices` shows "unauthorized" | Accept USB debugging prompt on the headset |
| Hand tracking not working | Put controllers down; Quest auto-switches to hand tracking |
| Eye tracking not working | Quest Pro only; calibrate in Settings > Movement Tracking > Eye Tracking |
| Push mode blank page | Ensure no `import` statements — push mode must be pure vanilla JS |
