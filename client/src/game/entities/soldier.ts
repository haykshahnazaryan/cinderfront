import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { GRIPS, gripAxes, gripsFor, type GripId, type Nation } from '@cf/characters';
import { clamp, lerp, wrapAngle } from '@cf/shared/math';
import { WEAPONS, type WeaponDef } from '@cf/weapons';
import type { AssetLibrary } from '../render/assets';

/** Bone order is fixed by tools/models/soldiers.ts. */
const enum B { hips, spine, chest, head, armR, foreR, handR, armL, foreL, handL, thighR, shinR, footR, thighL, shinL, footL }
const UPPER = 0.28, FORE = 0.255, THIGH = 0.42, SHIN = 0.415;

export interface SoldierInput {
  x: number; y: number; z: number; yaw: number; pitch: number; vx: number; vz: number;
  crouch: boolean; sprint: boolean; ads: boolean; reload: boolean; grounded: boolean; weapon: string;
}
interface Rig { root: THREE.Object3D; bones: THREE.Bone[]; }

/** Wrist offset and hand orientation for every grip, in weapon space. */
const HOLD = Object.fromEntries((Object.keys(GRIPS) as GripId[]).map((id) => { const [x, y, z] = gripAxes(GRIPS[id]).map((v) => new THREE.Vector3(...v)); return [id, { wrist: new THREE.Vector3(...GRIPS[id].wrist), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)) }]; })) as Record<GripId, { wrist: THREE.Vector3; q: THREE.Quaternion }>;
const X = new THREE.Vector3(1, 0, 0), T = { a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), e: new THREE.Vector3(), f: new THREE.Vector3(), g: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion(), r: new THREE.Quaternion() };

/** Third-person soldier: procedural gait, aim offsets and two-bone IK for legs and both hands. */
export class SoldierView {
  readonly group = new THREE.Group();
  private readonly hi: Rig; private readonly lo: Rig;
  private gun = new THREE.Group(); private gunId = ''; private sockets: Record<string, THREE.Vector3> = {};
  private phase = Math.random() * 6; private crouchT = 0; private sprintT = 0; private adsT = 0; private airT = 0; private reloadT = 0; private recoil = 0; private speed = 0; private lean = 0;
  private throwT = 0; private meleeT = 0; private moveX = 0; private moveZ = 0; private bodyYaw = 0; private started = false;
  dead = false; deadT = 0; private fall = 1; private spin = 0;
  /** Fires at each footfall so audio and dust line up with the animation. */
  onStep: () => void = () => {};
  readonly muzzle = new THREE.Vector3();

  constructor(private readonly assets: AssetLibrary, readonly nation: Nation) {
    this.hi = this.rig(nation); this.lo = this.rig(`${nation}-lod`);
    this.group.add(this.hi.root, this.lo.root, this.gun); this.lo.root.visible = false;
  }
  private rig(name: string): Rig {
    const root = cloneSkinned(this.assets.soldier(name)!); let bones: THREE.Bone[] = [];
    root.traverse((o) => { const s = o as THREE.SkinnedMesh; if (s.isSkinnedMesh) { bones = s.skeleton.bones; s.frustumCulled = false; s.castShadow = s.receiveShadow = true; } });
    return { root, bones };
  }
  private hands: THREE.Object3D[] = [];
  /** Hangs the right pair of sculpted hands on the wrist bones for whatever is being held. */
  private equipHands(model: string) {
    for (const h of this.hands) h.removeFromParent(); this.hands = []; const g = gripsFor(model);
    for (const [id, bone] of [[g.right, B.handR], [g.left ?? 'foreL', B.handL]] as [GripId, number][]) { const h = new THREE.Group(), m = this.assets.weapon(`grip-${id}`); m.position.copy(HOLD[id].wrist).negate(); h.add(m); h.quaternion.copy(HOLD[id].q).invert(); this.hi.bones[bone].add(h); this.hands.push(h); }
  }
  setWeapon(id: string) {
    if (id === this.gunId) return;
    this.gunId = id; this.equipHands(WEAPONS[id]?.model ?? id); this.group.remove(this.gun);
    const src = this.assets.weapon(WEAPONS[id]?.model ?? id); this.gun = new THREE.Group(); this.gun.add(src); this.group.add(this.gun);
    this.sockets = {}; src.traverse((o) => { if (o.name.startsWith('s-')) this.sockets[o.name.slice(2).replace(/_\d+$/, '')] = o.position.clone(); });
  }
  fired() { this.recoil = 1; }
  threw() { this.throwT = 1; }
  swung() { this.meleeT = 1; }
  die(fromBehind: boolean) { if (this.dead) return; this.dead = true; this.deadT = 0; this.fall = fromBehind ? -1 : 1; this.spin = (Math.random() - 0.5) * 0.9; }
  revive() { this.dead = false; this.deadT = 0; this.started = false; }

  update(s: SoldierInput, dt: number, camDist: number, lodDist: number) {
    const lod = camDist > lodDist, rig = lod ? this.lo : this.hi;
    this.hi.root.visible = !lod; this.lo.root.visible = lod;
    const ease = (v: number, t: number, k: number) => v + (t - v) * (1 - Math.exp(-dt * k));
    if (this.dead) { this.deadT += dt; this.poseDead(rig); return; }
    this.setWeapon(s.weapon);
    const def = WEAPONS[s.weapon], sp = Math.hypot(s.vx, s.vz);
    this.speed = ease(this.speed, sp, 12); this.crouchT = ease(this.crouchT, s.crouch ? 1 : 0, 11); this.sprintT = ease(this.sprintT, s.sprint && sp > 3 ? 1 : 0, 8); this.adsT = ease(this.adsT, s.ads ? 1 : 0, 10);
    this.airT = ease(this.airT, s.grounded ? 0 : 1, 12); this.reloadT = ease(this.reloadT, s.reload ? 1 : 0, 9); this.recoil = Math.max(0, this.recoil - dt * 7); this.throwT = Math.max(0, this.throwT - dt * 1.7); this.meleeT = Math.max(0, this.meleeT - dt * 2.6);
    // Direction of travel in body space; legs step that way while the torso keeps facing the aim.
    const sin = Math.sin(s.yaw), cos = Math.cos(s.yaw), lx = s.vx * cos - s.vz * sin, lz = s.vx * sin + s.vz * cos, n = Math.max(sp, 0.001);
    this.moveX = ease(this.moveX, sp > 0.3 ? lx / n : 0, 10); this.moveZ = ease(this.moveZ, sp > 0.3 ? lz / n : 0, 10);
    if (!this.started) { this.bodyYaw = s.yaw; this.started = true; }
    const twist = wrapAngle(s.yaw - this.bodyYaw);
    if (sp > 0.4 || Math.abs(twist) > 0.9) this.bodyYaw += twist * (1 - Math.exp(-dt * 9));
    const hipYaw = clamp(wrapAngle(this.bodyYaw - s.yaw), -0.95, 0.95) + clamp(-this.moveX * (this.moveZ > 0.3 ? -0.45 : 0.45), -0.45, 0.45) * Math.min(1, this.speed / 3);
    const stride = clamp(0.24 + this.speed * 0.105, 0.2, 0.9) * (1 - this.crouchT * 0.25), before = this.phase;
    if (this.speed > 0.25) this.phase += (this.speed / (stride * 2)) * Math.PI * dt; else this.phase = Math.round(this.phase / Math.PI) * Math.PI;
    if (s.grounded && this.speed > 1.2 && Math.floor(before / Math.PI) !== Math.floor(this.phase / Math.PI)) this.onStep();
    this.group.position.set(s.x, s.y, s.z); this.group.rotation.set(0, s.yaw, 0);
    this.pose(rig, s, def, hipYaw, stride);
  }

  private pose(rig: Rig, s: SoldierInput, def: WeaponDef | undefined, hipYaw: number, stride: number) {
    const b = rig.bones, walk = Math.min(1, this.speed / 1.5), c = this.crouchT, run = this.sprintT;
    this.lean += (((this.moveZ < -0.2 ? 0.1 + run * 0.24 : this.moveZ > 0.2 ? -0.06 : 0) * walk) - this.lean) * 0.15;
    const bob = Math.abs(Math.sin(this.phase)) * 0.045 * walk, hipY = 0.93 - c * 0.38 - bob - this.airT * 0.03, sway = Math.sin(this.phase) * 0.018 * walk;
    const hipQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.lean * 0.45 - c * 0.12, hipYaw, Math.sin(this.phase) * 0.035 * walk, 'YXZ'));
    b[B.hips].position.set(sway, hipY, c * 0.06); b[B.hips].quaternion.copy(hipQ);
    // Torso unwinds the hip rotation and shares the aim pitch between spine, chest and head.
    const upYaw = -hipYaw, pit = s.pitch, spineL = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.lean * 0.5 - c * 0.18 + pit * 0.22, upYaw * 0.45, 0, 'YXZ')), chestL = new THREE.Quaternion().setFromEuler(new THREE.Euler(-this.lean * 0.4 - c * 0.1 + pit * 0.3 + this.recoil * 0.03, upYaw * 0.55 - 0.22 * (1 - run) * (1 - this.throwT), 0, 'YXZ'));
    b[B.spine].quaternion.copy(spineL); b[B.chest].quaternion.copy(chestL);
    const spineQ = hipQ.clone().multiply(spineL), chestQ = spineQ.clone().multiply(chestL);
    const headW = new THREE.Quaternion().setFromEuler(new THREE.Euler(pit * 0.85, 0, -this.adsT * 0.12, 'YXZ')); b[B.head].quaternion.copy(chestQ.clone().invert().multiply(headW));
    const spineP = T.a.copy(b[B.spine].position).applyQuaternion(hipQ).add(b[B.hips].position).clone(), chestP = b[B.chest].position.clone().applyQuaternion(spineQ).add(spineP);

    for (const right of [true, false]) {
      const hip = b[right ? B.thighR : B.thighL].position.clone().applyQuaternion(hipQ).add(b[B.hips].position), side = right ? 1 : -1, ph = this.phase + (right ? 0 : Math.PI);
      const cyc = Math.cos(ph) * stride * walk, lift = Math.max(0, -Math.sin(ph)) * (0.09 + this.speed * 0.028) * walk;
      const fx = side * (0.11 + c * 0.05) + this.moveX * cyc, fz = this.moveZ * cyc + (1 - walk) * (right ? 0.1 : -0.12) + c * (right ? 0.16 : -0.12) * (1 - walk * 0.7);
      const foot = T.b.set(fx, 0.085 + lift + this.airT * (right ? 0.2 : 0.1), fz + this.airT * (right ? 0.18 : -0.05)).clone();
      this.limb(b, right ? B.thighR : B.thighL, hip, foot, THIGH, SHIN, new THREE.Vector3(side * 0.12, 0, -1).applyAxisAngle(THREE.Object3D.DEFAULT_UP, hipYaw), hipQ);
      const shinW = T.r.copy(this.lastQ), flat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-lift * 1.6 - this.airT * 0.4, hipYaw - side * 0.12, 0, 'YXZ'));
      b[right ? B.footR : B.footL].quaternion.copy(shinW.invert().multiply(flat));
    }
    this.arms(b, s, def, chestP, chestQ, run);
  }

  private arms(b: THREE.Bone[], s: SoldierInput, def: WeaponDef | undefined, chestP: THREE.Vector3, chestQ: THREE.Quaternion, run: number) {
    const cat = def?.category ?? 'bolt', small = cat === 'pistol', hand = cat === 'grenade' || cat === 'melee';
    const aim = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.pitch + this.recoil * 0.05, 0, 0)), pivot = T.a.set(0, chestP.y + 0.15, chestP.z).clone();
    const rl = this.reloadT, hold = small ? new THREE.Vector3(0.05, 0.02 + this.adsT * 0.05, -0.47) : hand ? new THREE.Vector3(0.22, -0.16, -0.34) : new THREE.Vector3(0.12 - this.adsT * 0.04, -0.03 + this.adsT * 0.045 - (1 - this.adsT) * 0.03, -0.27 + this.recoil * 0.03);
    const pos = hold.applyQuaternion(aim).add(pivot), rot = aim.clone();
    // Sprint: weapon slung diagonally across the chest. Reload: muzzle up, weapon canted.
    if (run > 0.01 && !hand) { pos.lerp(T.b.set(small ? 0.16 : 0.13, pivot.y - 0.24, chestP.z - 0.26), run); rot.slerp(T.q.setFromEuler(new THREE.Euler(small ? -0.9 : 0.35, small ? 0 : 0.95, small ? 0 : 0.35, 'YXZ')), run); }
    if (rl > 0.01) { pos.y -= rl * 0.05; rot.multiply(T.q.setFromEuler(new THREE.Euler(rl * 0.3, rl * 0.15, -rl * 0.45))); }
    if (this.meleeT > 0) { const k = Math.sin(this.meleeT * Math.PI); pos.z -= k * 0.35; pos.x -= k * 0.12; }
    this.gun.position.copy(pos); this.gun.quaternion.copy(rot); this.gun.visible = !(cat === 'grenade' && this.throwT > 0 && this.throwT < 0.55);
    const at = (name: string, off: THREE.Vector3) => off.add(this.sockets[name] ?? T.c.set(0, 0, 0)).applyQuaternion(rot).add(pos);
    const grips = gripsFor(def?.model ?? ''), R = HOLD[grips.right], L = HOLD[grips.left ?? 'foreL'], wristR = at('gripR', R.wrist.clone()), wristL = at('gripL', L.wrist.clone());
    if (rl > 0.01) { const w = Math.sin(performance.now() * 0.006) * 0.5 + 0.5; wristL.lerp(at('gripR', new THREE.Vector3(-0.04, -0.12 - w * 0.12, -0.1)), rl); }
    if (this.throwT > 0) { const k = this.throwT; wristR.lerp(T.d.set(0.3, pivot.y + (k > 0.55 ? 0.3 : 0.12), k > 0.55 ? 0.25 : -0.5), Math.sin(k * Math.PI)); }
    if (hand) wristL.set(-0.2, pivot.y - 0.38, chestP.z - 0.22);
    const sR = b[B.armR].position.clone().applyQuaternion(chestQ).add(chestP), sL = b[B.armL].position.clone().applyQuaternion(chestQ).add(chestP);
    this.limb(b, B.armR, sR, wristR, UPPER, FORE, new THREE.Vector3(0.55, -0.85, 0.25), chestQ); b[B.handR].quaternion.copy(this.lastQ).invert().multiply(rot).multiply(R.q);
    this.limb(b, B.armL, sL, wristL, UPPER, FORE, new THREE.Vector3(-0.45, -0.9, 0.05), chestQ); b[B.handL].quaternion.copy(this.lastQ).invert().multiply(hand ? this.lastQ : rot).multiply(hand ? T.q.identity() : L.q);
    this.muzzle.copy(this.sockets['muzzle'] ?? T.c.set(0, 0, -0.5)).applyQuaternion(rot).add(pos).applyQuaternion(this.group.quaternion).add(this.group.position);
  }

  private readonly lastQ = new THREE.Quaternion();
  /** Two-bone IK in model space. Limbs rest along -Y; `pole` is where the joint should bend towards. */
  private limb(b: THREE.Bone[], root: number, from: THREE.Vector3, to: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, parentQ: THREE.Quaternion) {
    const dir = T.d.copy(to).sub(from), d = clamp(dir.length(), 0.08, (l1 + l2) * 0.998); dir.normalize();
    const cosA = clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1), perp = T.e.copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const joint = T.f.copy(from).addScaledVector(dir, cosA * l1).addScaledVector(perp, Math.sqrt(1 - cosA * cosA) * l1), end = T.g.copy(from).addScaledVector(dir, d);
    const hinge = T.c.crossVectors(perp, dir).normalize();
    const upper = this.basis(T.b.copy(joint).sub(from).normalize(), hinge, new THREE.Quaternion()), lower = this.basis(end.sub(joint).normalize(), hinge, this.lastQ);
    b[root].quaternion.copy(T.q.copy(parentQ).invert()).multiply(upper); b[root + 1].quaternion.copy(upper.invert()).multiply(lower);
  }
  private basis(down: THREE.Vector3, hinge: THREE.Vector3, out: THREE.Quaternion) {
    const y = down.clone().negate(), x = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize();
    // Knees and elbows bend towards -Z (the soldier's front) with +X as the hinge.
    if (x.lengthSq() < 0.5) x.copy(X);
    const z = new THREE.Vector3().crossVectors(x, y); return out.setFromRotationMatrix(T.m.makeBasis(x, y, z));
  }

  private poseDead(rig: Rig) {
    const b = rig.bones, t = Math.min(1, this.deadT / 0.75), e = t * t * (3 - 2 * t), k = Math.sin(Math.min(1, t * 1.4) * Math.PI) * 0.7, set = (i: number, x: number, y = 0, z = 0) => b[i].quaternion.slerp(T.q.setFromEuler(new THREE.Euler(x, y, z, 'YXZ')), Math.min(1, 0.12 + e));
    b[B.hips].position.lerp(T.a.set(0, lerp(0.7, 0.13, e), 0), 0.25);
    set(B.hips, this.fall * e * 1.5, this.spin * e, 0); set(B.spine, -this.fall * 0.08, 0, this.spin * 0.2); set(B.chest, this.fall * 0.06, 0.12); set(B.head, -this.fall * 0.2, this.spin, 0.1);
    set(B.armR, -this.fall * 0.3, 0, 0.9 + this.spin * 0.4); set(B.foreR, 0.55, 0, 0.2); set(B.armL, this.fall * 0.25, 0, -1.15); set(B.foreL, 0.9, 0, 0);
    set(B.thighR, k * 1.1 + 0.12, 0, 0.12); set(B.shinR, -k * 1.5 - 0.35, 0, 0); set(B.thighL, k * 0.9 + 0.3, 0, -0.16); set(B.shinL, -k * 1.4 - 0.7, 0, 0); set(B.footR, -0.5); set(B.footL, -0.4);
    this.gun.position.lerp(T.a.set(0.42, 0.05, -0.2 * this.fall), 0.12); this.gun.quaternion.slerp(T.q.setFromEuler(new THREE.Euler(0, 0.7 + this.spin, 1.5)), 0.12);
  }
  dispose() { this.group.removeFromParent(); }
}
