import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { PropId } from '@cf/maps';

/** Loads the packed GLB libraries once and hands out shared geometry. */
export class AssetLibrary {
  private static shared: Promise<AssetLibrary> | null = null;
  static load(progress?: (f: number) => void) { return (this.shared ??= new AssetLibrary().init(progress)); }

  private readonly props = new Map<string, THREE.Mesh[]>();
  private readonly weapons = new Map<string, THREE.Object3D>();
  private readonly soldiers = new Map<string, THREE.Object3D>();

  private async init(progress?: (f: number) => void): Promise<AssetLibrary> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.loadAsync('assets/models/library.glb', (e) => { if (e.total) progress?.(e.loaded / e.total); });
    const root = gltf.scene;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.castShadow = m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 8;
      if (mat.name === 'foliage') { mat.alphaTest = 0.4; mat.transparent = false; mat.side = THREE.DoubleSide; }
    });
    // Node names are "<kind>_<id>"; see tools/build-models.ts.
    for (const n of [...root.children]) {
      const cut = n.name.indexOf('_'), kind = n.name.slice(0, cut), id = n.name.slice(cut + 1);
      if (kind === 'prop') {
        const list: THREE.Mesh[] = [];
        n.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) list.push(m); });
        this.props.set(id, list.map((m) => { const c = m.clone(); c.geometry = m.geometry.clone(); toFloat(c.geometry); c.geometry.applyMatrix4(m.matrixWorld); return c; }));
      } else (kind === 'weapon' ? this.weapons : this.soldiers).set(id, n);
    }
    return this;
  }
  /** Points metal, leather and helmets at the current map's sky so they have something to reflect. */
  setEnvironment(tex: THREE.Texture | null, intensity: number) {
    const seen = new Set<THREE.MeshStandardMaterial>(), visit = (o: THREE.Object3D) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && m.name === 'atlas') seen.add(m); };
    for (const l of this.props.values()) l.forEach(visit); for (const w of this.weapons.values()) w.traverse(visit); for (const s of this.soldiers.values()) s.traverse(visit);
    for (const m of seen) { m.envMap = tex; m.envMapIntensity = intensity; m.needsUpdate = true; }
  }
  propMeshes(id: PropId): THREE.Mesh[] { return this.props.get(id) ?? []; }
  weapon(model: string): THREE.Object3D {
    const w = this.weapons.get(model) ?? this.weapons.values().next().value;
    return w ? w.clone(true) : new THREE.Group();
  }
  soldier(name: string): THREE.Object3D | undefined { return this.soldiers.get(name); }
}

/** Quantised positions cannot hold a baked world transform, so expand them first. */
function toFloat(g: THREE.BufferGeometry) {
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name), out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { out[i * 3] = a.getX(i); out[i * 3 + 1] = a.getY(i); out[i * 3 + 2] = a.getZ(i); }
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
}
