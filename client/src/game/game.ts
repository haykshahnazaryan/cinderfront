import * as THREE from 'three';
import { buildMap, type MapData, type MapId } from '@cf/maps';
import { initPhysics, PhysicsWorld } from '@cf/shared/physics';
import { AudioEngine } from './audio/audio-engine';
import { Effects } from './fx/effects';
import { InputSystem } from './input/input';
import { MatchSession } from './match-session';
import type { Transport } from './net/transport';
import { AssetLibrary } from './render/assets';
import { QUALITY } from './render/quality';
import { GameRenderer } from './render/renderer';
import type { GameSettings, GameUi } from './ui/bridge';
import { MapView } from './world/map-view';

export interface LoadedWorld { map: MapData; physics: PhysicsWorld; view: MapView; fx: Effects; env: THREE.WebGLRenderTarget; }

/** Top-level engine object: owns the renderer, the loaded world and whichever session is running. */
export class Game {
  readonly audio = new AudioEngine();
  readonly input: InputSystem;
  readonly renderer: GameRenderer;
  assets!: AssetLibrary;
  world: LoadedWorld | null = null;
  session: MatchSession | null = null;
  fps = 60;
  private raf = 0; private last = 0; private menuT = 0; private loads = 0;

  constructor(canvas: HTMLCanvasElement, public settings: GameSettings, readonly ui: GameUi) {
    this.renderer = new GameRenderer(canvas, QUALITY[settings.quality]); this.input = new InputSystem(canvas); this.applySettings(settings, true);
  }
  async init() { await initPhysics(); this.assets = await AssetLibrary.load((f) => this.ui.loading(f * 0.4, 'Unpacking equipment')); this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); }

  applySettings(s: GameSettings, first = false) {
    const reload = !first && s.quality !== this.settings.quality; this.settings = { ...s };
    Object.assign(this.input, { sensitivity: s.sensitivity, adsSensitivity: s.adsSensitivity, invertY: s.invertY, toggleAim: s.toggleAim, wheelSwitch: s.wheelSwitch }); this.audio.setVolumes(s);
    if (reload) { this.renderer.setQuality(QUALITY[s.quality]); if (this.world) void this.loadWorld(this.world.map.id).then(() => this.ui.ready()); }
  }

  /** Builds a map. Returns false if a newer load superseded this one while it was running. */
  async loadWorld(id: MapId): Promise<boolean> {
    const run = ++this.loads, q = QUALITY[this.settings.quality]; this.ui.loading(0.02, 'Surveying the area'); await new Promise((r) => setTimeout(r, 30));
    this.unloadWorld();
    const map = buildMap(id), physics = new PhysicsWorld(map), view = await MapView.create(map, physics, q, this.assets, (f, l) => { if (run === this.loads) this.ui.loading(0.05 + f * 0.85, l); });
    if (run !== this.loads) { view.dispose(); physics.dispose(); return false; }
    const fx = new Effects(q, physics, map.emitters, map.atmosphere.ground[0] === 'snow'); view.group.add(fx.group);
    const env = view.reflections(this.renderer.gl); this.assets.setEnvironment(env.texture, 0.55); this.renderer.viewScene.environment = env.texture;
    this.world = { map, physics, view, fx, env }; this.renderer.scene.add(view.group); this.renderer.applyAtmosphere(map.atmosphere); this.audio.physics = physics;
    this.session?.attachWorld(this.world);
    this.ui.loading(0.94, 'Final checks'); view.update(0, 0, this.renderer.camera, 720); await this.renderer.warmUp(); this.ui.loading(1, 'Ready');
    return run === this.loads;
  }
  private unloadWorld() { const w = this.world; if (!w) return; this.session?.detachWorld(); this.assets.setEnvironment(null, 0); this.renderer.viewScene.environment = null; w.env.dispose(); w.fx.dispose(); w.view.dispose(); w.physics.dispose(); this.world = null; this.audio.physics = null; }

  async showMenu(map: MapId) { this.input.enabled = false; this.input.unlock(); this.audio.stopAmbience(); if (this.world?.map.id !== map) await this.loadWorld(map); this.menuT = 0; }
  startMatch(t: Transport): MatchSession { this.endMatch(); this.audio.stopTheme(); return (this.session = new MatchSession(this, t)); }
  endMatch() { this.session?.dispose(); this.session = null; this.input.enabled = false; this.input.unlock(); this.audio.stopAmbience(); }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame); const dt = Math.min((now - this.last) / 1000, 0.25); this.last = now; if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;
    const w = this.world, cam = this.renderer.camera; if (!w) { this.renderer.gl.clear(); return; }
    let showView = false;
    if (this.session?.active) showView = this.session.update(dt); else this.menuCamera(dt, cam, w.map);
    cam.updateMatrixWorld(); w.view.update(now / 1000, dt, cam, this.renderer.height * this.renderer.gl.getPixelRatio()); w.fx.update(dt, cam.position); this.renderer.render(now / 1000, showView);
  };
  private menuCamera(dt: number, cam: THREE.PerspectiveCamera, map: MapData) {
    this.menuT += dt; const c = map.cinematic, t = 0.5 - 0.5 * Math.cos(this.menuT * 0.045), l = (a: readonly number[], b: readonly number[]) => new THREE.Vector3(...(a as [number, number, number])).lerp(new THREE.Vector3(...(b as [number, number, number])), t);
    cam.position.copy(l(c.from, c.to)); cam.position.y += Math.sin(this.menuT * 0.5) * 0.05; cam.lookAt(l(c.lookFrom, c.lookTo)); if (cam.fov !== 58) { cam.fov = 58; cam.updateProjectionMatrix(); } this.renderer.hurt = 0;
  }
  dispose() { cancelAnimationFrame(this.raf); this.endMatch(); this.unloadWorld(); this.input.dispose(); this.renderer.dispose(); }
}
