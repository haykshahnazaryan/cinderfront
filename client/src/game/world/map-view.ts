import * as THREE from 'three';
import type { MapData, PropId, PropInstance } from '@cf/maps';
import { MATERIALS, buildMapMesh, buildTerrainMesh } from '@cf/maps/mesh';
import type { PhysicsWorld } from '@cf/shared/physics';
import type { Quality } from '../render/quality';
import type { LayerId } from '../render/texture-gen';
import { SurfaceArray, createSolidMaterial, createTerrainMaterial } from '../render/world-material';
import type { AssetLibrary } from '../render/assets';
import { Sky } from './sky';
import { Weather } from './weather';

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** Everything static in the scene: buildings, terrain, props, sky, weather and local lights. */
export class MapView {
  readonly group = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private sky!: Sky;
  private weather!: Weather;
  private surfaces!: SurfaceArray;
  private props: PropBatch[] = [];
  private lights: THREE.PointLight[] = [];
  private lightT = 0;
  private readonly frustum = new THREE.Frustum();
  private readonly mat4 = new THREE.Matrix4();

  private constructor(readonly map: MapData, private readonly physics: PhysicsWorld, private readonly q: Quality) {
    this.sun = new THREE.DirectionalLight(map.atmosphere.sunColor, map.atmosphere.sunIntensity);
  }

  static async create(map: MapData, physics: PhysicsWorld, q: Quality, assets: AssetLibrary, progress: (f: number, label: string) => void): Promise<MapView> {
    const v = new MapView(map, physics, q);
    await v.build(assets, progress);
    return v;
  }

  private async build(assets: AssetLibrary, progress: (f: number, label: string) => void) {
    const { map, q } = this, a = map.atmosphere;
    const used = new Set<LayerId>(a.ground);
    for (const s of map.solids) if (s.render) used.add(s.mat);
    this.surfaces = await SurfaceArray.create([...used], q, (f) => progress(f * 0.7, 'Preparing terrain and masonry'));

    progress(0.72, 'Raising buildings');
    await nextFrame();
    const chunks = buildMapMesh(map), terrain = buildTerrainMesh(map);
    const bake = await loadBake(map.id, chunks.reduce((n, c) => n + c.positions.length / 3, 0) + terrain.positions.length / 3 + map.props.length);
    let o = 0;
    const take = (n: number) => { const s = bake.subarray(o, o + n); o += n; return new THREE.BufferAttribute(new Uint8Array(s), 1, true); };

    const layerOf = MATERIALS.map((m) => (used.has(m) ? this.surfaces.index(m) : 0));
    const solid = createSolidMaterial(this.surfaces, q, a.ground[0] === 'snow' ? 1 : 0);
    for (const c of chunks) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(c.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(c.normals, (n) => Math.round(n * 127)), 3, true));
      g.setAttribute('aUv', new THREE.BufferAttribute(c.uvs, 2));
      g.setAttribute('aLayer', new THREE.BufferAttribute(Uint8Array.from(c.material, (m) => layerOf[m]), 1));
      g.setAttribute('aTint', new THREE.BufferAttribute(c.tint, 1, true));
      g.setAttribute('aSky', take(c.positions.length / 3));
      g.setIndex(new THREE.BufferAttribute(c.indices, 1));
      const mesh = new THREE.Mesh(g, solid);
      mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
    }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(terrain.positions, 3));
    tg.setAttribute('normal', new THREE.BufferAttribute(terrain.normals, 3));
    tg.setAttribute('aBlend', new THREE.BufferAttribute(terrain.layers, 2));
    tg.setAttribute('aSky', take(terrain.positions.length / 3));
    tg.setIndex(new THREE.BufferAttribute(terrain.indices, 1));
    const ground = new THREE.Mesh(tg, createTerrainMaterial(this.surfaces, q, a.ground));
    ground.receiveShadow = true; ground.matrixAutoUpdate = false;
    this.group.add(ground);

    this.group.add(skirt(map, ground.material as THREE.Material));

    progress(0.9, 'Placing wreckage');
    await nextFrame();
    const byId = new Map<PropId, { p: PropInstance; sky: number }[]>();
    map.props.forEach((p, i) => { const l = byId.get(p.id) ?? []; l.push({ p, sky: bake[o + i] / 255 }); byId.set(p.id, l); });
    for (const [id, list] of byId) for (const mesh of assets.propMeshes(id)) this.props.push(new PropBatch(mesh, list, this.group));

    this.sky = new Sky(a); this.group.add(this.sky.mesh);
    const up = { x: 0, y: 1, z: 0 };
    this.weather = new Weather(a, q.particles, (p) => this.physics.rayDistance(p, up, 20) < 20);
    if (this.weather.points) this.group.add(this.weather.points);

    this.group.add(new THREE.HemisphereLight(a.hemiSky, a.hemiGround, a.hemiIntensity));
    this.setupSun(q);
    for (let i = 0; i < Math.min(q.lights, map.lights.length); i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 1.6); this.lights.push(l); this.group.add(l);
    }
    progress(1, 'Ready');
  }

  private setupSun(q: Quality) {
    const s = this.sun;
    if (q.shadowSize > 0) {
      s.castShadow = true; s.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      const c = s.shadow.camera, r = q.shadowRadius;
      c.left = c.bottom = -r; c.right = c.top = r; c.near = 1; c.far = 190; c.updateProjectionMatrix();
      s.shadow.bias = -0.0004; s.shadow.normalBias = 0.045; s.shadow.radius = 2.2;
    }
    this.group.add(s, s.target);
  }

  /** Prefiltered reflection of this map's sky and ground. */
  reflections(gl: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
    const s = new THREE.Scene(), sky = new Sky(this.map.atmosphere), ground = new THREE.Mesh(new THREE.CircleGeometry(40, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.map.atmosphere.hemiGround).multiplyScalar(0.55) })); ground.position.y = -0.6; s.add(sky.mesh, ground);
    const p = new THREE.PMREMGenerator(gl), t = p.fromScene(s, 0.015, 0.1, 100); p.dispose(); sky.dispose(); ground.geometry.dispose(); ground.material.dispose(); return t;
  }

  update(time: number, dt: number, cam: THREE.PerspectiveCamera, height: number) {
    this.sky.update(time);
    this.weather.update(time, cam, height);
    this.trackSun(cam);
    this.frustum.setFromProjectionMatrix(this.mat4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const p of this.props) p.update(cam.position, this.frustum, this.q);
    if (this.lights.length && (this.lightT -= dt) <= 0) {
      this.lightT = 0.4;
      const near = [...this.map.lights].sort((a, b) => sq(a.pos, cam.position) - sq(b.pos, cam.position));
      this.lights.forEach((l, i) => { const d = near[i]; l.position.set(...d.pos); l.color.set(d.color); l.distance = d.range; l.userData['base'] = d.intensity; });
    }
    this.lights.forEach((l, i) => { l.intensity = (l.userData['base'] ?? 0) * (0.86 + 0.14 * Math.sin(time * 9 + i * 2) * Math.sin(time * 23 + i)); });
  }

  /** Keeps the shadow frustum on the player, snapped to texels so edges do not shimmer. */
  private trackSun(cam: THREE.PerspectiveCamera) {
    const d = new THREE.Vector3(...this.map.atmosphere.sunDir).normalize();
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); f.y = 0; f.normalize();
    const c = cam.position.clone().addScaledVector(f, this.q.shadowRadius * 0.55); c.y = 0;
    if (this.q.shadowSize) {
      const texel = (this.q.shadowRadius * 2) / this.q.shadowSize;
      const right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right);
      const x = Math.round(c.dot(right) / texel) * texel, y = Math.round(c.dot(up) / texel) * texel, z = c.dot(d);
      c.copy(right).multiplyScalar(x).addScaledVector(up, y).addScaledVector(d, z);
    }
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(d, 95);
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m as unknown as THREE.InstancedMesh).isInstancedMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    });
    this.props.forEach((p) => p.dispose());
    this.sun.shadow.map?.dispose(); this.sky.dispose(); this.weather.dispose(); this.surfaces.dispose();
    this.group.removeFromParent();
  }
}

const sq = (a: readonly number[], b: THREE.Vector3) => (a[0] - b.x) ** 2 + (a[1] - b.y) ** 2 + (a[2] - b.z) ** 2;

async function loadBake(id: string, expected: number): Promise<Uint8Array> {
  try {
    const r = await fetch(`assets/bake/${id}.bin`);
    if (r.ok) {
      const d = new Uint8Array(await r.arrayBuffer());
      if (d.length === expected) return d;
      console.warn(`[map] light bake for ${id} is stale (${d.length} != ${expected}); run "npm run bake"`);
    }
  } catch { /* fall through to unshadowed ambient */ }
  return new Uint8Array(expected).fill(255);
}

/** One instanced draw per prop mesh, compacted every frame to what is visible or casts a nearby shadow. */
class PropBatch {
  private readonly mesh: THREE.InstancedMesh;
  private readonly items: { m: THREE.Matrix4; c: THREE.Color; s: THREE.Sphere }[];
  constructor(src: THREE.Mesh, list: { p: PropInstance; sky: number }[], parent: THREE.Group) {
    this.mesh = new THREE.InstancedMesh(src.geometry, src.material, list.length);
    this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    src.geometry.computeBoundingSphere();
    const bs = src.geometry.boundingSphere!, up = new THREE.Vector3(0, 1, 0);
    this.items = list.map(({ p, sky }) => {
      const m = new THREE.Matrix4().compose(new THREE.Vector3(...p.pos), new THREE.Quaternion().setFromAxisAngle(up, p.yaw), new THREE.Vector3().setScalar(p.scale));
      return { m, c: new THREE.Color().setScalar(0.4 + 0.6 * Math.min(1, sky * 1.15)), s: bs.clone().applyMatrix4(m) };
    });
    this.mesh.setColorAt(0, this.items[0].c);
    parent.add(this.mesh);
  }
  update(cam: THREE.Vector3, f: THREE.Frustum, q: Quality) {
    let n = 0;
    for (const it of this.items) {
      const d = it.s.center.distanceTo(cam) - it.s.radius;
      if (d > q.propDistance || (d > q.shadowRadius * 0.8 && !f.intersectsSphere(it.s))) continue;
      this.mesh.setMatrixAt(n, it.m); this.mesh.setColorAt(n++, it.c);
    }
    this.mesh.count = n; this.mesh.visible = n > 0;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.instanceColor!.needsUpdate = true;
  }
  dispose() { this.mesh.dispose(); }
}

/** Low rolling ground that carries the terrain from the map edge out into the fog. */
function skirt(map: MapData, material: THREE.Material): THREE.Mesh {
  const t = map.terrain, w = t.n + 1, half = -t.origin, step = 4, per = Math.floor(t.n / step), rings = [0, 12, 40, 110, 260];
  const pos: number[] = [], nor: number[] = [], blend: number[] = [], sky: number[] = [], idx: number[] = [];
  const edge: [number, number, number][] = [];
  for (let s = 0; s < 4; s++) for (let i = 0; i < per; i++) {
    const k = i * step, [gi, gj] = s === 0 ? [k, 0] : s === 1 ? [t.n, k] : s === 2 ? [t.n - k, t.n] : [0, t.n - k];
    edge.push([t.origin + gi * t.cell, t.heights[gj * w + gi], t.origin + gj * t.cell]);
  }
  for (const r of rings) for (const [x, y, z] of edge) {
    const f = r === 0 ? 0.985 : 1 + r / half; pos.push(x * f, r === 0 ? y - 0.5 : y * 0.35 + Math.sin(x * 0.05 + r) * Math.cos(z * 0.06) * 1.4 - r * 0.004, z * f); nor.push(0, 1, 0); blend.push(0.2, 0); sky.push(1);
  }
  const n = edge.length;
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aBlend', new THREE.Float32BufferAttribute(blend, 2)); g.setAttribute('aSky', new THREE.Float32BufferAttribute(sky, 1)); g.setIndex(idx);
  const m = new THREE.Mesh(g, (material as THREE.MeshStandardMaterial)); m.frustumCulled = false; return m;
}
