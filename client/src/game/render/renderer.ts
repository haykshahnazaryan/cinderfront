import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { Atmosphere } from '@cf/maps';
import type { Quality } from './quality';

const GRADE = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHurt: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uHurt; varying vec2 vUv;
    void main(){
      vec4 c = texture2D(tDiffuse, vUv); vec2 d = vUv - 0.5;
      float l = dot(c.rgb, vec3(0.3, 0.59, 0.11));
      c.rgb = mix(vec3(l), c.rgb, 0.86 - uHurt * 0.6);
      c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.18);
      c.rgb *= mix(vec3(0.94, 0.97, 1.03), vec3(1.05, 1.01, 0.93), smoothstep(0.1, 0.8, l));
      c.rgb *= 1.0 - dot(d, d) * 0.5;
      c.rgb += (fract(sin(dot(vUv + fract(uTime), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.028;
      gl_FragColor = c;
    }`,
};

/** Owns the WebGL context, the world and view-model scenes, and optional post-processing. */
export class GameRenderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(75, 1, 0.05, 420);
  /** First-person weapon lives in its own scene so it never clips into walls. */
  readonly viewScene = new THREE.Scene();
  readonly viewCamera = new THREE.PerspectiveCamera(58, 1, 0.01, 12);
  width = 1; height = 1;
  hurt = 0;
  private composer: EffectComposer | null = null;
  private grade: ShaderPass | null = null;
  private quality!: Quality;
  private readonly observer: ResizeObserver;

  constructor(readonly canvas: HTMLCanvasElement, q: Quality) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.gl.outputColorSpace = THREE.SRGBColorSpace; this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.autoClear = false; this.gl.info.autoReset = false;
    this.setQuality(q);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  setQuality(q: Quality) {
    this.quality = q;
    this.gl.shadowMap.enabled = q.shadowSize > 0;
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.pixelRatio));
    this.composer?.dispose(); this.composer = null; this.grade = null;
    if (q.post) {
      const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: q.msaa });
      const c = new EffectComposer(this.gl, target);
      c.addPass(new RenderPass(this.scene, this.camera));
      const vm = new RenderPass(this.viewScene, this.viewCamera); vm.clear = false; vm.clearDepth = true; c.addPass(vm);
      if (q.bloom) c.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.22, 0.5, 1));
      c.addPass(new OutputPass());
      this.grade = new ShaderPass(GRADE); c.addPass(this.grade);
      this.composer = c;
    }
    this.resize();
  }

  applyAtmosphere(a: Atmosphere) {
    this.scene.fog = new THREE.FogExp2(a.fogColor, a.fogDensity);
    this.gl.setClearColor(a.fogColor); this.gl.toneMappingExposure = a.exposure;
  }

  resize() {
    const el = this.canvas.parentElement ?? this.canvas, w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
    this.width = w; this.height = h;
    this.gl.setSize(w, h, false);
    this.composer?.setPixelRatio(this.gl.getPixelRatio()); this.composer?.setSize(w, h);
    for (const c of [this.camera, this.viewCamera]) { c.aspect = w / h; c.updateProjectionMatrix(); }
  }

  render(time: number, showView: boolean) {
    this.gl.info.reset();
    this.viewScene.visible = showView;
    if (this.composer) {
      this.grade!.uniforms['uTime'].value = time % 10; this.grade!.uniforms['uHurt'].value = this.hurt;
      this.composer.render();
      return;
    }
    this.gl.clear(); this.gl.render(this.scene, this.camera);
    if (showView) { this.gl.clearDepth(); this.gl.render(this.viewScene, this.viewCamera); }
  }

  /** Compiles shaders up front so the first firefight does not stutter. */
  async warmUp() { await this.gl.compileAsync(this.scene, this.camera); await this.gl.compileAsync(this.viewScene, this.viewCamera); }

  dispose() { this.observer.disconnect(); this.composer?.dispose(); this.gl.dispose(); }
}
