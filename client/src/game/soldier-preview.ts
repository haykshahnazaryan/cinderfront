import * as THREE from 'three';
import type { Nation } from '@cf/characters';
import { SoldierView } from './entities/soldier';
import type { AssetLibrary } from './render/assets';

/** Small live turntable for the deployment screen, with its own renderer. */
export class SoldierPreview {
  private readonly gl: THREE.WebGLRenderer; private readonly scene = new THREE.Scene(); private readonly cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
  private view: SoldierView | null = null; private nation: Nation | null = null; private weapon = 'm1'; private raf = 0; private last = performance.now(); private t = 0; private yaw = 0.5; private drag = 0; private readonly ro: ResizeObserver;
  constructor(private readonly canvas: HTMLCanvasElement, private readonly assets: AssetLibrary) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); this.gl.setPixelRatio(Math.min(devicePixelRatio, 2)); this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.15; this.gl.shadowMap.enabled = true;
    const key = new THREE.DirectionalLight(0xffe0b0, 4.2), rim = new THREE.DirectionalLight(0x9fb8d8, 2.6); key.position.set(-1.6, 2.8, -2.6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.camera.left = key.shadow.camera.bottom = -1.5; key.shadow.camera.right = key.shadow.camera.top = 2.2; key.shadow.bias = -0.001; key.shadow.normalBias = 0.02; rim.position.set(2.2, 2.4, 2.4);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.4 })); floor.receiveShadow = true; this.scene.add(key, rim, new THREE.HemisphereLight(0xcfd4c4, 0x4a4436, 1.6), floor);
    this.cam.position.set(0, 1.18, -4.1); this.cam.lookAt(0, 0.93, 0); this.ro = new ResizeObserver(() => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1; this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }); this.ro.observe(canvas);
    canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId); canvas.onpointermove = (e) => { if (e.buttons) { this.yaw += e.movementX * 0.01; this.drag = 2.5; } }; this.raf = requestAnimationFrame(this.frame);
  }
  show(nation: Nation, weapon: string) { this.weapon = weapon; if (nation === this.nation) return; this.nation = nation; this.view?.dispose(); this.view = new SoldierView(this.assets, nation); this.scene.add(this.view.group); }
  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame); const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt; this.drag -= dt; if (!this.view) return; if (this.drag <= 0) this.yaw = 0.35 + Math.sin(this.t * 0.35) * 0.75;
    const c = this.t % 13; this.view.update({ x: 0, y: 0, z: 0, yaw: this.yaw, pitch: Math.sin(this.t * 0.8) * 0.03, vx: 0, vz: 0, crouch: c > 9.5 && c < 11.8, sprint: false, ads: c > 3.5 && c < 7, reload: c > 7.4 && c < 9.2, grounded: true, weapon: this.weapon }, dt, 0, 100); this.gl.render(this.scene, this.cam);
  };
  dispose() { cancelAnimationFrame(this.raf); this.ro.disconnect(); this.view?.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); }
}
