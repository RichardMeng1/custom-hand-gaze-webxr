import * as THREE from 'three';

const SPHERE_RADIUS = 0.15;
const DEFAULT_COLOR = 0x3388ff;
const HIT_COLOR = 0xff2222;
const CURSOR_COLOR = 0xffff00;

/**
 * EyeTracking — gaze ray + target spheres test mode.
 *
 * Adds 6 floating spheres to the scene. Each frame, extracts the gaze ray
 * from the XR session's gaze input source (using matrix extraction),
 * raycasts against the spheres, and highlights hits.
 */
export class EyeTracking {
  constructor(scene) {
    this.scene = scene;
    this.active = false;
    this._objects = [];

    // Gaze state
    this.gazeOrigin = new THREE.Vector3();
    this.gazeDir = new THREE.Vector3();
    this.hasGaze = false;
    this.hitTarget = 'none';

    // Target spheres
    this.spheres = [];
    const positions = [
      [-1.5, 0, -2], [-0.5, 0.6, -3], [0.5, -0.4, -2.5],
      [1.5, 0.2, -2], [0, 0.9, -4], [1, -0.6, -1.5],
    ];

    const geo = new THREE.SphereGeometry(SPHERE_RADIUS, 24, 24);
    for (const p of positions) {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ color: DEFAULT_COLOR })
      );
      mesh.position.set(p[0], p[1], p[2]);
      mesh.name = `sphere(${p[0]},${p[1]},${p[2]})`;
      scene.add(mesh);
      this.spheres.push(mesh);
      this._objects.push(mesh);
    }

    // Gaze cursor
    this.cursor = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 16, 16),
      new THREE.MeshBasicMaterial({ color: CURSOR_COLOR })
    );
    this.cursor.visible = false;
    scene.add(this.cursor);
    this._objects.push(this.cursor);

    // Crosshair lines (two thin boxes forming a +)
    const crossMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    this.crossH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.008, 0.008), crossMat);
    this.crossV = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.16, 0.008), crossMat);
    this.crossH.visible = false;
    this.crossV.visible = false;
    scene.add(this.crossH);
    scene.add(this.crossV);
    this._objects.push(this.crossH, this.crossV);

    // Raycaster
    this.raycaster = new THREE.Raycaster();

    this.active = true;
  }

  /**
   * Call each frame with the XRFrame and reference space.
   * Extracts gaze ray from input sources using the transform matrix.
   */
  update(dt, frame, refSpace, session) {
    if (!this.active || !frame || !refSpace || !session) return;

    // Find gaze source
    this.hasGaze = false;
    for (const src of session.inputSources) {
      if (src.targetRayMode === 'gaze') {
        const pose = frame.getPose(src.targetRaySpace, refSpace);
        if (pose) {
          this.hasGaze = true;
          const m = pose.transform.matrix;
          // Position = column 3
          this.gazeOrigin.set(m[12], m[13], m[14]);
          // Direction = negative column 2 (-Z forward)
          let gdx = -m[8], gdy = -m[9], gdz = -m[10];
          const len = Math.sqrt(gdx * gdx + gdy * gdy + gdz * gdz);
          if (len > 0.001) { gdx /= len; gdy /= len; gdz /= len; }
          this.gazeDir.set(gdx, gdy, gdz);
        }
        break;
      }
    }

    // Reset sphere colors
    for (const s of this.spheres) {
      s.material.color.setHex(DEFAULT_COLOR);
    }
    this.cursor.visible = false;
    this.crossH.visible = false;
    this.crossV.visible = false;
    this.hitTarget = 'none';

    if (this.hasGaze) {
      // Raycast against spheres
      this.raycaster.set(this.gazeOrigin, this.gazeDir);
      const hits = this.raycaster.intersectObjects(this.spheres);

      if (hits.length > 0) {
        hits[0].object.material.color.setHex(HIT_COLOR);
        this.hitTarget = hits[0].object.name;
        this.cursor.position.copy(hits[0].point);
        this.cursor.visible = true;
      }

      // Crosshair at fixed distance along gaze
      const d = 3.5;
      const rx = this.gazeOrigin.x + this.gazeDir.x * d;
      const ry = this.gazeOrigin.y + this.gazeDir.y * d;
      const rz = this.gazeOrigin.z + this.gazeDir.z * d;
      this.crossH.position.set(rx, ry, rz);
      this.crossV.position.set(rx, ry, rz);
      this.crossH.visible = true;
      this.crossV.visible = true;
    }
  }

  /** Remove all objects from scene. */
  destroy() {
    for (const obj of this._objects) {
      this.scene.remove(obj);
    }
    this._objects = [];
    this.spheres = [];
    this.active = false;
  }
}
