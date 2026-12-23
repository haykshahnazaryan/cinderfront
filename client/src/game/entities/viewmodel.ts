import * as THREE from 'three';
import type { Nation } from '@cf/characters';
import { clamp, lerp, smoothstep } from '@cf/shared/math';
import type { MoveState } from '@cf/shared/movement';
import type { WeaponState } from '@cf/shared/weapon-sim';
import { WEAPONS, type WeaponDef } from '@cf/weapons';
import type { AssetLibrary } from '../render/assets';

const E = (x: number, y: number, z: number) => new THREE.Euler(x, y, z, 'YXZ');

/** First-person weapon and arms: sway, bob, recoil, aim alignment, reloads and bolt cycling. */
export class ViewModel {
  readonly group = new THREE.Group();
  private readonly rigG = new THREE.Group();
  private gun: THREE.Object3D | null = null; private id = ''; private nation: Nation | '' = '';
  private armR: THREE.Object3D | null = null; private armL: THREE.Object3D | null = null;
  private bolt: THREE.Object3D | null = null; private mag: THREE.Object3D | null = null;
  private sock: Record<string, THREE.Vector3> = {};
  private kick = 0; private kickV = 0; private swayX = 0; private swayY = 0; private lastYaw = 0; private lastPitch = 0; private bob = 0; private land = 0; private sinceShot = 9; private throwT = 0; private swingT = 0; private run = 0; private bright = 1;
  private readonly flash: THREE.Mesh; private flashT = 0;
  readonly light = new THREE.PointLight(0xffb060, 0, 4, 1.5);
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x777777, 2); private readonly key = new THREE.DirectionalLight(0xffffff, 2);

  constructor(scene: THREE.Scene, private readonly assets: AssetLibrary, flashTex: THREE.Texture) {
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.visible = false; this.rigG.add(this.flash, this.light); this.group.add(this.rigG);
    this.key.position.set(-0.6, 1, 0.5); scene.add(this.group, this.hemi, this.key);
  }
  setLighting(sky: number, ground: number, sun: number, hemi: number, sunI: number) { this.hemi.color.set(sky); this.hemi.groundColor.set(ground); this.key.color.set(sun); this.hemi.userData['i'] = hemi; this.key.userData['i'] = sunI * 0.75; }

  private equip(id: string, nation: Nation) {
    if (id === this.id && nation === this.nation) return;
    if (nation !== this.nation) {
      this.armR?.removeFromParent(); this.armL?.removeFromParent();
      const a = this.assets.weapon(`arms-${nation}`), find = (n: string) => { let r: THREE.Object3D | null = null; a.traverse((o) => { if (!r && o.name.startsWith(n)) r = o; }); return r as THREE.Object3D | null; };
      this.armR = new THREE.Group(); this.armL = new THREE.Group(); const r = find('armR'), l = find('armL'); if (r) this.armR.add(r); if (l) this.armL.add(l);
      this.rigG.add(this.armR, this.armL);
    }
    this.nation = nation; this.id = id; this.gun?.removeFromParent();
    this.gun = this.assets.weapon(WEAPONS[id].model); this.rigG.add(this.gun); this.sock = {}; this.bolt = this.mag = null; this.sinceShot = 9;
    this.gun.traverse((o) => {
      const n = o.name.replace(/_\d+$/, '');
      if (n.startsWith('s-')) this.sock[n.slice(2)] = o.position.clone(); else if (n === 'bolt') this.bolt = o; else if (n === 'mag') this.mag = o;
      (o as THREE.Mesh).castShadow = (o as THREE.Mesh).receiveShadow = false; o.userData['p'] = o.position.clone();
    });
  }
  fired(def: WeaponDef) { this.kickV += def.category === 'pistol' ? 9 : def.auto ? 5.5 : 12; this.sinceShot = 0; this.flashT = 0.045; this.flash.rotation.z = Math.random() * 6.3; this.flash.scale.setScalar(def.category === 'lmg' ? 1.25 : def.category === 'pistol' ? 0.7 : 0.85 + Math.random() * 0.3); }
  threw() { this.throwT = 1; }
  swung() { this.swingT = 1; }

  update(dt: number, w: WeaponState, m: MoveState, yaw: number, pitch: number, nation: Nation, sky: number) {
    const slot = w.slots[w.cur], def = WEAPONS[slot.id]; this.equip(slot.id, nation);
    const ads = smoothstep(0, 1, w.ads), k = 1 - Math.exp(-dt * 10), speed = Math.hypot(m.vel.x, m.vel.z), cat = def.category, hand = cat === 'grenade' || cat === 'melee';
    this.bright += (0.32 + 0.68 * sky - this.bright) * (1 - Math.exp(-dt * 4)); this.hemi.intensity = (this.hemi.userData['i'] ?? 2) * this.bright; this.key.intensity = (this.key.userData['i'] ?? 2) * this.bright * this.bright;
    this.swayX += (clamp((yaw - this.lastYaw) / Math.max(dt, 0.004), -6, 6) * 0.011 - this.swayX) * k; this.swayY += (clamp((pitch - this.lastPitch) / Math.max(dt, 0.004), -6, 6) * 0.011 - this.swayY) * k; this.lastYaw = yaw; this.lastPitch = pitch;
    this.bob += dt * (m.grounded ? speed * 1.75 : 0); this.run += ((m.sprinting && speed > 3 ? 1 : 0) - this.run) * (1 - Math.exp(-dt * 9)); if (m.landed > 3) this.land = Math.min(1, m.landed / 9); this.land *= Math.exp(-dt * 8);
    this.kickV += (-this.kick * 260 - this.kickV * 24) * dt; this.kick += this.kickV * dt; this.sinceShot += dt; this.throwT = Math.max(0, this.throwT - dt * 1.5); this.swingT = Math.max(0, this.swingT - dt * 2.4);
    const amp = Math.min(1, speed / 5) * (1 - ads * 0.85), bx = Math.cos(this.bob) * 0.009 * amp, by = -Math.abs(Math.sin(this.bob)) * 0.011 * amp, t = performance.now() / 1000, idle = 1 - ads * 0.6;

    const hip = hand ? new THREE.Vector3(0.13, -0.15, -0.34) : cat === 'pistol' ? new THREE.Vector3(0.09, -0.115, -0.4) : new THREE.Vector3(0.105, -0.135, cat === 'lmg' ? -0.33 : -0.36);
    const s = this.sock['sight'] ?? new THREE.Vector3(0, 0.04, 0), relief = cat === 'pistol' ? 0.36 : def.scoped ? 0.09 : 0.2, aim = new THREE.Vector3(-s.x, -s.y, -s.z - relief);
    // Keep the hands clear of the lens whatever the sight's position on the receiver.
    if (!def.scoped && cat !== 'pistol') aim.z = Math.min(aim.z, -0.31);
    const pos = hip.lerp(aim, ads), rot = E((1 - ads) * 0.035, (1 - ads) * 0.045, 0);
    pos.x += bx + this.swayX * (1 - ads * 0.75) * 0.5 + Math.sin(t * 0.9) * 0.0016 * idle; pos.y += by + Math.sin(t * 1.4) * 0.002 * idle - this.land * 0.05 - m.crouchT * 0.008 * (1 - ads) - this.swayY * (1 - ads * 0.75) * 0.4;
    pos.z += this.kick * (0.075 - ads * 0.03); rot.x += this.kick * (cat === 'pistol' ? 0.34 : 0.13) * (1 - ads * 0.65) - this.swayY * 0.9 * (1 - ads * 0.8); rot.y += this.swayX * 0.9 * (1 - ads * 0.8); rot.z += this.swayX * 0.7 * (1 - ads) + bx * 1.6;
    // Lowered while drawing, slanted while sprinting.
    const draw = clamp(w.draw / def.draw, 0, 1); pos.y -= draw * draw * 0.26; rot.x -= draw * 0.75;
    if (!hand) { pos.x += this.run * -0.02; pos.y -= this.run * 0.045; rot.y += this.run * 0.75; rot.x -= this.run * 0.28; rot.z += this.run * 0.2; }
    if (this.throwT > 0) { const q = Math.sin(this.throwT * Math.PI); if (hand) { pos.y += q * 0.16; pos.z -= (1 - this.throwT) * 0.25; rot.x += (this.throwT > 0.6 ? 0.8 : -0.9) * q; } else { pos.y -= q * 0.17; rot.x -= q * 0.6; } }
    if (this.swingT > 0) { const q = Math.sin(this.swingT * Math.PI); pos.z -= q * 0.2; pos.x -= q * 0.16; rot.y += q * 0.9; rot.x -= q * 0.15; }

    // Part animation, driven by the same timers the simulation uses.
    const place = (o: THREE.Object3D | null, x: number, y: number, z: number) => { if (o) { const p = o.userData['p'] as THREE.Vector3; o.position.set(p.x + x, p.y + y, p.z + z); } };
    let boltBack = def.auto || cat === 'semi' || cat === 'pistol' ? Math.max(0, 1 - this.sinceShot / 0.07) * 0.045 : 0, boltHand = 0, magDrop = 0, handToMag = 0;
    if (slot.ammo === 0 && (cat === 'semi' || cat === 'pistol') && slot.id !== 'webley') boltBack = Math.max(boltBack, 0.035);
    if (cat === 'bolt' || cat === 'sniper') {
      const u = clamp((this.sinceShot - 0.22) / (def.interval - 0.38), 0, 1);
      if (u > 0 && u < 1 && this.sinceShot < 3) { boltHand = Math.sin(u * Math.PI); boltBack = smoothstep(0.22, 0.45, u) * (1 - smoothstep(0.55, 0.82, u)) * 0.085; rot.z -= boltHand * 0.2; rot.x += boltHand * 0.05; pos.y -= boltHand * 0.02 * (1 - ads); if (this.bolt) this.bolt.rotation.z = smoothstep(0.05, 0.22, u) * (1 - smoothstep(0.82, 0.96, u)) * 0.9; } else if (this.bolt) this.bolt.rotation.z = 0;
    }
    if (w.reload > 0) {
      const total = slot.ammo === 0 ? def.reloadEmpty : def.reload, u = clamp(1 - w.reload / total, 0, 1), tilt = smoothstep(0, 0.14, u) * (1 - smoothstep(0.86, 1, u));
      rot.z += tilt * (cat === 'pistol' ? 0.35 : 0.5); rot.x += tilt * 0.22; pos.y -= tilt * 0.035; pos.x -= tilt * 0.02; pos.y += Math.sin(u * 26) * 0.002 * tilt;
      magDrop = smoothstep(0.14, 0.3, u) * (1 - smoothstep(0.48, 0.64, u)); handToMag = smoothstep(0.08, 0.18, u) * (1 - smoothstep(0.7, 0.82, u));
      const rack = smoothstep(0.72, 0.8, u) * (1 - smoothstep(0.83, 0.9, u)); boltBack = Math.max(boltBack, rack * 0.06); if (cat !== 'pistol') boltHand = Math.max(boltHand, smoothstep(0.68, 0.75, u) * (1 - smoothstep(0.88, 0.95, u)));
    }
    const up = slot.id === 'bren' || slot.id === 'dp27'; place(this.mag, 0, (up ? 1 : -1) * magDrop * 0.24, slot.id === 'sten' ? 0 : magDrop * 0.03); place(this.bolt, 0, 0, boltBack);
    this.rigG.position.copy(pos); this.rigG.rotation.copy(rot);
    this.arms(cat, hand, boltHand, handToMag, magDrop, up, boltBack);
    if (this.gun) this.gun.visible = !(def.scoped && w.ads > 0.86) && !(cat === 'grenade' && (slot.ammo === 0 || (this.throwT > 0 && this.throwT < 0.6)));
    for (const a of [this.armR, this.armL]) if (a) a.visible = !(def.scoped && w.ads > 0.86);
    this.flashT -= dt; const on = this.flashT > 0 && !(def.scoped && w.ads > 0.86); this.flash.visible = on; this.light.intensity = this.flashT > 0 ? 5 : 0;
    const mz = this.sock['muzzle']; if (mz) { this.flash.position.copy(mz); this.flash.position.z -= 0.05; this.light.position.copy(mz); }
  }

  private arms(cat: string, hand: boolean, boltHand: number, handToMag: number, magDrop: number, up: boolean, boltBack: number) {
    const gR = (this.sock['gripR'] ?? new THREE.Vector3()).clone(), gL = (this.sock['gripL'] ?? new THREE.Vector3(0, 0, -0.2)).clone();
    const set = (a: THREE.Object3D | null, p: THREE.Vector3, back: THREE.Vector3, upHint: THREE.Vector3) => { if (!a) return; const z = back.normalize(), x = new THREE.Vector3().crossVectors(upHint, z).normalize(), y = new THREE.Vector3().crossVectors(z, x); a.position.copy(p); a.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); };
    if (boltHand > 0 && this.bolt) gR.lerp(new THREE.Vector3(0.045, 0.03, 0.06 + boltBack), boltHand);
    set(this.armR, gR.add(new THREE.Vector3(0.004, -0.006, 0.012)), new THREE.Vector3(0.3, -0.42 - boltHand * 0.2, 0.86), new THREE.Vector3(0.1, 1, 0.25));
    if (this.armL) this.armL.visible = !hand;
    if (hand) { if (this.armL) this.armL.position.y = -9; return; }
    if (handToMag > 0) { const m = new THREE.Vector3(-0.01, up ? 0.12 : -0.1, -0.1); m.y += (up ? 1 : -1) * magDrop * 0.24; gL.lerp(m, handToMag); }
    if (cat === 'pistol') set(this.armL, gL.add(new THREE.Vector3(-0.022, -0.012, 0.0)), new THREE.Vector3(-0.5, -0.45, 0.76), new THREE.Vector3(0.25, 1, 0.2));
    else set(this.armL, gL.add(new THREE.Vector3(-0.006, -0.026, 0.02)), new THREE.Vector3(-0.42, -0.62, 0.66), new THREE.Vector3(0.35, 0.25, -0.9));
  }
  /** World-space muzzle position for tracers and smoke, given the main camera. */
  muzzleWorld(cam: THREE.Camera, out: THREE.Vector3) { const m = this.sock['muzzle'] ?? new THREE.Vector3(0, 0, -0.5); return out.copy(m).applyEuler(this.rigG.rotation).add(this.rigG.position).applyMatrix4(cam.matrixWorld); }
  ejectWorld(cam: THREE.Camera, out: THREE.Vector3) { const m = this.sock['eject'] ?? new THREE.Vector3(0.02, 0.03, 0); return out.copy(m).applyEuler(this.rigG.rotation).add(this.rigG.position).applyMatrix4(cam.matrixWorld); }
  dispose() { this.group.removeFromParent(); this.hemi.removeFromParent(); this.key.removeFromParent(); this.flash.geometry.dispose(); (this.flash.material as THREE.Material).dispose(); }
}
export const viewFov = (base: number, w: WeaponState) => lerp(base, base * WEAPONS[w.slots[w.cur].id].adsFov, smoothstep(0, 1, w.ads));
