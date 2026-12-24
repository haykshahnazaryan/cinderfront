import * as THREE from 'three';
import { buildMap, type MapId } from '@cf/maps';
import { STEP } from '@cf/shared/constants';
import { createMoveState, eyeHeight, stepMovement, type MoveState } from '@cf/shared/movement';
import { PhysicsWorld, initPhysics } from '@cf/shared/physics';
import type { Nation } from '@cf/characters';
import { SoldierView, type SoldierInput } from './entities/soldier';
import { createWeapons } from '@cf/shared/weapon-sim';
import { NATIONS } from '@cf/characters';
import { ViewModel } from './entities/viewmodel';
import { InputSystem } from './input/input';
import { AssetLibrary } from './render/assets';
import { QUALITY, type QualityId } from './render/quality';
import { GameRenderer } from './render/renderer';
import { MapView } from './world/map-view';

/** Offline walkaround used for level review, map previews and automated visual checks. */
export class ExploreSession {
  private state!: MoveState;
  private view!: MapView;
  private physics!: PhysicsWorld;
  private acc = 0; private last = 0; private raf = 0;
  /** When set, the camera is fixed instead of following the player. */
  fixed: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  private readonly extras: { v: SoldierView; i: SoldierInput }[] = []; private assets!: AssetLibrary;
  private constructor(readonly renderer: GameRenderer, readonly input: InputSystem) {}

  static async start(canvas: HTMLCanvasElement, id: MapId, quality: QualityId, progress: (f: number, l: string) => void) {
    await initPhysics();
    const q = QUALITY[quality], s = new ExploreSession(new GameRenderer(canvas, q), new InputSystem(canvas));
    const assets = await AssetLibrary.load(), map = buildMap(id);
    s.assets = assets; s.physics = new PhysicsWorld(map);
    s.view = await MapView.create(map, s.physics, q, assets, progress);
    const env = s.view.reflections(s.renderer.gl).texture; assets.setEnvironment(env, 0.55); s.renderer.viewScene.environment = env; s.sun.set(...map.atmosphere.sunDir).normalize();
    s.renderer.scene.add(s.view.group); s.renderer.applyAtmosphere(map.atmosphere);
    const sp = map.spawns.allies[3];
    s.state = createMoveState({ x: sp.pos[0], y: sp.pos[1], z: sp.pos[2] });
    s.input.yaw = sp.yaw; s.input.enabled = true;
    s.last = performance.now(); s.raf = requestAnimationFrame(s.frame);
    return s;
  }
  private readonly sun = new THREE.Vector3(); private vm: ViewModel | null = null; private readonly hold = { weapon: createWeapons('m1', 'm1911', 'mk2'), nation: 'us' as Nation };
  /** Shows a first-person weapon in a chosen state for visual review. */
  gun(id: string, nation: Nation, o: { ads?: number; reload?: number } = {}) {
    const n = NATIONS[nation], a = this.view.map.atmosphere; this.vm ??= new ViewModel(this.renderer.viewScene, this.assets, new THREE.Texture()); this.vm.setLighting(a.hemiSky, a.hemiGround, a.sunColor, a.hemiIntensity, a.sunIntensity);
    this.hold.nation = nation; this.hold.weapon = createWeapons(id, n.pistol, n.grenade); Object.assign(this.hold.weapon, { draw: 0, ads: o.ads ?? 0, reload: o.reload ?? 0 });
  }
  look(px: number, py: number, pz: number, lx: number, ly: number, lz: number) { this.fixed = { pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(lx, ly, lz) }; }
  pose(nation: Nation, weapon: string, x: number, z: number, yaw: number, o: Partial<SoldierInput> = {}, dead = false) { const y = o.y ?? (this.physics.raycast({ x, y: 3, z }, { x: 0, y: -1, z: 0 }, 12)?.point.y ?? 0), v = new SoldierView(this.assets, nation); this.view.group.add(v.group); this.extras.push({ v, i: { x, y, z, yaw, pitch: 0, vx: 0, vz: 0, crouch: false, sprint: false, ads: true, reload: false, grounded: true, weapon, ...o } }); if (dead) { v.update(this.extras[this.extras.length - 1].i, 0.01, 0, 99); v.die(false); } }
  teleport(x: number, y: number, z: number, yaw = 0) { this.fixed = null; this.state = createMoveState({ x, y, z }); this.input.yaw = yaw; }
  get position() { return { ...this.state.pos }; }
  get stats() { const i = this.renderer.gl.info; return { calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures }; }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min((now - this.last) / 1000, 0.1); this.last = now; this.acc += dt;
    while (this.acc >= STEP) {
      this.acc -= STEP;
      stepMovement(this.state, { seq: 0, buttons: this.input.buttons, yaw: this.input.yaw, pitch: this.input.pitch, slot: 0, viewTime: 0 }, this.physics, 1, false);
    }
    const cam = this.renderer.camera, p = this.state.pos;
    if (this.fixed) { cam.position.copy(this.fixed.pos); cam.lookAt(this.fixed.look); }
    else { cam.position.set(p.x, p.y + eyeHeight(this.state), p.z); cam.rotation.set(this.input.pitch, this.input.yaw, 0, 'YXZ'); }
    cam.updateMatrixWorld(); for (const e of this.extras) e.v.update(e.i, dt, 0, 99);
    this.view.update(now / 1000, dt, cam, this.renderer.height * this.renderer.gl.getPixelRatio());
    this.vm?.setSun(this.sun, cam.quaternion, 1, dt); this.vm?.update(dt, this.hold.weapon, this.state, 0, 0, this.hold.nation, 1); this.renderer.render(now / 1000, !!this.vm);
  };
  stop() { cancelAnimationFrame(this.raf); this.input.dispose(); this.view.dispose(); this.physics.dispose(); this.renderer.dispose(); }
}
