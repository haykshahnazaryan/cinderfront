import * as THREE from 'three';
import type { Emitter } from '@cf/maps';
import type { Vec3 } from '@cf/shared/math';
import type { PhysicsWorld } from '@cf/shared/physics';
import type { Quality } from '../render/quality';
import { SPR, buildSprites } from './sprites';

interface P { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; s0: number; s1: number; rot: number; spin: number; r: number; g: number; b: number; a: number; cell: number; grav: number; drag: number; add: number; floor: number; }
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
type SurfaceKind = 'stone' | 'wood' | 'metal' | 'snow' | 'dirt' | 'flesh';
export function surfaceKind(s: string, snowy: boolean): SurfaceKind { if (/wood|roof/.test(s)) return 'wood'; if (/metal|corrugated|glass/.test(s)) return 'metal'; if (s === 'ground') return snowy ? 'snow' : 'dirt'; if (s === 'snow') return 'snow'; if (s === 'sandbag' || s === 'rubble') return 'dirt'; return 'stone'; }

/** All transient visuals: one instanced billboard batch, one decal batch, one tracer batch and a few lights. */
export class Effects {
  readonly group = new THREE.Group(); readonly texture = buildSprites();
  private readonly parts: P[] = []; private readonly cap: number; private readonly mesh: THREE.Mesh; private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly aPos: THREE.InstancedBufferAttribute; private readonly aCol: THREE.InstancedBufferAttribute; private readonly aMisc: THREE.InstancedBufferAttribute;
  private readonly decals: THREE.InstancedMesh; private decalN = 0; private readonly tracers: { a: THREE.Vector3; d: THREE.Vector3; len: number; t: number; speed: number }[] = []; private readonly tMesh: THREE.InstancedMesh;
  private readonly lights: THREE.PointLight[] = []; private emitT = 0; shake = 0;

  constructor(private readonly q: Quality, private readonly physics: PhysicsWorld, private readonly emitters: Emitter[], private readonly snowy: boolean) {
    this.cap = Math.round(1400 * q.particles) + 200; const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index; this.geo.setAttribute('position', quad.getAttribute('position')); this.geo.setAttribute('uv', quad.getAttribute('uv'));
    const at = (n: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
    this.geo.setAttribute('iPos', (this.aPos = at(4))); this.geo.setAttribute('iCol', (this.aCol = at(4))); this.geo.setAttribute('iMisc', (this.aMisc = at(3)));
    const mat = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: null } }]), transparent: true, depthWrite: false, fog: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iPos; attribute vec4 iCol; attribute vec3 iMisc; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        #include <fog_pars_vertex>
        void main(){ float c = cos(iMisc.x), s = sin(iMisc.x); vec2 q = mat2(c, s, -s, c) * position.xy * iPos.w; vec4 mvPosition = viewMatrix * vec4(iPos.xyz, 1.0); mvPosition.xy += q; gl_Position = projectionMatrix * mvPosition;
          float k = floor(iMisc.y + 0.5); vUv = (vec2(mod(k, 4.0), 3.0 - floor(k / 4.0)) + uv) / 4.0; vCol = iCol; vCol.a *= smoothstep(0.12, 0.7, -mvPosition.z); vAdd = iMisc.z;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying vec4 vCol; varying float vAdd;
        #include <fog_pars_fragment>
        void main(){ vec4 t = texture2D(map, vUv); float a = t.a * vCol.a; if (a < 0.004) discard; gl_FragColor = vec4(t.rgb * vCol.rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vAdd)); }`,
    });
    mat.uniforms['map'].value = this.texture;
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10;
    const dm = new THREE.MeshStandardMaterial({ map: this.texture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, roughness: 1 });
    // Each decal picks its atlas cell through an instance attribute.
    const dg = new THREE.PlaneGeometry(1, 1), dc = new THREE.InstancedBufferAttribute(new Float32Array(q.decals), 1); dg.setAttribute('iCell', dc);
    dm.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float iCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(iCell, 4.0), 3.0 - floor(iCell / 4.0)) + uv) / 4.0;'); };
    this.decals = new THREE.InstancedMesh(dg, dm, q.decals); this.decals.count = 0; this.decals.frustumCulled = false; this.decals.receiveShadow = true; this.decals.renderOrder = 2;
    this.tMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.1), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }), 48); this.tMesh.count = 0; this.tMesh.frustumCulled = false;
    for (let i = 0; i < (q.lights ? 2 : 0); i++) { const l = new THREE.PointLight(0xffa050, 0, 14, 1.6); this.lights.push(l); this.group.add(l); }
    this.group.add(this.decals, this.mesh, this.tMesh);
  }
  private spawn(p: Partial<P> & { x: number; y: number; z: number; cell: number }) {
    if (this.parts.length >= this.cap) this.parts.shift();
    this.parts.push({ vx: 0, vy: 0, vz: 0, life: 1, max: 1, s0: 0.2, s1: 0.5, rot: Math.random() * 6.3, spin: 0, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 0, add: 0, floor: -99, ...p });
  }
  private n(v: number) { return Math.max(1, Math.round(v * this.q.particles)); }
  private light(x: number, y: number, z: number, i: number, life: number, range: number) { if (!this.lights.length) return; const l = this.lights.reduce((a, b) => ((a.userData['t'] ?? 0) <= (b.userData['t'] ?? 0) ? a : b)); l.position.set(x, y, z); l.distance = range; l.userData['i'] = i; l.userData['t'] = l.userData['m'] = life; }

  decal(p: Vec3, n: Vec3, size: number, cell: number) {
    const i = this.decalN++ % this.q.decals, N = new THREE.Vector3(n.x, n.y, n.z), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), N).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.random() * 6.3));
    this.decals.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z).addScaledVector(N, 0.012), q, new THREE.Vector3(size, size, size))); (this.decals.geometry.getAttribute('iCell') as THREE.InstancedBufferAttribute).setX(i, cell);
    this.decals.geometry.getAttribute('iCell').needsUpdate = true; this.decals.instanceMatrix.needsUpdate = true; this.decals.count = Math.min(this.decalN, this.q.decals);
  }
  muzzle(p: THREE.Vector3, d: Vec3, own: boolean) {
    if (!own) { this.spawn({ x: p.x, y: p.y, z: p.z, cell: SPR.flash, s0: 0.5, s1: 0.65, life: 0.05, max: 0.05, add: 1, r: 2.2, g: 1.8, b: 1.3 }); this.light(p.x, p.y, p.z, 9, 0.06, 9); }
    for (let i = 0; i < this.n(2); i++) this.spawn({ x: p.x + d.x * 0.1, y: p.y + d.y * 0.1, z: p.z + d.z * 0.1, vx: d.x * rnd(0.6, 1.8), vy: d.y + rnd(0.1, 0.4), vz: d.z * rnd(0.6, 1.8), cell: SPR.smoke, s0: 0.07, s1: rnd(0.35, 0.6), life: rnd(0.4, 0.8), max: 0.8, a: own ? 0.13 : 0.24, drag: 3, r: 0.75, g: 0.75, b: 0.75 });
  }
  shell(p: THREE.Vector3, right: THREE.Vector3) { const f = p.y - this.physics.rayDistance(p, { x: 0, y: -1, z: 0 }, 4); this.spawn({ x: p.x, y: p.y, z: p.z, vx: right.x * rnd(1.4, 2.4) + rnd(-0.3, 0.3), vy: rnd(1.4, 2.4), vz: right.z * rnd(1.4, 2.4) + rnd(-0.3, 0.3), cell: SPR.shell, s0: 0.045, s1: 0.045, life: 2.4, max: 2.4, grav: 11, spin: rnd(-24, 24), floor: f + 0.02 }); }
  tracer(a: THREE.Vector3, d: Vec3, len: number) { if (len > 5 && this.tracers.length < 48) this.tracers.push({ a: a.clone(), d: new THREE.Vector3(d.x, d.y, d.z), len, t: 0, speed: 260 }); }
  impact(p: Vec3, n: Vec3, surface: string, flesh: boolean) {
    if (flesh) { for (let i = 0; i < this.n(5); i++) this.spawn({ ...p, vx: rnd(-0.8, 0.8), vy: rnd(0, 1), vz: rnd(-0.8, 0.8), cell: SPR.dust, s0: 0.06, s1: rnd(0.2, 0.34), life: rnd(0.2, 0.4), max: 0.4, r: 0.34, g: 0.08, b: 0.06, a: 0.6, drag: 4 }); return; }
    const k = surfaceKind(surface, this.snowy), c = { stone: [0.66, 0.61, 0.54], wood: [0.5, 0.38, 0.25], metal: [0.6, 0.6, 0.6], snow: [0.95, 0.97, 1], dirt: [0.36, 0.29, 0.21], flesh: [1, 0, 0] }[k];
    this.decal(p, n, k === 'metal' ? 0.09 : rnd(0.1, 0.17), k === 'wood' ? SPR.holeWood : k === 'metal' ? SPR.holeMetal : SPR.hole);
    for (let i = 0; i < this.n(4); i++) this.spawn({ ...p, vx: n.x * rnd(0.6, 2) + rnd(-0.5, 0.5), vy: n.y * rnd(0.6, 2) + rnd(0, 0.7), vz: n.z * rnd(0.6, 2) + rnd(-0.5, 0.5), cell: SPR.dust, s0: 0.08, s1: rnd(0.4, 0.8), life: rnd(0.45, 0.95), max: 0.95, r: c[0], g: c[1], b: c[2], a: 0.5, drag: 3.5, grav: 0.5 });
    const spark = k === 'metal';
    for (let i = 0; i < this.n(spark ? 9 : 6); i++) this.spawn({ ...p, vx: n.x * rnd(1.5, 5) + rnd(-2, 2), vy: n.y * rnd(1.5, 5) + rnd(0, 2.5), vz: n.z * rnd(1.5, 5) + rnd(-2, 2), cell: spark ? SPR.spark : k === 'wood' ? SPR.splinter : SPR.chip, s0: spark ? 0.05 : rnd(0.02, 0.06), s1: 0.02, life: rnd(0.25, 0.7), max: 0.7, r: spark ? 3 : c[0], g: spark ? 2 : c[1], b: spark ? 1 : c[2], grav: 10, spin: rnd(-14, 14), add: spark ? 1 : 0 });
  }
  explosion(p: Vec3, camDist: number) {
    const y = p.y + 0.35, c = this.snowy ? [0.72, 0.72, 0.74] : [0.35, 0.29, 0.22]; this.shake = Math.max(this.shake, Math.max(0, 1 - camDist / 26)); this.light(p.x, y + 0.6, p.z, 90, 0.32, 24);
    this.spawn({ x: p.x, y, z: p.z, cell: SPR.flash, s0: 3.2, s1: 5, life: 0.09, max: 0.09, add: 1, r: 4, g: 3, b: 2 });
    for (let i = 0; i < this.n(13); i++) { const a = rnd(0, 6.3), e = rnd(0, 1.3), s = rnd(1.5, 5); this.spawn({ x: p.x, y, z: p.z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s + 0.8, vz: Math.sin(a) * Math.cos(e) * s, cell: SPR.fire, s0: rnd(0.5, 0.9), s1: rnd(1.4, 2.3), life: rnd(0.2, 0.48), max: 0.48, add: 0.85, r: 2.4, g: 1.6, b: 0.9, drag: 4, spin: rnd(-2, 2) }); }
    for (let i = 0; i < this.n(20); i++) { const a = rnd(0, 6.3), s = rnd(0.6, 4.5); this.spawn({ x: p.x + rnd(-0.4, 0.4), y, z: p.z + rnd(-0.4, 0.4), vx: Math.cos(a) * s, vy: rnd(0.6, 4), vz: Math.sin(a) * s, cell: i % 2 ? SPR.smoke : SPR.smoke2, s0: rnd(0.5, 1), s1: rnd(2.4, 4.4), life: rnd(1.5, 3.8), max: 3.8, r: i % 3 ? 0.2 : c[0], g: i % 3 ? 0.19 : c[1], b: i % 3 ? 0.18 : c[2], a: 0.62, drag: 2.1, spin: rnd(-0.6, 0.6), grav: -0.25 }); }
    for (let i = 0; i < this.n(26); i++) { const a = rnd(0, 6.3), s = rnd(3, 10); this.spawn({ x: p.x, y, z: p.z, vx: Math.cos(a) * s, vy: rnd(3, 11), vz: Math.sin(a) * s, cell: SPR.chip, s0: rnd(0.04, 0.14), s1: 0.05, life: rnd(0.8, 1.7), max: 1.7, r: c[0] * 0.7, g: c[1] * 0.7, b: c[2] * 0.7, grav: 13, spin: rnd(-16, 16), floor: p.y }); }
    const g = this.physics.raycast({ x: p.x, y: p.y + 0.4, z: p.z }, { x: 0, y: -1, z: 0 }, 2.5); if (g) this.decal(g.point, g.normal, 3.4, SPR.scorch);
  }
  footPuff(p: Vec3, run: number) { this.spawn({ x: p.x, y: p.y + 0.06, z: p.z, vy: 0.25, cell: SPR.dust, s0: 0.12, s1: 0.35 + run * 0.2, life: 0.5, max: 0.5, a: 0.22, r: this.snowy ? 0.95 : 0.5, g: this.snowy ? 0.97 : 0.43, b: this.snowy ? 1 : 0.33 }); }

  update(dt: number, cam: THREE.Vector3) {
    this.shake *= Math.exp(-dt * 4.2); this.emitT -= dt;
    if (this.emitT <= 0) {
      this.emitT = 0.11 / Math.max(0.35, this.q.particles);
      for (const e of this.emitters) {
        const [x, y, z] = e.pos, d = Math.hypot(x - cam.x, z - cam.z); if (d > 95 || Math.random() > 0.75) continue;
        if (e.kind === 'fire') this.spawn({ x: x + rnd(-0.3, 0.3) * e.scale, y, z: z + rnd(-0.3, 0.3) * e.scale, vy: rnd(0.8, 1.7), vx: rnd(-0.15, 0.15), cell: SPR.fire, s0: 0.55 * e.scale, s1: 0.18, life: rnd(0.4, 0.85), max: 0.85, add: 0.9, r: 1.9, g: 1.15, b: 0.6, spin: rnd(-1.5, 1.5) });
        else { const w = e.kind === 'steam' ? 0.85 : rnd(0.1, 0.24); if (Math.random() < 0.55) this.spawn({ x: x + rnd(-0.3, 0.3), y, z: z + rnd(-0.3, 0.3), vx: rnd(0.25, 0.7), vy: rnd(0.9, 1.6), vz: rnd(-0.2, 0.2), cell: Math.random() < 0.5 ? SPR.smoke : SPR.smoke2, s0: 0.6 * e.scale, s1: rnd(2.6, 4.2) * e.scale, life: rnd(4, 7), max: 7, a: 0.34, r: w, g: w, b: w, spin: rnd(-0.25, 0.25), drag: 0.05 }); }
      }
    }
    let n = 0;
    for (let i = this.parts.length - 1; i >= 0; i--) { const p = this.parts[i]; p.life -= dt; if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); } }
    const eye = cam; this.parts.sort((a, b) => ((b.x - eye.x) ** 2 + (b.y - eye.y) ** 2 + (b.z - eye.z) ** 2) - ((a.x - eye.x) ** 2 + (a.y - eye.y) ** 2 + (a.z - eye.z) ** 2));
    for (const p of this.parts) {
      const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.spin * dt;
      if (p.y < p.floor) { p.y = p.floor; p.vy = Math.abs(p.vy) > 1.2 ? -p.vy * 0.3 : 0; p.vx *= 0.5; p.vz *= 0.5; p.spin *= 0.4; }
      const t = 1 - p.life / p.max, fade = Math.min(1, p.life / (p.max * 0.6)); this.aPos.setXYZW(n, p.x, p.y, p.z, p.s0 + (p.s1 - p.s0) * Math.sqrt(Math.max(0, t))); this.aCol.setXYZW(n, p.r, p.g, p.b, p.a * fade); this.aMisc.setXYZ(n, p.rot, p.cell, p.add); n++;
    }
    this.geo.instanceCount = n; this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), f = new THREE.Vector3(0, 0, 1); let c = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) { const t = this.tracers[i]; t.t += dt * t.speed; const L = 6, s = Math.min(t.t, t.len), b = Math.max(0, s - L); if (b >= t.len - 0.1) { this.tracers.splice(i, 1); continue; } q.setFromUnitVectors(f, t.d); this.tMesh.setMatrixAt(c++, m.compose(t.a.clone().addScaledVector(t.d, (s + b) / 2), q, new THREE.Vector3(1, 1, Math.max(0.1, s - b)))); }
    this.tMesh.count = c; this.tMesh.instanceMatrix.needsUpdate = true;
    for (const l of this.lights) { const t = (l.userData['t'] = Math.max(0, (l.userData['t'] ?? 0) - dt)); l.intensity = t > 0 ? l.userData['i'] * (t / l.userData['m']) : 0; }
  }
  dispose() { this.group.removeFromParent(); this.geo.dispose(); (this.mesh.material as THREE.Material).dispose(); this.decals.dispose(); this.tMesh.dispose(); this.texture.dispose(); }
}
