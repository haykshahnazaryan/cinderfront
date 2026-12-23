import * as THREE from 'three';
import type { Atmosphere } from '@cf/maps';

/** Snow, ash or rain in a box that wraps around the camera; animated entirely in the vertex shader. */
export class Weather {
  readonly points: THREE.Points | null = null;
  private readonly uniforms = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uBox: { value: 26 }, uScale: { value: 600 }, uFall: { value: 1 }, uSize: { value: 0.05 }, uColor: { value: new THREE.Color() }, uAlpha: { value: 0.8 } };
  constructor(a: Atmosphere, density: number, private readonly indoors: (p: THREE.Vector3) => boolean) {
    if (a.weather === 'none') return;
    const n = Math.round((a.weather === 'rain' ? 5000 : a.weather === 'ash' ? 900 : 4200) * density);
    const seed = new Float32Array(n * 3);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(seed, 3));
    this.uniforms.uFall.value = a.weather === 'rain' ? 13 : a.weather === 'ash' ? 0.5 : 1.35;
    this.uniforms.uSize.value = a.weather === 'rain' ? 0.045 : a.weather === 'ash' ? 0.05 : 0.055;
    this.uniforms.uColor.value.set(a.weather === 'ash' ? 0x4c4642 : a.weather === 'rain' ? 0x9fb0ba : 0xffffff);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: `uniform float uTime, uBox, uScale, uFall, uSize; uniform vec3 uCam; varying float vA;
        void main(){
          vec3 p = position * uBox; float k = position.x * 40.0;
          p.y -= uTime * uFall * (0.7 + fract(position.z * 91.0) * 0.6);
          p.x += sin(uTime * 0.7 + k) * 0.5 + uTime * 0.5; p.z += cos(uTime * 0.5 + k) * 0.4;
          p = mod(p - uCam, uBox) - uBox * 0.5 + uCam;
          vec4 mv = viewMatrix * vec4(p, 1.0); float d = -mv.z;
          vA = smoothstep(uBox * 0.5, uBox * 0.3, d) * smoothstep(0.3, 1.2, d);
          gl_PointSize = uSize * (0.6 + fract(k) * 0.8) * uScale / max(d, 0.1); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uAlpha; varying float vA;
        void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.15, r) * vA * uAlpha; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a);
          #include <colorspace_fragment>
        }`,
    });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false;
  }
  update(time: number, cam: THREE.PerspectiveCamera, height: number) {
    if (!this.points) return;
    this.uniforms.uTime.value = time; this.uniforms.uCam.value.copy(cam.position);
    this.uniforms.uScale.value = height / (2 * Math.tan((cam.fov * Math.PI) / 360));
    // Nothing falls through a roof: fade out while the camera is under cover.
    const target = this.indoors(cam.position) ? 0 : 0.85;
    this.uniforms.uAlpha.value += (target - this.uniforms.uAlpha.value) * 0.08;
    this.points.visible = this.uniforms.uAlpha.value > 0.02;
  }
  dispose() { this.points?.geometry.dispose(); (this.points?.material as THREE.Material | undefined)?.dispose(); }
}
